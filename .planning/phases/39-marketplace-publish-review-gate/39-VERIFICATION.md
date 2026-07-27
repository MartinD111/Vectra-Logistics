---
phase: 39-marketplace-publish-review-gate
verified: 2026-07-27T00:00:00Z
status: passed
score: 5/5 must-haves verified
overrides_applied: 0
---

# Phase 39: Marketplace Publish & Review Gate Verification Report

**Phase Goal:** Add a review-state lifecycle to marketplace plugin versions (draft → submitted → rejected/published/revoked), a reviewer allow-list gate, a centralized cross-tenant catalog visibility function, a D-06 install-from-catalog path, and an on-prem sync export/import pair — replacing the never-built marketplace publish/review flow described in ROADMAP.md's Phase 39 entry.
**Verified:** 2026-07-27
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (ROADMAP Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Publishing a plugin version across companies requires an explicit submission flow (`draft → submitted → approved/rejected → published`), never automatic on save | ✓ VERIFIED | `032_plugin_marketplace_review.sql` adds `status` CHECK column (draft/submitted/rejected/published/revoked). `plugins.repository.ts::markSubmitted/markPublished/markRejected/markRevoked` are the only status mutators, all guarded `WHERE status = '<expected>'`. `plugins.service.ts::submitForReview()` requires an explicit admin-triggered POST `/installs/:id/submit`; there is no code path that flips status on plain version save (`insertVersion` always inserts `status` default `'draft'`). Verified via `InstalledPluginsCard.tsx`'s "Submit for marketplace" button, gated to `pinned_version_status === 'draft'`. |
| 2 | The first cross-company publish of any plugin version is blocked until an env-configured allow-listed reviewer approves it; only a patch release that doesn't change the declared action set may pass through automated structural re-review alone | ✓ VERIFIED | `plugins.service.ts::submitForReview()` (lines 556-579): `priorPublished` must exist (i.e. NOT the first publish) AND be a patch-only bump AND have an unchanged normalized `declared_action_kinds` set for `actionSetUnchanged` auto-approval; otherwise falls to `markSubmitted` (human queue). Reviewer identity resolved via `requireMarketplaceReviewer()` (`core/auth/marketplaceReviewer.ts`), DB-resolved email against `MARKETPLACE_REVIEWERS` env allow-list, fails closed (403) when unset. Unit tests confirm: "submitForReview always human-gates the first-ever publish, regardless of the submitted version's own numbers (MKT-02)", "requires human review when the action set changed on an otherwise-patch release", "requires human review on a minor/major bump even with an unchanged action set" — all passing. |
| 3 | Every cross-company catalog read goes through one centralized `approved + published` query, proven by a tenant-isolation test showing the catalog is cross-company-visible while installs and review records are never cross-tenant-readable | ✓ VERIFIED | `plugin_versions_visible(p_tenant_id)` SQL function (migration) is the single centralized predicate (builtin / own-company / published). Every company-facing catalog read (`listVisiblePlugins`, `getVersion`, `getVersionById`, `latestVersionFor`, `listVersions`) selects FROM it — confirmed by direct code read of `plugins.repository.ts`. `plugins.marketplace.integration.test.ts` runs against real dev Postgres and proves: a published version from company A is visible to company B (cross-tenant catalog read), a draft version from company A is NOT visible to company B, `plugin_installs` stays tenant-scoped (company B cannot see company A's install row), and a company always sees its own draft regardless of status. All 4 tests pass. |
| 4 | A reviewer can reject or revoke/un-publish a version after the fact, and companies that already installed a revoked version see a visible flag rather than a silent uninstall | ✓ VERIFIED | `reject()`/`revoke()` in `plugins.service.ts` both reviewer-gated, require a non-empty `reason`, guarded UPDATEs (`markRejected` WHERE status='submitted', `markRevoked` WHERE status='published'). `markRevoked` never touches `installed_action_grants` (D-10, confirmed by comment + `"revoke never calls replaceInstallGrants under any code path (D-10 regression guard)"` passing unit test). `InstalledPluginsCard.tsx` renders an amber "Revoked: {reason}" badge when `pinned_version_status === 'revoked'`, and the install remains in the list (not removed) — a visible flag, not a silent uninstall. `MarketplaceReviewQueue.tsx` provides the reviewer-side reject (with reason textarea) and revoke (with reason textarea + permanence warning) UI. |
| 5 | An on-prem/air-gapped deployment participates in the marketplace via catalog sync/export-import, gated explicitly by `deploymentCapabilities` — never assumed to have live cloud reach | ✓ VERIFIED | `request-context.ts::buildDeploymentCapabilities()` sets `allowsCatalogImport: mode === 'on-prem'`. `plugins.service.ts::importCatalog()` checks `ctx.deploymentCapabilities.allowsCatalogImport` before any body parsing/write (403 otherwise); `plugins.routes.ts` additionally applies `requireOnPremImport` middleware at the route layer (defense in depth). `exportCatalog()` is reviewer-gated (`requireMarketplaceReviewer`), returns a portable JSON bundle (schema_version/exported_at/exported_by_email/versions) with the internal `plugin_versions.id` UUID excluded (WR-02 fix verified in code). `importCatalog()` upserts via `ON CONFLICT ... DO NOTHING` only (D-14, never UPDATE), records a `marketplace_sync_log` row, and `getLastSyncedAt()` surfaces the last-synced timestamp in the UI (`InstalledPluginsCard.tsx`'s "Synced {date}" indicator, D-15). Unit test confirms import 403s when `allowsCatalogImport` is false, before parsing body or opening a transaction. |

**Score:** 5/5 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `database/migrations/032_plugin_marketplace_review.sql` | Review-state columns + `plugin_versions_visible()` function + `marketplace_sync_log` table | ✓ VERIFIED | Idempotent `ADD COLUMN IF NOT EXISTS` / `CREATE OR REPLACE FUNCTION` / `CREATE TABLE IF NOT EXISTS`, backfills builtin rows to `published`. |
| `apps/api/src/core/auth/marketplaceReviewer.ts` | DB-resolved email allow-list reviewer check, fail-closed | ✓ VERIFIED | `getReviewerAllowlist()` reads `MARKETPLACE_REVIEWERS` lazily; `requireMarketplaceReviewer()` fails closed on empty list, resolves email via DB lookup on `ctx.user.id`, never trusts client claim. Express middleware wrapper present and used in routes. |
| `apps/api/src/domains/plugins/plugins.repository.ts` | Centralized visibility reads, review-state writes, review queue/catalog/export/import | ✓ VERIFIED | All 5 status mutators present, guarded (CR-01 fix confirmed: `markPublished` now `WHERE status IN ('submitted','draft')`). `getVersion()` collision fix confirmed (WR-01: `ORDER BY (publisher_company_id = $1) DESC LIMIT 1`). `exportCatalog()` no longer selects `pv.id` (WR-02 fix confirmed). |
| `apps/api/src/domains/plugins/plugins.service.ts` | submitForReview/approve/reject/revoke/listReviewQueue/listPublishedCatalog/exportCatalog/importCatalog/installFromCatalog | ✓ VERIFIED | All methods present, correctly gated (`requireMarketplaceReviewer` for reviewer actions, `assertCapability('workspace.admin')` for company actions), transactional where needed. |
| `apps/api/src/domains/plugins/plugins.controller.ts` / `plugins.routes.ts` | 9 new marketplace endpoints + `requireOnPremImport` middleware, T-37-14 route ordering | ✓ VERIFIED | All 9 controller handlers present and wired to routes; literal-segment routes (`/installs`, `/author`, `/marketplace/*`) registered before generic `/:id/*` wildcards per T-37-14 convention. |
| `apps/workspaces/src/lib/api/plugins.api.ts` | Frontend client for marketplace endpoints | ✓ VERIFIED | `listReviewQueue`, `listPublishedCatalog`, `approveVersion`, `rejectVersion`, `revokeVersion`, `getSyncStatus`, `installFromCatalog`, `submitForReview` all present; `AvailablePlugin`/`ReviewQueueItem`/`PluginVersionSummary` types match backend response shapes. |
| `apps/workspaces/src/lib/hooks/usePluginReview.ts` | React Query hooks for review queue/catalog/approve/reject/revoke/sync-status | ✓ VERIFIED | All hooks present with correct query-key invalidation on mutation success. |
| `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` | Submit action, status badge, revocation badge, last-synced timestamp, D-06 catalog section | ✓ VERIFIED | "Submit for marketplace" button (gated to draft + non-builtin), `STATUS_TONE` badge, amber "Revoked: {reason}" badge, "Synced {date}" indicator, "Available from other companies" section filtering `origin === 'marketplace' && publisher_company_id !== own && !already installed`, with install confirm dialog disclosing action kinds (D-08). |
| `apps/workspaces/src/components/settings/MarketplaceReviewQueue.tsx` + `apps/workspaces/src/app/plugins/review/page.tsx` | Reviewer queue UI: full manifest + declared_action_kinds + publisher, approve/reject/revoke actions | ✓ VERIFIED | Pending Review section shows manifest JSON, declared actions, publisher name, approve/reject buttons with reason textarea for reject; Published — Revoke section with reason textarea + permanence warning; 403 access-denied state for non-reviewers. |
| `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` | MKT-03 real-DB tenant-isolation proof | ✓ VERIFIED | 4 tests against real dev Postgres, all pass (see Behavioral Spot-Checks). |
| `.env.example` | `MARKETPLACE_REVIEWERS` documented | ✓ VERIFIED | Line 71: `# MARKETPLACE_REVIEWERS=alice@company.com,bob@company.com` |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `InstalledPluginsCard.tsx` submit button | `POST /installs/:id/submit` | `useSubmitForReview()` → `pluginsApi.submitForReview()` | ✓ WIRED | Confirmed via hook chain in `usePluginInstalls.ts`/`plugins.api.ts`. |
| `MarketplaceReviewQueue.tsx` approve/reject/revoke | `POST /marketplace/:versionId/{approve,reject,revoke}` | `useApproveVersion/useRejectVersion/useRevokeVersion` | ✓ WIRED | All 3 hooks call the correct endpoints and invalidate the correct query keys on success. |
| `plugins.routes.ts` reviewer routes | `requireMarketplaceReviewerMw` | Express middleware chain | ✓ WIRED | `/marketplace/queue`, `/marketplace/published`, `/marketplace/:versionId/approve`, `/reject`, `/revoke`, `/export` all gated. Also re-checked inside the service layer (`requireMarketplaceReviewer` as first statement) — defense in depth. |
| `plugins.routes.ts` import route | `requireOnPremImport` + `requireCapability('workspace.admin')` | Middleware chain | ✓ WIRED | Route-level gate; service layer (`importCatalog()`) re-checks `ctx.deploymentCapabilities.allowsCatalogImport` independently before body parsing. |
| `InstalledPluginsCard.tsx` "Available from other companies" install button | `POST /marketplace/:versionId/install` | `useInstallFromCatalog()` → `pluginsApi.installFromCatalog()` → `installFromCatalog()` service → `getVersionById()` repository | ✓ WIRED | Resolves by row UUID, not ambiguous `(plugin_id, version)` string — confirmed by both code read and passing regression-guard unit test ("installFromCatalog resolves exclusively via getVersionById... getVersion is never called"). |
| `install()`/`upgrade()`/`submitForReview()`/`grantCapabilities()` | `getVersion()` (ambiguous string-pair lookup) | Direct repository call | ✓ WIRED (post-fix) | WR-01 collision now resolved deterministically via `ORDER BY (publisher_company_id = $1) DESC`. |

### Code Review Fix Verification

The 39-REVIEW.md flagged 2 Critical + 3 Warning findings; all 4 actionable findings (CR-01, WR-01, WR-02, WR-03) were claimed fixed in commit `48f1cc7`. Verified directly against current source, not the SUMMARY claim:

| Finding | Fix Claimed | Verified in Code | Evidence |
|---------|-------------|-------------------|----------|
| CR-01 | `markPublished()` guarded against race with reject/revoke | ✓ VERIFIED | `plugins.repository.ts:143`: `WHERE id = $1 AND status IN ('submitted', 'draft')`, returns `null` on no-op. `approve()`/`submitForReview()` both throw `AppError(409, ...)` on null return. |
| WR-01 | `getVersion()` collision resolved deterministically | ✓ VERIFIED | `plugins.repository.ts:70`: `ORDER BY (publisher_company_id = $1) DESC LIMIT 1` — prefers calling tenant's own row. |
| WR-02 | `exportCatalog()` no longer leaks internal UUID | ✓ VERIFIED | `plugins.repository.ts:461-464`: SELECT list explicitly omits `pv.id`, comment documents why. |
| WR-03 | Upgrade confirm dialog no longer falls back to stale manifest | ✓ VERIFIED | `InstalledPluginsCard.tsx:130-135`: if `e.details.declared` is not an array, shows `"Couldn't determine the new version's capabilities — try again"` instead of falling back to `install.manifest.durableAction`. |
| IN-01 | Left open (non-blocking doc nit) | Acceptable | Confirmed non-blocking per task instructions; no code correctness impact. |

Commit `48f1cc7` verified to exist in git history with exactly the claimed diff (`plugins.repository.ts` +28/-4, `plugins.service.ts` +8/-2, `InstalledPluginsCard.tsx` +21/-... lines).

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| MKT-03 tenant-isolation integration test (real Postgres) | `node --test src/domains/plugins/plugins.marketplace.integration.test.ts` | 4/4 pass | ✓ PASS |
| Full plugins + marketplaceReviewer unit/integration suite | `node --test src/domains/plugins/*.test.ts src/core/auth/marketplaceReviewer.test.ts` | 116/116 pass | ✓ PASS |
| Full API test suite | `npm test` (apps/api, live dev Postgres) | 357/360 pass, 3 fail | ⚠️ SEE BELOW |
| Re-run of failing tests in isolation | `node --test actions.repository.test.ts plugins.repository.test.ts` | Both suites pass on re-run (50/50) | ✓ PASS (confirms flake, not regression) |

**On the 3 full-suite failures:** All 3 are pre-existing, out-of-phase issues explicitly called out in the verification brief, and confirmed here by direct re-run rather than taking the claim at face value:
1. `folders.reorder-concurrency.integration.test.ts` (TREEAPI-02 + its cascading `after`-hook failure) — deterministic `42P18`/`25P02` Postgres parameter-type-inference error in phase-32 code (`folders.repository.ts`), unrelated to any phase-39 file. Reproduced twice, confirmed deterministic, confirmed unrelated (no phase-39 file in the stack trace).
2. `actions.repository.test.ts`'s `findGrantForInvocation` millisecond-boundary flake — reproduced the failure on the full-suite run, then re-ran the same file in isolation and it passed (50/50), consistent with the documented "mock rows construct `new Date()` twice and can straddle a 1ms boundary" explanation. Not a phase-39 file (`actions` domain, not `plugins`).

Neither failure touches any phase-39-owned file (`plugins.*`, `marketplaceReviewer.*`, `032_plugin_marketplace_review.sql`, or the marketplace frontend surfaces).

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|--------------|-------------|--------|----------|
| MKT-01 | 39-01, 39-03, 39-06, 39-07, 39-08, 39-10 | Explicit per-version submission flow, never automatic on save | ✓ SATISFIED | Truth #1 above |
| MKT-02 | 39-01, 39-02, 39-05, 39-06, 39-09, 39-10 | Human review gate blocks first cross-company publish; env allow-list reviewer identity; patch-only auto-review exception | ✓ SATISFIED | Truth #2 above |
| MKT-03 | 39-03, 39-04, 39-05, 39-06, 39-07, 39-08, 39-10 | One centralized `approved+published` query, tenant-isolation proven by test | ✓ SATISFIED | Truth #3 above; `plugins.marketplace.integration.test.ts` |
| MKT-04 | 39-01, 39-03, 39-06, 39-07, 39-08, 39-09, 39-10 | Reject/revoke after the fact; revoked = visible flag, not silent uninstall | ✓ SATISFIED | Truth #4 above |
| MKT-05 | 39-01, 39-03, 39-06, 39-07, 39-08, 39-10 | On-prem catalog sync export/import, gated by deploymentCapabilities | ✓ SATISFIED | Truth #5 above |

No orphaned requirements — all 5 MKT-* IDs declared across plans match REQUIREMENTS.md's "Marketplace & Review (MKT)" section exactly, and the ROADMAP.md traceability table lists all 5 mapped to Phase 39.

### Anti-Patterns Found

None. Scanned all phase-39-owned files (repository, service, controller, routes, types, DTOs, reviewer middleware, deployment-capabilities, migration, and all frontend surfaces — API client, hooks, both React components, review page) for `TBD`/`FIXME`/`XXX`/`TODO`/`HACK`/`PLACEHOLDER`/stub-shaped empty returns. Zero debt markers found. The two `placeholder=` matches in `MarketplaceReviewQueue.tsx` are HTML `<textarea placeholder="...">` attributes (legitimate UI copy), not stub markers. The one "Placeholder company row" comment in `plugins.repository.ts` documents a real, intentional design decision (a synthetic company row for import bundles referencing a not-yet-locally-known company id), not an incomplete implementation.

### Human Verification Required

None. Plan 39-10 was a `checkpoint:human-verify` task and has already been completed — the user personally drove a live browser session against the running stack and typed "approve" confirming all 11 manual steps (submit → review → approve → cross-tenant catalog read → install-from-catalog → reject → revoke with dual-visibility badge → durable action still works post-revocation → on-prem import gate returns 403), recorded in `39-10-SUMMARY.md`. This is treated as a completed, legitimate human verification per the verification brief — not re-requested here. No additional visual/UX items remain that automated checks or the completed human-verify checkpoint didn't already cover.

### Gaps Summary

No gaps. All 5 ROADMAP.md success criteria are independently verified against the actual codebase (not SUMMARY.md claims): the review-state lifecycle exists as a guarded status-column state machine, the reviewer allow-list gate is DB-resolved and fail-closed, the centralized `plugin_versions_visible()` cross-tenant visibility function is used by every company-facing read and proven cross-tenant-visible/tenant-isolated by a real-Postgres integration test, reject/revoke work with a visible non-destructive UI flag, and on-prem export/import is capability-gated at both route and service layers. The 4 actionable code-review findings (CR-01 critical race condition, WR-01 ambiguous collision, WR-02 UUID leak, WR-03 stale-manifest fallback) were independently re-verified as fixed in the current source, not merely trusted from the REVIEW.md/commit message claim. The 3 full-suite test failures were investigated and confirmed to be pre-existing, out-of-phase issues (phase-32 folders bug, actions-domain millisecond flake) with zero phase-39 files in either failure's call stack, and the flake was confirmed non-deterministic by a clean re-run.

---

_Verified: 2026-07-27_
_Verifier: Claude (gsd-verifier)_
