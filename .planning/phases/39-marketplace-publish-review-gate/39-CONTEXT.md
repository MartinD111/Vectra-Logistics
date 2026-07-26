# Phase 39: Marketplace Publish & Review Gate - Context

**Gathered:** 2026-07-26
**Status:** Ready for planning

<domain>
## Phase Boundary

Adds an explicit, per-version, human-gated cross-company publish flow on top of the immutable `plugin_versions` model Phase 37 already shipped: `draft → submitted → approved/rejected → published`, never automatic on save. The first cross-company publish of any plugin version requires approval from an env-configured allow-listed reviewer; a patch release that doesn't change the declared action set may pass through automated structural re-review alone. Every cross-company catalog read (the palette's existing `listVisiblePlugins()`) goes through one centralized `approved + published` filter — proven by a tenant-isolation test showing the catalog is cross-company-visible while installs and review records stay tenant-scoped. A reviewer can reject or revoke/un-publish a version after the fact; companies that already installed a revoked version see a visible flag, not a silent uninstall. On-prem/air-gapped deployments participate via an explicit export/import catalog bundle, gated by `deploymentCapabilities`, never assumed to have live cloud reach. Requirements: MKT-01, MKT-02, MKT-03, MKT-04, MKT-05.

Out of scope (build on top of this phase, not in it): connector lifecycle (Phase 40+); any new standalone "browse the marketplace" UI (decided against below — approved plugins surface inline in the existing palette); usage-gated promotion tiers, paid/revenue-share plugins, external/anonymous publishers (all explicitly out of scope per REQUIREMENTS.md).

</domain>

<decisions>
## Implementation Decisions

### Reviewer Workflow
- **D-01:** The env-configured reviewer allow-list matches by **email**, not user id (e.g. `MARKETPLACE_REVIEWERS=alice@co.com,bob@co.com`) — human-readable/maintainable in deploy config, consistent with how other optional env vars (`MS_CLIENT_ID`, etc.) are documented in `.env.example`. Requires a lookup from the authenticated user's email to check allow-list membership at request time.
- **D-02:** Reviewers get a **dedicated review queue page** (new small UI surface, not API-only) listing submitted versions cross-company with approve/reject actions — there is no admin/reviewer surface anywhere in the codebase to extend, so this is new but scoped to a single list+action view.
- **D-03:** The review queue shows the **full manifest JSON + declared_action_kinds + publishing company** per submission — enough to judge both UI behavior and capability blast-radius in one view, no drill-in required.
- **D-04:** Reject/revoke actions **require a short text reason**, stored on the version/review row. The publisher finds out passively — next time they view their plugin's submission/install status — no new notification channel or background polling.

### Submission & Catalog Browsing
- **D-05:** "Submit for marketplace" is a **new action on the existing Installed Plugins management surface** (`InstalledPluginsCard.tsx`), available on a company-owned (non-builtin) install — reuses the existing management UI rather than adding a standalone publishing page.
- **D-06:** Other companies discover approved+published plugins **inline in the existing palette** — `listVisiblePlugins()` (or its replacement centralized query per MKT-03) is extended to also return other companies' approved+published rows alongside builtin/own-company plugins, tagged with the existing `origin: 'marketplace'` label (PLG-05 already requires this badge). No new dedicated "browse marketplace" page.
  - **Addendum (added during plan revision, post-checker):** The first planning pass extended the backend query (MKT-03) but shipped no UI consumer of it, silently dropping the discovery half of this decision — RESEARCH.md's Open Question 2 had explicitly flagged that `listAvailable()`/`GET /plugins` had zero frontend callers, and 39-UI-SPEC.md's initial scope call incorrectly deferred the whole surface rather than resolving the flagged gap. Resolution: D-06 is concretely scoped to a **minimal "Available from other companies" section on `InstalledPluginsCard.tsx`** (still inline in an existing management surface, per this decision's original wording — not a new dedicated browse page) wired to the already-existing `listAvailable()` endpoint. Installing from this section resolves the target catalog entry by its own row id (`getVersionById()`/`POST /marketplace/:versionId/install`), never by an ambiguous `(plugin_id, version)` string pair, which is what actually closes the `plugin_id` cross-company-collision keying question RESEARCH.md's Pattern 2/Open Question 2 raised. See 39-UI-SPEC.md's revised scope call for the UI contract.
- **D-07:** A company **can submit an AI-authored plugin (`origin: 'ai'`) directly** for marketplace review — no forced re-authoring/promotion to `company` origin first. This matches AIP-02's "can be promoted into Phase 39's submission flow without going through a second gate." The version's `origin` column flips to `'marketplace'` only once actually approved and published.
- **D-08:** Installing a marketplace-origin plugin still goes through the **exact same capability-grant confirmation screen** as any `company`/`ai` install (PLG-04) — no exception. Review approval is a curation/UI-safety signal for the catalog, not a substitute for the installing company's own action-grant consent.

### Revocation UX
- **D-09:** A revoked version shows as a **warning badge on that specific install row** in `InstalledPluginsCard.tsx` (reusing the same visual slot as the existing "update available" badge), carrying the reviewer's reason from D-04 — no new banner/forced-acknowledgment system.
- **D-10:** Revocation is a **visual flag only** — it does NOT touch `installed_action_grants` or otherwise block the install's durable actions from executing. This matches MKT-04's literal wording ("visible flag rather than a silent uninstall") and avoids creating a second enforcement path alongside Phase 35's existing grant checks (mirrors the platform's general "don't duplicate enforcement" principle already applied to the credit-risk semaphore).
- **D-11:** A revoked version is a **permanent dead-end row** — the publisher cannot edit/resubmit the same version. Any fix ships as a new version number through the normal submit flow (existing MKT-02 patch/minor/major re-review rules apply as usual). This follows directly from PLG-02's immutable-per-version-row rule already locked in Phase 37 — no reopening an immutable row.

### On-Prem Catalog Sync
- **D-12:** On-prem/air-gapped participation is a **manual export/import bundle** (JSON), not any form of live/optional network pull — the only shape consistent with "never assumed to have live cloud reach" for genuinely air-gapped installs.
- **D-13:** The **export endpoint is reviewer-only** (`GET /api/v1/plugins/marketplace/export` or similar, gated by the same D-01 allow-list check as approve/reject) — the export is a curated cross-tenant catalog dump and sits behind the same trust boundary as approving a submission, not open to any authenticated company user.
- **D-14:** The **import endpoint is admin-only and gated by `deploymentCapabilities.mode === 'on-prem'`**, upserting `plugin_versions` by `(publisher_company_id, id, version)` identity and **skipping rows that already exist on conflict** — immutable versions mean "skip on conflict" is always correct; there is never a legitimate "overwrite an existing version" case.
- **D-15:** On-prem **tracks and surfaces a last-synced timestamp** (a small sync-metadata row/column, `imported_at`) shown wherever marketplace-origin plugins appear — cheap to add, and directly avoids the "looks broken, files a support ticket" on-prem UX pitfall this milestone's research explicitly flagged for marketplace features.

### Claude's Discretion
- Exact review-state storage shape: a `status` column (+`reviewed_by`/`reviewed_at`/`review_reason`) directly on `plugin_versions` vs. a separate `plugin_reviews`/`plugin_publish_requests` table joined 1:1 — research/planning decides based on which keeps the MKT-03 "one centralized query" cleanest, following the existing single-connection-transaction and per-table-ownership patterns already used in `plugins.repository.ts`.
- Exact migration number (next after `031_plugins.sql`) and column/table names for the review-state and sync-metadata additions.
- Exact route paths and DTO shapes for submit/approve/reject/revoke/export/import — should extend `plugins.routes.ts`/`plugins.dto.ts` following the established `[domain].controller.ts → .service.ts → .repository.ts` layering, not a new domain.
- Whether the reviewer allow-list check is a new small middleware/helper (e.g. `requireMarketplaceReviewer(ctx)`) or inlined per-route — planning's call, but it must be centrally defined once and reused by review-queue-read, approve, reject, revoke, and export routes (all five need the same check).
- Exact UI placement/wording of the review queue page and the "submit for marketplace" action's confirmation copy.
- How "patch release, no action-set change" auto-approval is technically detected — the existing `version_major`/`version_minor`/`version_patch` columns and `declared_action_kinds` array already carry everything needed; planning decides the exact comparison/trigger point (on submit vs. a separate auto-review step).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone & Requirements
- `.planning/PROJECT.md` — v7.0 milestone goal, Platform Vision framing
- `.planning/REQUIREMENTS.md` §"Marketplace & Review (MKT)" — MKT-01 through MKT-05 full requirement text; also the "Out of Scope" table's anti-features (fully-automated no-human first publish, open/anonymous publishers, paid/revenue-share plugins — all explicitly disallowed)
- `.planning/ROADMAP.md` §"Phase 39: Marketplace Publish & Review Gate" — goal, dependency on Phase 37 (independent of Phase 38), and the 5 success criteria this phase must satisfy
- `.planning/research/SUMMARY.md` §"Phase 39: Marketplace Publish & Review Gate" (~line 121-125) — delivers list, "resolve Open Question 2" (reviewer surface) and "resolve Open Question 3" (on-prem behavior), and the explicit pitfalls this phase must avoid (4, 5, 13)
- `.planning/research/PITFALLS.md` — **Pitfall 4** (wrong-table copy of "no company_id filter" — the catalog query must stay cross-company-visible while `plugin_installs`/reviews stay tenant-scoped), **Pitfall 5** (approval-gate state must be enforced in the query layer, not just service/UI — model `draft→submitted→approved/rejected→published` as a DB column checked in the query itself), **Pitfall 13** (marketplace/publish flow assuming network reachability breaks on-prem — resolved by D-12 through D-15)
- `.planning/STATE.md` — "v7.0 marketplace reviewer model is an env-configured allow-list of operator user IDs/emails (MKT-02), not a new `is_platform_admin` DB role" and "v7.0 on-prem marketplace participation is via catalog sync/export-import (MKT-05), not live cloud reach" — both already-locked milestone-level decisions this phase's D-01/D-12 make concrete

### Phase 37 (plugin registry — the immutable-version model this phase extends with review state)
- `.planning/phases/37-backend-plugin-registry-install/37-CONTEXT.md` — D-01/D-02 (builtin seeding + drift test), D-03/D-04 (per-install grant model), D-09 (origin label) — all preserved unchanged by this phase
- `apps/api/src/domains/plugins/plugins.repository.ts::listVisiblePlugins()` (lines 26-34) — the exact query MKT-03's "one centralized `approved + published` query" must extend/replace; currently has NO review-state filter at all (no `status` column exists yet on `plugin_versions`) — this phase adds that filter
- `apps/api/src/domains/plugins/plugins.repository.ts::insertVersion()` (lines 145-176) — deliberately has no `ON CONFLICT` (a real id/version collision surfaces as `23505` for the service to translate to 409); D-14's import upsert is the first place in this file that needs `ON CONFLICT DO NOTHING` semantics instead
- `apps/api/src/domains/plugins/plugins.types.ts` — `PluginVersionRow` (no `status`/review fields yet — this phase's migration adds them), `PluginOrigin` (`'builtin' | 'company' | 'ai' | 'marketplace'` — `'marketplace'` already exists in the type, unused until this phase)
- `apps/workspaces/src/components/miniProgram/InstalledPluginsCard.tsx` — the existing install-management UI; D-05 (submit action), D-09 (revocation badge) extend this component, reusing its existing "update available" badge pattern

### Phase 35 (capability/deployment foundation this phase reuses)
- `apps/api/src/core/auth/request-context.ts` — `DeploymentCapabilities` interface (`mode`, `allowsLocalAiProxy`, `allowsSelfSignup`, `allowsExplicitFallbacks`, `requiresTrustedPublicEdges`) and `buildDeploymentCapabilities()` (lines 36-44) — D-14's on-prem gate adds a new capability flag here (e.g. `allowsCatalogImport: mode === 'on-prem'`) following this exact pattern, not a bespoke `if (process.env.DEPLOYMENT_MODE === ...)` check inline
- `apps/api/src/domains/actions/actions.repository.ts` — `installed_action_grants` table/grant-check pattern D-10 deliberately does NOT touch on revocation

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/domains/plugins/plugins.repository.ts::listVisiblePlugins()` — the query this phase's MKT-03 centralized catalog view extends (add review-state filter + cross-company approved+published rows).
- `apps/api/src/domains/plugins/plugins.repository.ts::insertVersion()`/`insertInstall()` — the immutable-row-insert pattern D-11/D-14 follow (never UPDATE a published version row).
- `apps/workspaces/src/components/miniProgram/InstalledPluginsCard.tsx` — existing "update available" badge component/pattern D-09 reuses visually for the revocation warning.
- `apps/api/src/core/auth/request-context.ts::buildDeploymentCapabilities()` — the established deployment-capability-flag pattern D-14's on-prem import gate must follow.

### Established Patterns
- Domain layering: `[domain].controller.ts → .service.ts → .repository.ts → .types.ts → .routes.ts`, DTOs in `dto/` with Zod — all new submit/approve/reject/revoke/export/import operations extend the existing `plugins` domain, no new domain.
- Single-connection transaction pattern (`db.connect()` → `BEGIN`/`COMMIT`/`ROLLBACK`) already used by `install()`/`upgrade()`/`uninstall()` in `plugins.service.ts` — state-transition writes (submit→submitted, approve→published, reject, revoke) should follow this same shape.
- Immutable per-version rows, "latest" computed at read time (PLG-02) — this phase's review-state columns are additive metadata on the same immutable row, never a reason to mutate manifest/version identity fields.

### Integration Points
- Backend: `plugins` domain gains review-state columns/table (migration `032_*.sql` or next available number), submit/approve/reject/revoke/export/import endpoints, and a `requireMarketplaceReviewer` check (D-01) reused across 5 routes.
- Backend: `request-context.ts`'s `DeploymentCapabilities` gains a catalog-import flag (D-14).
- Frontend: `InstalledPluginsCard.tsx` gains a "Submit for marketplace" action (D-05) and a revocation warning badge (D-09); the palette hydration path picks up cross-company marketplace-origin plugins automatically once `listVisiblePlugins()` is extended (D-06) — no new frontend data-fetching surface beyond a new reviewer-only queue page (D-02).

</code_context>

<specifics>
## Specific Ideas

No visual/UI references. The user's shaping concerns were consistently about reuse and avoiding new enforcement/UI surfaces beyond what's strictly needed: (1) reviewer identity via readable env-configured email allow-list, not a new DB role; (2) submission and revocation both live on the existing Installed Plugins management surface rather than new pages; (3) marketplace plugins surface inline in the existing palette, not a separate "app store" browse page; (4) revocation is a visible warning only — it must not create a second action-enforcement path alongside the existing capability-grant system; (5) on-prem catalog sync is explicitly manual/bundle-based with a visible last-synced timestamp, never assumed-reachable.

</specifics>

<deferred>
## Deferred Ideas

None beyond what REQUIREMENTS.md already places in v2/Out of Scope (usage-gated promotion tiers, paid/revenue-share plugins, external/anonymous publishers) — discussion stayed within phase scope.

### Reviewed Todos (not folded)
None — no todos matched Phase 39 (`gsd-sdk query todo.match-phase 39` returned 0 matches).

</deferred>

---

*Phase: 39-Marketplace Publish & Review Gate*
*Context gathered: 2026-07-26*
