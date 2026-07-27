import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import type {
  ExportBundleVersion,
  ImportCatalogResult,
  PluginInstallDetail,
  PluginInstallRow,
  PluginOrigin,
  PluginVersionRow,
  ReviewQueueItem,
} from './plugins.types';
import type { ImportBundleDto } from './dto/plugins.dto';

// Every install row this repository ever assembles into a `PluginInstallDetail`
// is a join of `plugin_installs` + `plugin_versions` (for the pinned version's
// manifest) + a correlated subquery for the latest visible version — see
// `listInstalls` below for why the latest-version lookup is folded into that
// one statement instead of an extra per-row query.
type InstallJoinRow = PluginInstallRow & {
  manifest: Record<string, unknown>;
  latest_version: string | null;
  pinned_version_status: PluginVersionRow['status'];
  pinned_version_review_reason: PluginVersionRow['review_reason'];
};

class PluginsRepository {
  // Centralized cross-tenant-visibility read: every method below selects FROM
  // the single `plugin_versions_visible($1)` function defined in
  // `032_plugin_marketplace_review.sql` (builtin / own-company / published) —
  // no method in this file re-derives that WHERE clause by hand (MKT-03/
  // Pitfall 5). `DISTINCT ON (publisher_company_id, plugin_id)` — not bare
  // `plugin_id` — is required because two different companies can legitimately
  // publish under the same human-chosen `plugin_id` string once cross-company
  // (published) rows enter the visible set; collapsing on `plugin_id` alone
  // would silently drop one company's row. Ordered by the highest semver
  // (major/minor/patch, never a lexicographic `version` sort). Every other
  // "latest version" query in this file mirrors this exact ORDER BY. Plain
  // pooled read — never called inside a transaction.
  async listVisiblePlugins(tenantId: string): Promise<PluginVersionRow[]> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT DISTINCT ON (publisher_company_id, plugin_id) * FROM plugin_versions_visible($1)
       ORDER BY publisher_company_id, plugin_id, version_major DESC, version_minor DESC, version_patch DESC`,
      [tenantId],
    );
    return rows;
  }

  async latestVersionFor(tenantId: string, pluginId: string): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions_visible($1) WHERE plugin_id = $2
       ORDER BY version_major DESC, version_minor DESC, version_patch DESC
       LIMIT 1`,
      [tenantId, pluginId],
    );
    return rows[0] ?? null;
  }

  // Resolves the exact pinned version a user is confirming, before any
  // transaction opens — used by Plan 37-04's install/upgrade validation.
  // Same collision as the DISTINCT ON note above: two companies can
  // legitimately share a (plugin_id, version) string once cross-company
  // published rows enter the visible set. `getVersionById()` closes this
  // for row-id-based callers (installFromCatalog); this string-keyed lookup
  // instead deterministically prefers the calling tenant's own row over any
  // other company's same-keyed row, so install()/upgrade()/submitForReview()/
  // grantCapabilities() never silently act on a different company's manifest.
  async getVersion(tenantId: string, pluginId: string, version: string): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions_visible($1) WHERE plugin_id = $2 AND version = $3
       ORDER BY (publisher_company_id = $1) DESC
       LIMIT 1`,
      [tenantId, pluginId, version],
    );
    return rows[0] ?? null;
  }

  // D-06's install-from-catalog resolution path (Plan 39-05's
  // installFromCatalog()) — resolving by the version row's own UUID rather
  // than by a `(plugin_id, version)` string pair is what actually closes
  // RESEARCH.md's Open Question 2 / this file's own DISTINCT ON collision
  // note above: two different companies can legitimately publish under the
  // same human-chosen `plugin_id`, so a string-based lookup across the now
  // cross-company-visible catalog is genuinely ambiguous (which company's
  // row does it mean?) — the row's own primary key never is. Still routes
  // through plugin_versions_visible($1), so a tenant can only resolve a
  // version that's actually visible to them (their own row regardless of
  // status, or any company's published row) — never another company's
  // draft/submitted/rejected/revoked row.
  async getVersionById(tenantId: string, versionId: string): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions_visible($1) WHERE id = $2`,
      [tenantId, versionId],
    );
    return rows[0] ?? null;
  }

  async listVersions(tenantId: string, pluginId: string): Promise<PluginVersionRow[]> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions_visible($1) WHERE plugin_id = $2
       ORDER BY version_major DESC, version_minor DESC, version_patch DESC`,
      [tenantId, pluginId],
    );
    return rows;
  }

  // Review-state write methods below. Each is a single-row UPDATE guarded by
  // a `WHERE id = $1 AND status = '<expected prior state>'` clause, returning
  // `null` (never throwing) on a state-mismatch/no-op race — the service
  // layer decides what a null return means for its caller.

  async markSubmitted(versionId: string): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `UPDATE plugin_versions SET status = 'submitted', submitted_at = NOW()
       WHERE id = $1 AND status = 'draft'
       RETURNING *`,
      [versionId],
    );
    return rows[0] ?? null;
  }

  // Used by BOTH the reviewer's manual approve (Plan 39-05's approve(),
  // reviewedBy/reviewedByEmail set, reviewReason: null) and the patch-release
  // auto-approval path (submitForReview(), reviewedBy: null,
  // reviewedByEmail: null, reviewReason: 'auto: patch release, no
  // action-set change') — the service layer decides the argument values,
  // there is deliberately no separate markAutoApproved method. D-07: origin
  // flips to 'marketplace' ONLY here, at the moment a version actually
  // becomes published — never at submit time.
  // Guarded like every sibling review-state mutator: WHERE status IN
  // ('submitted', 'draft') covers both callers (approve() only ever calls
  // this from 'submitted'; submitForReview()'s auto-approval branch only
  // ever calls this from 'draft'). Without this guard a racing approve()
  // could unconditionally overwrite a concurrent reject()/revoke() decision,
  // undermining D-11's "revoked is a permanent dead-end" invariant.
  async markPublished(
    versionId: string,
    input: { reviewedBy: string | null; reviewedByEmail: string | null; reviewReason: string | null },
  ): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `UPDATE plugin_versions
       SET status = 'published', origin = 'marketplace', published_at = NOW(),
           reviewed_by = $2, reviewed_by_email = $3, reviewed_at = NOW(), review_reason = $4
       WHERE id = $1 AND status IN ('submitted', 'draft')
       RETURNING *`,
      [versionId, input.reviewedBy, input.reviewedByEmail, input.reviewReason],
    );
    return rows[0] ?? null;
  }

  async markRejected(
    versionId: string,
    input: { reviewedBy: string; reviewedByEmail: string; reason: string },
  ): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `UPDATE plugin_versions
       SET status = 'rejected', reviewed_by = $2, reviewed_by_email = $3, reviewed_at = NOW(), review_reason = $4
       WHERE id = $1 AND status = 'submitted'
       RETURNING *`,
      [versionId, input.reviewedBy, input.reviewedByEmail, input.reason],
    );
    return rows[0] ?? null;
  }

  // D-10: this method must NEVER touch `installed_action_grants` —
  // revocation is a read-time visual flag only, never a second enforcement
  // path on top of the existing 403 install/assignment gate.
  async markRevoked(
    versionId: string,
    input: { reviewedBy: string; reviewedByEmail: string; reason: string },
  ): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `UPDATE plugin_versions
       SET status = 'revoked', reviewed_by = $2, reviewed_by_email = $3, reviewed_at = NOW(), review_reason = $4
       WHERE id = $1 AND status = 'published'
       RETURNING *`,
      [versionId, input.reviewedBy, input.reviewedByEmail, input.reason],
    );
    return rows[0] ?? null;
  }

  // Used by approve/reject/revoke, which are cross-tenant reviewer actions by
  // design — ownership is irrelevant there, unlike submitForReview's explicit
  // ownership check in Plan 39-05. No tenant param.
  async findVersionById(versionId: string): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions WHERE id = $1`,
      [versionId],
    );
    return rows[0] ?? null;
  }

  // Used by Plan 39-05's patch-release auto-approval comparison.
  async latestPublishedVersion(publisherCompanyId: string, pluginId: string): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions
       WHERE publisher_company_id = $1 AND plugin_id = $2 AND status = 'published'
       ORDER BY version_major DESC, version_minor DESC, version_patch DESC
       LIMIT 1`,
      [publisherCompanyId, pluginId],
    );
    return rows[0] ?? null;
  }

  // `listReviewQueue()` and `listPublishedCatalog()` below are the
  // *reviewer* visibility boundary — deliberately unscoped by tenant because
  // reviewers are cross-tenant by design (D-02/D-03/MKT-04), and the
  // authorization boundary lives at the service layer
  // (`requireMarketplaceReviewer`, Plan 39-05), not here. This is
  // structurally DISTINCT from `plugin_versions_visible()`'s *company*
  // visibility boundary above, which every company-facing catalog read
  // (`listVisiblePlugins`/`getVersion`/`getVersionById`/`latestVersionFor`/
  // `listVersions`) routes through. Call this out explicitly so a future 4th
  // read path never wrongly assumes `plugin_versions_visible()` alone covers
  // reviewer access, or mistakes these two methods' lack of a tenant filter
  // for a bug rather than a deliberate, differently-gated trust boundary.
  async listReviewQueue(): Promise<ReviewQueueItem[]> {
    const { rows } = await db.query<ReviewQueueItem>(
      `SELECT pv.*, c.name AS publisher_company_name
       FROM plugin_versions pv
       JOIN companies c ON c.id = pv.publisher_company_id
       WHERE pv.status = 'submitted'
       ORDER BY pv.submitted_at ASC`,
    );
    return rows;
  }

  // This is the reviewer's browse-to-revoke list (MKT-04) — including
  // 'revoked' rows lets the UI show already-revoked versions for
  // reference/audit alongside currently-revocable 'published' ones; the
  // frontend (Plan 39-09) only enables the revoke action on
  // status === 'published' rows.
  async listPublishedCatalog(): Promise<ReviewQueueItem[]> {
    const { rows } = await db.query<ReviewQueueItem>(
      `SELECT pv.*, c.name AS publisher_company_name
       FROM plugin_versions pv
       JOIN companies c ON c.id = pv.publisher_company_id
       WHERE pv.status IN ('published', 'revoked')
       ORDER BY pv.published_at DESC`,
    );
    return rows;
  }

  // Two SQL statements total, regardless of install-row count:
  //   1) plugin_installs joined to plugin_versions (pinned manifest) plus a
  //      correlated subquery computing each row's latest visible version —
  //      this keeps "update available?" out of a per-row `latestVersionFor`
  //      call, which would otherwise reintroduce the exact N+1 shape this
  //      method's grants query (2) is written to avoid.
  //   2) one batched `array_agg` grants query keyed by ANY($1::uuid[]).
  // Plain pooled read — called standalone by plugins.service.ts::listInstalls,
  // never inside a transaction.
  async listInstalls(tenantId: string): Promise<PluginInstallDetail[]> {
    const { rows } = await db.query<InstallJoinRow>(
      `SELECT pi.*, pv.manifest AS manifest, pv.status AS pinned_version_status,
         pv.review_reason AS pinned_version_review_reason,
         (
           SELECT lv.version FROM plugin_versions lv
           WHERE (lv.publisher_company_id IS NULL OR lv.publisher_company_id = pi.tenant_id)
             AND lv.plugin_id = pi.plugin_id
           ORDER BY lv.version_major DESC, lv.version_minor DESC, lv.version_patch DESC
           LIMIT 1
         ) AS latest_version
       FROM plugin_installs pi
       JOIN plugin_versions pv ON pv.id = pi.pinned_version_id
       WHERE pi.tenant_id = $1
       ORDER BY pi.created_at DESC`,
      [tenantId],
    );

    const installIds = rows.map((row) => row.id);
    const { rows: grantRows } = await db.query<{ plugin_install_id: string; kinds: string[] }>(
      `SELECT plugin_install_id, array_agg(action_kind) AS kinds
       FROM installed_action_grants
       WHERE plugin_install_id = ANY($1::uuid[])
       GROUP BY plugin_install_id`,
      [installIds],
    );
    const grantsByInstallId = new Map<string, string[]>();
    for (const grantRow of grantRows) {
      grantsByInstallId.set(grantRow.plugin_install_id, grantRow.kinds);
    }

    return rows.map((row) => {
      const { manifest, latest_version, pinned_version_status, pinned_version_review_reason, ...install } = row;
      const updateAvailableVersion =
        latest_version && latest_version !== install.pinned_version ? latest_version : null;
      return {
        install,
        manifest,
        granted_action_kinds: grantsByInstallId.get(install.id) ?? [],
        update_available_version: updateAvailableVersion,
        pinned_version_status,
        revoked_reason: pinned_version_status === 'revoked' ? pinned_version_review_reason : null,
      };
    });
  }

  // Standalone pre-transaction existence check — called before Plan 37-04's
  // uninstall()/upgrade() even open a transaction.
  async findInstallById(tenantId: string, installId: string): Promise<PluginInstallRow | null> {
    const { rows } = await db.query<PluginInstallRow>(
      `SELECT * FROM plugin_installs WHERE id = $1 AND tenant_id = $2`,
      [installId, tenantId],
    );
    return rows[0] ?? null;
  }

  // First-ever `plugin_versions` INSERT issued from application code — every
  // prior row in this table came from the 031_plugins.sql migration seed
  // only. `publisherCompanyId` MUST be the AUTHORING TENANT's own company id
  // for a company-local/AI-authored row, never `null` — `null` means
  // globally-visible builtin under `listVisiblePlugins()`'s existing
  // `publisher_company_id IS NULL OR = $1` predicate above. Plan 38-02's
  // `plugins.service.ts::authorAndInstall()` is the caller responsible for
  // always passing the authoring tenant's own id here; this method itself
  // never coerces or defaults the value. Deliberately has NO
  // `ON CONFLICT DO NOTHING` (unlike insertInstall below) — a real
  // id/version collision (racing concurrent saves) must surface as a
  // genuine `23505` constraint violation for the service layer to translate
  // into an AppError(409, ...), not silently return a fabricated/undefined
  // row.
  async insertVersion(client: PoolClient, input: {
    publisherCompanyId: string | null;
    pluginId: string;
    version: string;
    origin: PluginOrigin;
    title: string;
    manifest: Record<string, unknown>;
    declaredActionKinds: string[];
    createdBy: string | null;
  }): Promise<PluginVersionRow> {
    const [versionMajor, versionMinor, versionPatch] = input.version.split('.').map(Number);
    const { rows } = await client.query<PluginVersionRow>(
      `INSERT INTO plugin_versions
         (publisher_company_id, plugin_id, version, version_major, version_minor, version_patch, origin, title, manifest, declared_action_kinds, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        input.publisherCompanyId,
        input.pluginId,
        input.version,
        versionMajor,
        versionMinor,
        versionPatch,
        input.origin,
        input.title,
        JSON.stringify(input.manifest),
        input.declaredActionKinds,
        input.createdBy,
      ],
    );
    return rows[0];
  }

  // Takes a PoolClient FIRST so Plan 37-04's install() can run this INSERT and
  // the subsequent replaceInstallGrants() call inside one BEGIN/COMMIT/ROLLBACK
  // on a single connection. Returns null (never throws, never fabricates a row)
  // on an ON CONFLICT DO NOTHING no-op — the service layer decides that means
  // "already installed".
  async insertInstall(client: PoolClient, input: {
    tenantId: string;
    pluginId: string;
    pinnedVersion: string;
    pinnedVersionId: string;
    originAtInstall: PluginOrigin;
    confirmedActionKinds: string[];
    installedBy: string | null;
  }): Promise<PluginInstallRow | null> {
    const { rows } = await client.query<PluginInstallRow>(
      `INSERT INTO plugin_installs
         (tenant_id, plugin_id, pinned_version, pinned_version_id, origin_at_install, confirmed_action_kinds, installed_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_id, plugin_id) DO NOTHING
       RETURNING *`,
      [
        input.tenantId,
        input.pluginId,
        input.pinnedVersion,
        input.pinnedVersionId,
        input.originAtInstall,
        input.confirmedActionKinds,
        input.installedBy,
      ],
    );
    return rows[0] ?? null;
  }

  async updateInstallVersion(client: PoolClient, input: {
    tenantId: string;
    installId: string;
    pinnedVersion: string;
    pinnedVersionId: string;
    confirmedActionKinds: string[];
  }): Promise<PluginInstallRow> {
    const { rows } = await client.query<PluginInstallRow>(
      `UPDATE plugin_installs
       SET pinned_version = $1, pinned_version_id = $2, confirmed_action_kinds = $3, updated_at = NOW()
       WHERE id = $4 AND tenant_id = $5
       RETURNING *`,
      [input.pinnedVersion, input.pinnedVersionId, input.confirmedActionKinds, input.installId, input.tenantId],
    );
    return rows[0];
  }

  async deleteInstall(client: PoolClient, tenantId: string, installId: string): Promise<void> {
    await client.query(
      `DELETE FROM plugin_installs WHERE id = $1 AND tenant_id = $2`,
      [installId, tenantId],
    );
  }

  // Runs inside the caller's transaction. Always issues the DELETE, even when
  // the new action-kind set is empty — do not special-case an empty array
  // into a no-op, or a grant revocation would silently fail to clear rows.
  async replaceInstallGrants(
    client: PoolClient,
    input: { tenantId: string; installId: string; actionKinds: string[]; grantedBy: string | null },
  ): Promise<void> {
    await client.query(
      `DELETE FROM installed_action_grants WHERE plugin_install_id = $1`,
      [input.installId],
    );
    for (const actionKind of input.actionKinds) {
      await client.query(
        `INSERT INTO installed_action_grants (tenant_id, action_kind, plugin_install_id, granted_by)
         VALUES ($1, $2, $3, $4)`,
        [input.tenantId, actionKind, input.installId, input.grantedBy],
      );
    }
  }

  // Takes a PoolClient FIRST so Plan 37-04's uninstall() can run this in-use
  // check and the subsequent DELETE FROM plugin_installs inside ONE
  // transaction on the SAME connection — closing the check-then-act race
  // (a concurrent program save referencing the plugin between the check and
  // the delete cannot slip through only if both queries share one client).
  async countProgramsUsingPlugin(client: PoolClient, tenantId: string, pluginId: string): Promise<number> {
    const { rows } = await client.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM programs
       WHERE company_id = $1
         AND jsonb_path_exists(config, '$.blocks[*] ? (@.kind == "plugin" && @.pluginId == $pid)', jsonb_build_object('pid', $2::text))`,
      [tenantId, pluginId],
    );
    return rows[0]?.count ?? 0;
  }

  // Curated cross-tenant dump of the marketplace catalog for on-prem sync
  // (D-12: export/import is the ONLY marketplace sync path this phase ships
  // — a manual export/import JSON bundle, never a live/optional network
  // pull). Exporting both 'published' and 'revoked' rows lets a freshly
  // syncing on-prem deployment learn about revocations from day one; per
  // D-14, a version already imported once will never be *updated* by a
  // later re-import (skip-on-conflict is always correct for immutable
  // versions) — this is an accepted, explicitly-locked limitation, not a
  // bug to work around here. Reviewer-gated at the service layer, not here
  // — no tenant parameter.
  async exportCatalog(): Promise<ExportBundleVersion[]> {
    // pv.id deliberately omitted from the SELECT — it's the source
    // deployment's internal row id, not part of ExportBundleVersion, and
    // must never leak into a bundle meant to be portable across deployments.
    const { rows } = await db.query<ExportBundleVersion>(
      `SELECT pv.publisher_company_id, c.name AS publisher_company_name, pv.plugin_id, pv.version,
              pv.version_major, pv.version_minor, pv.version_patch, pv.origin, pv.title, pv.manifest,
              pv.declared_action_kinds, pv.status, pv.published_at, pv.reviewed_by_email, pv.review_reason
       FROM plugin_versions pv
       JOIN companies c ON c.id = pv.publisher_company_id
       WHERE pv.status IN ('published', 'revoked')
       ORDER BY pv.plugin_id, pv.version_major, pv.version_minor, pv.version_patch`,
    );
    return rows;
  }

  // `created_by`/`reviewed_by` are ALWAYS NULL on import — the real FK
  // columns cannot possibly reference the exporting deployment's user UUIDs
  // on a structurally independent on-prem instance; `reviewed_by_email` is
  // the durable, portable audit trail. Runs entirely on the passed-in
  // `client` (never `db.query`) so the caller can wrap the whole bundle
  // import in one transaction. `ON CONFLICT ... DO NOTHING` only — never an
  // UPDATE (D-14) — an already-imported version's row can never be silently
  // overwritten by a malicious or malformed bundle.
  async importCatalog(client: PoolClient, bundle: ImportBundleDto): Promise<ImportCatalogResult> {
    let imported = 0;
    for (const v of bundle.versions) {
      // Placeholder company row — never overwrites a real local company
      // that happens to reuse the id.
      await client.query(
        `INSERT INTO companies (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
        [v.publisher_company_id, v.publisher_company_name],
      );
      const { rowCount } = await client.query(
        `INSERT INTO plugin_versions
           (publisher_company_id, plugin_id, version, version_major, version_minor, version_patch,
            origin, title, manifest, declared_action_kinds, created_by, status, published_at,
            reviewed_by, reviewed_by_email, review_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,$11,$12,NULL,$13,$14)
         ON CONFLICT ON CONSTRAINT plugin_versions_publisher_id_version_uniq DO NOTHING`,
        [
          v.publisher_company_id,
          v.plugin_id,
          v.version,
          v.version_major,
          v.version_minor,
          v.version_patch,
          v.origin,
          v.title,
          JSON.stringify(v.manifest),
          v.declared_action_kinds,
          v.status,
          v.published_at,
          v.reviewed_by_email,
          v.review_reason,
        ],
      );
      imported += rowCount ? 1 : 0;
    }
    return { imported, skipped: bundle.versions.length - imported };
  }

  async recordSyncLog(
    client: PoolClient,
    input: { importedBy: string | null; bundleExportedAt: string; versionsImported: number; versionsSkipped: number },
  ): Promise<void> {
    await client.query(
      `INSERT INTO marketplace_sync_log (imported_by, bundle_exported_at, versions_imported, versions_skipped)
       VALUES ($1, $2, $3, $4)`,
      [input.importedBy, input.bundleExportedAt, input.versionsImported, input.versionsSkipped],
    );
  }

  async getLastSyncedAt(): Promise<Date | null> {
    const { rows } = await db.query<{ last_synced_at: Date | null }>(
      `SELECT MAX(imported_at) AS last_synced_at FROM marketplace_sync_log`,
    );
    return rows[0]?.last_synced_at ?? null;
  }

  // Lazy per-tenant self-heal for companies created after the Plan 37-01
  // migration ran. Called standalone from plugins.service.ts::listInstalls
  // OUTSIDE any transaction — correctly takes no `client` parameter. Both
  // statements are scoped to the single tenant via $1, never a cross-company
  // `companies` join/backfill.
  async ensureBuiltinInstalls(tenantId: string): Promise<void> {
    await db.query(
      `INSERT INTO plugin_installs (tenant_id, plugin_id, pinned_version, pinned_version_id, origin_at_install, confirmed_action_kinds)
       SELECT $1, pv.plugin_id, pv.version, pv.id, 'builtin', pv.declared_action_kinds
       FROM plugin_versions pv
       WHERE pv.origin = 'builtin' AND pv.publisher_company_id IS NULL
       ON CONFLICT (tenant_id, plugin_id) DO NOTHING`,
      [tenantId],
    );
    await db.query(
      `INSERT INTO installed_action_grants (tenant_id, action_kind, plugin_install_id, granted_by)
       SELECT pi.tenant_id, unnest(pi.confirmed_action_kinds), pi.id, NULL
       FROM plugin_installs pi
       WHERE pi.tenant_id = $1 AND pi.origin_at_install = 'builtin'
       ON CONFLICT ON CONSTRAINT installed_action_grants_tenant_install_kind_uniq DO NOTHING`,
      [tenantId],
    );
  }
}

export const pluginsRepository = new PluginsRepository();
