import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { assertCapability } from '../../core/capabilities';
import { RequestContext, requireCompanyId, requireUserId } from '../../core/auth/request-context';
import { requireMarketplaceReviewer } from '../../core/auth/marketplaceReviewer';
import { pluginsRepository } from './plugins.repository';
import {
  AuthorPluginSchema,
  ImportBundleSchema,
  InstallFromCatalogSchema,
  InstallPluginSchema,
  ReviewDecisionSchema,
  UpgradePluginInstallSchema,
} from './dto/plugins.dto';
import type {
  ExportBundle,
  ImportCatalogResult,
  PluginInstallDetail,
  PluginVersionRow,
  ReviewQueueItem,
} from './plugins.types';

function validationMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues?: Array<{ message: string }> }).issues;
    return issues?.[0]?.message ?? 'Invalid plugin payload';
  }
  return 'Invalid plugin payload';
}

class PluginsService {
  // Never compare declared/confirmed action-kind sets via JSON.stringify on
  // unsorted arrays (RESEARCH.md Pitfall 4) — always normalize through this
  // helper first, so ordering/duplicates never produce a false mismatch or a
  // false match.
  private normalizeActionSet(kinds: string[]): string[] {
    return Array.from(new Set(kinds)).sort();
  }

  private actionSetsEqual(a: string[], b: string[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  async install(ctx: RequestContext, pluginId: string, body: unknown): Promise<PluginInstallDetail> {
    assertCapability(ctx, 'workspace.admin');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);

    const parsed = InstallPluginSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

    const version = await pluginsRepository.getVersion(tenantId, pluginId, parsed.data.version);
    if (!version) throw new AppError(404, 'Plugin version not found');

    // Security-critical: the client's confirmed_action_kinds is only ever a
    // confirmation gate, never trusted as the authoritative grant set. The
    // true declared set is independently re-derived server-side from the
    // stored plugin_versions row (RESEARCH.md Pitfall 4, T-37-10).
    const declared = this.normalizeActionSet(version.declared_action_kinds);
    const confirmed = this.normalizeActionSet(parsed.data.confirmed_action_kinds);
    if (!this.actionSetsEqual(declared, confirmed)) {
      throw new AppError(
        400,
        `confirmed_action_kinds must exactly match the plugin's declared action kinds: [${declared.join(', ')}]`,
      );
    }

    const client = await db.connect();
    let install;
    try {
      await client.query('BEGIN');

      install = await pluginsRepository.insertInstall(client, {
        tenantId,
        pluginId,
        pinnedVersion: version.version,
        pinnedVersionId: version.id,
        originAtInstall: version.origin,
        confirmedActionKinds: declared,
        installedBy: userId,
      });

      if (!install) {
        await client.query('ROLLBACK');
        throw new AppError(409, 'Plugin is already installed for this company');
      }

      // Same client as insertInstall — a failed grant write genuinely rolls
      // back the just-inserted install row (T-37-13).
      await pluginsRepository.replaceInstallGrants(client, {
        tenantId,
        installId: install.id,
        actionKinds: declared,
        grantedBy: userId,
      });

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return {
      install,
      manifest: version.manifest,
      granted_action_kinds: declared,
      update_available_version: null,
      pinned_version_status: version.status,
      revoked_reason: version.status === 'revoked' ? version.review_reason : null,
    };
  }

  // D-06's install-from-catalog path — installing a marketplace-origin
  // plugin goes through the exact same admin gate and capability-grant
  // confirmation discipline as install() above, no exception (D-08).
  async installFromCatalog(
    ctx: RequestContext,
    versionId: string,
    body: unknown,
  ): Promise<PluginInstallDetail> {
    assertCapability(ctx, 'workspace.admin');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);

    const parsed = InstallFromCatalogSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

    // Resolved by the version row's own UUID, never by a (plugin_id,
    // version) string — two different companies can legitimately publish
    // under the same human-chosen plugin_id (RESEARCH.md Open Question 2 /
    // Pattern 2's DISTINCT ON note); a string-based lookup across the now
    // cross-company-visible catalog would be genuinely ambiguous (which
    // company's row does it mean?), the row's own primary key never is —
    // this is why installFromCatalog() calls getVersionById() and never
    // getVersion().
    const version = await pluginsRepository.getVersionById(tenantId, versionId);
    if (!version) throw new AppError(404, 'Plugin version not found');
    if (version.status !== 'published') {
      throw new AppError(
        409,
        `Only a published version can be installed from the catalog (current status: ${version.status})`,
      );
    }

    // Never trust the client's confirmed_action_kinds as the authoritative
    // grant set — re-derive and confirm the action set exactly like
    // install() does (RESEARCH.md Pitfall 4).
    const declared = this.normalizeActionSet(version.declared_action_kinds);
    const confirmed = this.normalizeActionSet(parsed.data.confirmed_action_kinds);
    if (!this.actionSetsEqual(declared, confirmed)) {
      throw new AppError(
        400,
        `confirmed_action_kinds must exactly match the plugin's declared action kinds: [${declared.join(', ')}]`,
      );
    }

    const client = await db.connect();
    let install;
    try {
      await client.query('BEGIN');

      install = await pluginsRepository.insertInstall(client, {
        tenantId,
        pluginId: version.plugin_id,
        pinnedVersion: version.version,
        pinnedVersionId: version.id,
        originAtInstall: version.origin,
        confirmedActionKinds: declared,
        installedBy: userId,
      });

      if (!install) {
        await client.query('ROLLBACK');
        throw new AppError(409, 'Plugin is already installed for this company');
      }

      await pluginsRepository.replaceInstallGrants(client, {
        tenantId,
        installId: install.id,
        actionKinds: declared,
        grantedBy: userId,
      });

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return {
      install,
      manifest: version.manifest,
      granted_action_kinds: declared,
      update_available_version: null,
      // revoked_reason is always null here: the status guard above already
      // rejected any non-published version, and a freshly-installed row can
      // never itself be revoked at install time.
      pinned_version_status: version.status,
      revoked_reason: null,
    };
  }

  // D-09's one deliberate origin-scoped exception to Phase 37's grant-
  // confirmation model. An AI-authored plugin's install is always
  // zero-grant, regardless of what the manifest declares — the human must
  // later call grantCapabilities() to confirm and write real grants. This
  // gate is `program.build` (any authenticated company user), not
  // `workspace.admin`, because the resulting install can never carry a live
  // capability on its own (T-38-02g) — matches listAvailable/listVersions/
  // listInstalls in this same domain and the ai.routes.ts POST /complete
  // proxy this feature's generation call already reuses.
  async authorAndInstall(ctx: RequestContext, body: unknown): Promise<PluginInstallDetail> {
    assertCapability(ctx, 'program.build');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);

    const parsed = AuthorPluginSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

    // CR-01 guard: self-heal FIRST (same self-heal-first ordering already
    // used by listInstalls()) so a not-yet-self-healed tenant can never
    // claim a builtin's plugin_id out from under its own future builtin
    // install — ensureBuiltinInstalls()'s ON CONFLICT DO NOTHING would
    // otherwise silently no-op forever once a same-id AI-authored install
    // already exists. Then explicitly reject if this pluginId already
    // resolves to ANY visible plugin (builtin or this tenant's own),
    // instead of relying solely on the DB's (tenant_id, plugin_id)
    // uniqueness constraint to reject the collision.
    await pluginsRepository.ensureBuiltinInstalls(tenantId);
    const existingVisible = await pluginsRepository.latestVersionFor(tenantId, parsed.data.pluginId);
    if (existingVisible) {
      throw new AppError(
        409,
        `Plugin id "${parsed.data.pluginId}" already exists — choose a different id`,
      );
    }

    // pluginId (not manifest.id) is the authoritative identifier — a
    // stale/mismatched client-sent manifest.id/version can never diverge
    // from the plugin_versions.plugin_id column that registry.ts's
    // hydrate() keys off of.
    const manifest: Record<string, unknown> = {
      ...parsed.data.manifest,
      id: parsed.data.pluginId,
      version: '1.0.0',
    };

    const durableAction = (manifest as { durableAction?: { kind?: unknown } }).durableAction;
    const declaredActionKinds =
      durableAction && typeof durableAction === 'object' && typeof durableAction.kind === 'string'
        ? [durableAction.kind]
        : [];

    const client = await db.connect();
    let install;
    let version;
    try {
      await client.query('BEGIN');

      version = await pluginsRepository.insertVersion(client, {
        publisherCompanyId: tenantId,
        pluginId: parsed.data.pluginId,
        version: '1.0.0',
        origin: 'ai',
        title: manifest.title as string,
        manifest,
        declaredActionKinds,
        createdBy: userId,
      });

      // D-09's ONLY exception: confirmed_action_kinds is forced to [] here
      // regardless of declaredActionKinds, and this is the ONLY place in the
      // codebase where that happens without deriving from
      // actionSetsEqual(). This branch must stay physically local to this
      // method and never be extracted into a shared helper install() also
      // calls (RESEARCH.md Pitfall 4). replaceInstallGrants() is
      // deliberately NEVER called below — zero grant rows must exist.
      install = await pluginsRepository.insertInstall(client, {
        tenantId,
        pluginId: version.plugin_id,
        pinnedVersion: version.version,
        pinnedVersionId: version.id,
        originAtInstall: 'ai',
        confirmedActionKinds: [],
        installedBy: userId,
      });

      if (!install) {
        await client.query('ROLLBACK');
        throw new AppError(409, 'Plugin is already installed for this company');
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      // Race-safety net only (D-13): two concurrent saves that both pass the
      // client-side id-collision check at the same instant. This is NOT the
      // normal-path id-collision UX — Plan 38-05's frontend treats this 409
      // as a signal to transparently re-suffix the id and retry, never as a
      // user-facing error. This method's contract stays a plain, honest 409.
      if ((error as { code?: string })?.code === '23505') {
        throw new AppError(
          409,
          `Plugin id "${parsed.data.pluginId}" already exists for this company — choose a different id`,
        );
      }
      throw error;
    } finally {
      client.release();
    }

    return {
      install,
      manifest: version.manifest,
      granted_action_kinds: [],
      update_available_version: null,
      pinned_version_status: version.status,
      revoked_reason: version.status === 'revoked' ? version.review_reason : null,
    };
  }

  // D-10: lets a human later confirm and write grants for an AI plugin's
  // declared-but-ungranted action kinds without bumping pinned_version.
  // Admin-gated like install()/upgrade()/uninstall() — this is a real,
  // state-changing capability-granting operation. Takes no request body:
  // there is nothing for a client to supply that should influence the
  // grant set — same "never trust client-supplied declared/confirmed
  // action sets" convention as install()'s own comment above, except here
  // there is no client input to mistrust in the first place, which is the
  // point: this always writes exactly what the stored plugin_versions row
  // declares.
  async grantCapabilities(ctx: RequestContext, installId: string): Promise<PluginInstallDetail> {
    assertCapability(ctx, 'workspace.admin');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);

    const existing = await pluginsRepository.findInstallById(tenantId, installId);
    if (!existing) throw new AppError(404, 'Plugin install not found');

    const version = await pluginsRepository.getVersion(tenantId, existing.plugin_id, existing.pinned_version);
    if (!version) throw new AppError(404, 'Plugin version not found');

    const declared = this.normalizeActionSet(version.declared_action_kinds);

    const client = await db.connect();
    let updated;
    try {
      await client.query('BEGIN');

      await pluginsRepository.replaceInstallGrants(client, {
        tenantId,
        installId,
        actionKinds: declared,
        grantedBy: userId,
      });

      // pinnedVersion/pinnedVersionId are passed through UNCHANGED — this is
      // not a real version bump; updateInstallVersion() is reused only to
      // persist confirmed_action_kinds, satisfying D-10's "without bumping
      // pinned_version".
      updated = await pluginsRepository.updateInstallVersion(client, {
        tenantId,
        installId,
        pinnedVersion: existing.pinned_version,
        pinnedVersionId: existing.pinned_version_id,
        confirmedActionKinds: declared,
      });

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return {
      install: updated,
      manifest: version.manifest,
      granted_action_kinds: declared,
      update_available_version: null,
      pinned_version_status: version.status,
      revoked_reason: version.status === 'revoked' ? version.review_reason : null,
    };
  }

  async upgrade(ctx: RequestContext, installId: string, body: unknown): Promise<PluginInstallDetail> {
    assertCapability(ctx, 'workspace.admin');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);

    const parsed = UpgradePluginInstallSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

    const existing = await pluginsRepository.findInstallById(tenantId, installId);
    if (!existing) throw new AppError(404, 'Plugin install not found');

    const newVersion = await pluginsRepository.getVersion(tenantId, existing.plugin_id, parsed.data.version);
    if (!newVersion) throw new AppError(404, 'Plugin version not found');

    const declaredOld = this.normalizeActionSet(existing.confirmed_action_kinds);
    const declaredNew = this.normalizeActionSet(newVersion.declared_action_kinds);
    const changed = !this.actionSetsEqual(declaredOld, declaredNew);

    if (changed) {
      // D-04 — upgrade never silently re-pins to a version with a changed
      // action set; the install's actions stay blocked until re-confirmed.
      // This check runs BEFORE the transaction opens, so a failed
      // re-confirmation touches zero rows (no partial write).
      const confirmed = parsed.data.confirmed_action_kinds
        ? this.normalizeActionSet(parsed.data.confirmed_action_kinds)
        : null;
      if (!confirmed || !this.actionSetsEqual(confirmed, declaredNew)) {
        // WR-04: 'action_set_changed' is a stable, documented contract the
        // frontend (InstalledPluginsCard.tsx) branches on directly — never
        // rely on the human-readable message text below staying stable.
        throw new AppError(
          400,
          `This version's action set changed to [${declaredNew.join(', ')}] — re-confirm the exact new set before upgrading`,
          'action_set_changed',
          { declared: declaredNew },
        );
      }
    }

    const client = await db.connect();
    let install;
    try {
      await client.query('BEGIN');

      install = await pluginsRepository.updateInstallVersion(client, {
        tenantId,
        installId,
        pinnedVersion: newVersion.version,
        pinnedVersionId: newVersion.id,
        confirmedActionKinds: changed ? declaredNew : declaredOld,
      });

      // Grants are left completely untouched when the action set is
      // unchanged — no unnecessary DELETE+re-INSERT of an identical set.
      if (changed) {
        await pluginsRepository.replaceInstallGrants(client, {
          tenantId,
          installId,
          actionKinds: declaredNew,
          grantedBy: userId,
        });
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return {
      install,
      manifest: newVersion.manifest,
      granted_action_kinds: changed ? declaredNew : declaredOld,
      update_available_version: null,
      pinned_version_status: newVersion.status,
      revoked_reason: newVersion.status === 'revoked' ? newVersion.review_reason : null,
    };
  }

  async uninstall(ctx: RequestContext, installId: string): Promise<void> {
    assertCapability(ctx, 'workspace.admin');
    const tenantId = requireCompanyId(ctx);

    const existing = await pluginsRepository.findInstallById(tenantId, installId);
    if (!existing) throw new AppError(404, 'Plugin install not found');

    const client = await db.connect();
    try {
      await client.query('BEGIN');

      // Same client for the in-use check and the delete — genuinely closes
      // the check-then-act race under normal concurrency (T-37-11).
      const count = await pluginsRepository.countProgramsUsingPlugin(client, tenantId, existing.plugin_id);
      if (count > 0) {
        await client.query('ROLLBACK');
        throw new AppError(409, `Plugin is used in ${count} program(s); remove usages before uninstalling`);
      }

      await pluginsRepository.deleteInstall(client, tenantId, installId);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listInstalls(ctx: RequestContext): Promise<PluginInstallDetail[]> {
    assertCapability(ctx, 'program.build');
    const tenantId = requireCompanyId(ctx);
    // Self-heal FIRST, so a company created after Plan 37-01's migration ran
    // still gets its builtin installs on first read (RESEARCH.md Open
    // Question 2).
    await pluginsRepository.ensureBuiltinInstalls(tenantId);
    return pluginsRepository.listInstalls(tenantId);
  }

  async listAvailable(ctx: RequestContext): Promise<PluginVersionRow[]> {
    assertCapability(ctx, 'program.build');
    return pluginsRepository.listVisiblePlugins(requireCompanyId(ctx));
  }

  async listVersions(ctx: RequestContext, pluginId: string): Promise<PluginVersionRow[]> {
    assertCapability(ctx, 'program.build');
    return pluginsRepository.listVersions(requireCompanyId(ctx), pluginId);
  }

  // D-05: submission is an admin action, same gate as install()/upgrade()/
  // uninstall(). Ownership (publisher_company_id !== tenantId) and state
  // (status !== 'draft') guards run BEFORE any repository write — a company
  // can never submit a builtin or another company's version for review, and
  // a non-draft version (including a permanently dead-ended revoked row,
  // D-11) can never be resubmitted.
  async submitForReview(ctx: RequestContext, installId: string): Promise<PluginVersionRow> {
    assertCapability(ctx, 'workspace.admin');
    const tenantId = requireCompanyId(ctx);

    const install = await pluginsRepository.findInstallById(tenantId, installId);
    if (!install) throw new AppError(404, 'Plugin install not found');

    const version = await pluginsRepository.getVersion(tenantId, install.plugin_id, install.pinned_version);
    if (!version) throw new AppError(404, 'Plugin version not found');

    // D-07: ownership checks publisher_company_id only, never origin — a
    // company can submit an origin: 'ai' plugin version directly for
    // marketplace review with no forced promotion to origin: 'company'
    // first. A builtin (publisher_company_id === null) and any other
    // company's version both correctly fail this check.
    if (version.publisher_company_id !== tenantId) {
      throw new AppError(403, 'Only the publishing company can submit its own plugin version for review');
    }
    if (version.status !== 'draft') {
      throw new AppError(409, `Version is already ${version.status} — cannot resubmit`);
    }

    // NOT cross-company; this specific publisher's own prior published
    // lineage only — a different company's same-named plugin_id is a wholly
    // separate lineage.
    const priorPublished = await pluginsRepository.latestPublishedVersion(tenantId, install.plugin_id);

    // A first-ever publish of this plugin_id (no priorPublished) is ALWAYS
    // human-gated — auto-approval only applies to a patch bump of an
    // already-reviewed lineage, per MKT-02's literal "the FIRST cross-company
    // publish... is blocked until... approved" wording.
    const isPatchOnly =
      !!priorPublished &&
      version.version_major === priorPublished.version_major &&
      version.version_minor === priorPublished.version_minor &&
      version.version_patch > priorPublished.version_patch;
    const declaredNow = this.normalizeActionSet(version.declared_action_kinds);
    const declaredPrior = priorPublished ? this.normalizeActionSet(priorPublished.declared_action_kinds) : [];
    const actionSetUnchanged = isPatchOnly && this.actionSetsEqual(declaredNow, declaredPrior);

    if (actionSetUnchanged) {
      const published = await pluginsRepository.markPublished(version.id, {
        reviewedBy: null,
        reviewedByEmail: null,
        reviewReason: 'auto: patch release, no action-set change',
      });
      if (!published) throw new AppError(409, 'Version was already submitted or reviewed by another request');
      return published;
    }

    const updated = await pluginsRepository.markSubmitted(version.id);
    if (!updated) throw new AppError(409, 'Version was already submitted or reviewed by another request');
    return updated;
  }

  // T-39-05c: reviewer-gated, cross-tenant authority boundary. Calls
  // requireMarketplaceReviewer(ctx) as the FIRST statement, before any
  // repository call — defense in depth against a future route-wiring
  // mistake (a missing middleware on one route doesn't bypass this check).
  async approve(ctx: RequestContext, versionId: string): Promise<PluginVersionRow> {
    const reviewerEmail = await requireMarketplaceReviewer(ctx);

    const version = await pluginsRepository.findVersionById(versionId);
    if (!version) throw new AppError(404, 'Plugin version not found');
    if (version.status !== 'submitted') {
      throw new AppError(409, `Only a submitted version can be approved (current status: ${version.status})`);
    }

    const userId = requireUserId(ctx);
    const updated = await pluginsRepository.markPublished(versionId, {
      reviewedBy: userId,
      reviewedByEmail: reviewerEmail,
      reviewReason: null,
    });
    if (!updated) throw new AppError(409, 'Version was already reviewed by another request');
    return updated;
  }

  async reject(ctx: RequestContext, versionId: string, body: unknown): Promise<PluginVersionRow> {
    const reviewerEmail = await requireMarketplaceReviewer(ctx);

    const parsed = ReviewDecisionSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

    const version = await pluginsRepository.findVersionById(versionId);
    if (!version) throw new AppError(404, 'Plugin version not found');
    if (version.status !== 'submitted') {
      throw new AppError(409, `Only a submitted version can be rejected (current status: ${version.status})`);
    }

    const userId = requireUserId(ctx);
    const updated = await pluginsRepository.markRejected(versionId, {
      reviewedBy: userId,
      reviewedByEmail: reviewerEmail,
      reason: parsed.data.reason,
    });
    if (!updated) throw new AppError(409, 'Version was already reviewed by another request');
    return updated;
  }

  async revoke(ctx: RequestContext, versionId: string, body: unknown): Promise<PluginVersionRow> {
    const reviewerEmail = await requireMarketplaceReviewer(ctx);

    const parsed = ReviewDecisionSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

    const version = await pluginsRepository.findVersionById(versionId);
    if (!version) throw new AppError(404, 'Plugin version not found');
    if (version.status !== 'published') {
      throw new AppError(409, `Only a published version can be revoked (current status: ${version.status})`);
    }

    const userId = requireUserId(ctx);
    // D-10: this method deliberately never calls replaceInstallGrants or
    // references installed_action_grants in any way — revocation is a
    // read-time visual flag only (MKT-04's literal "visible flag rather
    // than a silent uninstall"); it must never become a second, parallel
    // enforcement path alongside Phase 35's existing per-invocation grant
    // checks.
    const updated = await pluginsRepository.markRevoked(versionId, {
      reviewedBy: userId,
      reviewedByEmail: reviewerEmail,
      reason: parsed.data.reason,
    });
    if (!updated) throw new AppError(409, 'Version was already revoked or is no longer published');
    return updated;
  }

  async listReviewQueue(ctx: RequestContext): Promise<ReviewQueueItem[]> {
    await requireMarketplaceReviewer(ctx);
    return pluginsRepository.listReviewQueue();
  }

  // The reviewer's browse-to-revoke list (MKT-04) — reviewer-gated
  // identically to listReviewQueue; there is no other cross-company browse
  // UI this phase (see UI-SPEC.md's explicit scope call against a separate
  // install-from-catalog picker).
  async listPublishedCatalog(ctx: RequestContext): Promise<ReviewQueueItem[]> {
    await requireMarketplaceReviewer(ctx);
    return pluginsRepository.listPublishedCatalog();
  }

  // D-13: export sits behind the same trust boundary as approve/reject
  // (reviewer-only), never open to any authenticated company user.
  async exportCatalog(ctx: RequestContext): Promise<ExportBundle> {
    const reviewerEmail = await requireMarketplaceReviewer(ctx);
    const versions = await pluginsRepository.exportCatalog();
    return {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      exported_by_email: reviewerEmail,
      versions,
    };
  }

  async importCatalog(ctx: RequestContext, body: unknown): Promise<ImportCatalogResult> {
    assertCapability(ctx, 'workspace.admin');

    // D-14: this check is server-derived from ctx.deploymentCapabilities,
    // never a client-supplied flag; it MUST run before body parsing — a
    // cloud-mode admin cannot reach the import write path no matter what
    // they send in the request body.
    if (!ctx.deploymentCapabilities.allowsCatalogImport) {
      throw new AppError(403, 'Catalog import is only available on on-prem deployments');
    }

    const parsed = ImportBundleSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

    const userId = requireUserId(ctx);
    const client = await db.connect();
    let result: ImportCatalogResult;
    try {
      await client.query('BEGIN');

      result = await pluginsRepository.importCatalog(client, parsed.data);
      await pluginsRepository.recordSyncLog(client, {
        importedBy: userId,
        bundleExportedAt: parsed.data.exported_at,
        versionsImported: result.imported,
        versionsSkipped: result.skipped,
      });

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return result;
  }

  // Any authenticated company user may read the "last synced" indicator —
  // D-15's UI shows it wherever marketplace-origin plugins appear, which any
  // program.build-capable user can already see. Deliberately NOT
  // reviewer-gated.
  async getLastSyncedAt(ctx: RequestContext): Promise<Date | null> {
    assertCapability(ctx, 'program.build');
    return pluginsRepository.getLastSyncedAt();
  }
}

export const pluginsService = new PluginsService();
