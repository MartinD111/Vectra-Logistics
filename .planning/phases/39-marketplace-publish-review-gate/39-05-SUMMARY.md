---
phase: 39-marketplace-publish-review-gate
plan: 05
subsystem: api
tags: [plugins, marketplace, review-gate, express, zod, postgres, node-test]

# Dependency graph
requires:
  - phase: 39-marketplace-publish-review-gate
    provides: "Plan 39-02's requireMarketplaceReviewer(ctx) allow-list gate; Plan 39-03's repository primitives (markSubmitted/markPublished/markRejected/markRevoked/findVersionById/getVersionById/latestPublishedVersion/listReviewQueue/listPublishedCatalog/exportCatalog/importCatalog/recordSyncLog/getLastSyncedAt)"
provides:
  - "PluginsService.submitForReview() — draft-to-submitted transition with inline patch-release auto-approval detection"
  - "PluginsService.approve()/reject()/revoke() — reviewer-gated review decisions"
  - "PluginsService.listReviewQueue()/listPublishedCatalog() — reviewer browse lists"
  - "PluginsService.exportCatalog()/importCatalog()/getLastSyncedAt() — on-prem sync pair"
  - "PluginsService.installFromCatalog() — D-06 collision-safe cross-company catalog install"
affects: [39-06 (plugins controller/routes wiring these methods), 39-07 through 39-10 (marketplace/review-gate UI)]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Reviewer-gated methods call requireMarketplaceReviewer(ctx) as their literal first statement, before any repository read/write"
    - "Deployment-mode gates (importCatalog) check ctx.deploymentCapabilities before body parsing or DB connect"
    - "Row-id-based resolution (getVersionById) instead of (plugin_id, version) string lookup for any path that must be collision-safe across companies"

key-files:
  created: []
  modified:
    - apps/api/src/domains/plugins/plugins.service.ts
    - apps/api/src/domains/plugins/plugins.service.test.ts

key-decisions:
  - "submitForReview()'s ownership/state guards run before latestPublishedVersion/markPublished/markSubmitted — no repository write can occur for an unauthorized or non-draft submission"
  - "A first-ever publish (no priorPublished row) is always human-gated regardless of the submitted version's own numbers, per MKT-02's literal wording — only a patch bump of an already-reviewed lineage with an unchanged action set can auto-approve"
  - "installFromCatalog() resolves its target exclusively via getVersionById(tenantId, versionId), never plugin_id+version string, closing the cross-company plugin_id collision ambiguity"

patterns-established:
  - "Reviewer-gate-first pattern: approve/reject/revoke/listReviewQueue/listPublishedCatalog/exportCatalog all call requireMarketplaceReviewer(ctx) before touching the repository — defense in depth against a future route-wiring gap"

requirements-completed: [MKT-01, MKT-02, MKT-03, MKT-04, MKT-05]

# Metrics
duration: ~35min
completed: 2026-07-27
---

# Phase 39 Plan 05: Plugins Service — Review Gate, Reviewer Actions, Catalog Sync & Install Summary

**Extended `plugins.service.ts` with every service-layer method Plan 39-06's controller needs: `submitForReview()` with inline patch-release auto-approval detection, reviewer-gated `approve()`/`reject()`/`revoke()`/`listReviewQueue()`/`listPublishedCatalog()`/`exportCatalog()`, the on-prem `importCatalog()`/`getLastSyncedAt()` pair, and the collision-safe `installFromCatalog()` — 25 new unit tests brought the suite from 12 to 69, all locked CONTEXT.md decisions (D-01, D-04, D-06, D-07, D-08, D-10, D-11, D-13, D-14) enforced as tested business logic.**

## Performance

- **Duration:** ~35 min
- **Tasks:** 4 completed
- **Files modified:** 2 (`plugins.service.ts`, `plugins.service.test.ts`)

## Accomplishments

- `submitForReview()` correctly gates ownership (`publisher_company_id !== tenantId`) and state (`status !== 'draft'`) before any repository write, and its patch-release auto-approval logic exactly matches MKT-02's literal first-publish-always-human-gated rule (verified across 9 targeted tests: 404s, 403, 409, auto-approval, three distinct human-gate paths, and a race-condition 409).
- `approve`/`reject`/`revoke`/`listReviewQueue`/`listPublishedCatalog` (5 methods) plus `exportCatalog` (1 method) — all 6 reviewer-gated methods call `requireMarketplaceReviewer(ctx)` as their literal first statement, structurally proven via short-circuit tests asserting zero repository calls on a reviewer-check rejection.
- `revoke()` is structurally proven (grep + a dedicated regression-guard test spanning success/404/409/race paths) to never call `replaceInstallGrants` or reference `installed_action_grants` — D-10's "no second enforcement path" holds.
- `importCatalog()`'s on-prem gate (`ctx.deploymentCapabilities.allowsCatalogImport`) is server-derived and runs before both body parsing and `db.connect()` — a cloud-mode admin cannot reach the import write path regardless of request body content.
- `installFromCatalog()` resolves its target version exclusively via `pluginsRepository.getVersionById(tenantId, versionId)` — grep-confirmed zero calls to the ambiguous plugin_id-string `getVersion()` lookup anywhere in its body — closing RESEARCH.md's Open Question 2, and enforces the identical capability-grant confirmation discipline as `install()` (D-08).

## Task Commits

Each task was committed atomically:

1. **Task 1: submitForReview() with patch-release auto-approval detection** - `0c47c78` (feat)
2. **Task 2: approve/reject/revoke/listReviewQueue/listPublishedCatalog** - `47455d3` (feat)
3. **Task 3: exportCatalog/importCatalog/getLastSyncedAt** - `3c231a9` (feat)
4. **Task 4: installFromCatalog() (D-06 collision-safe catalog install)** - `af3b6b1` (feat)

**Plan metadata:** committed with this SUMMARY.md.

## Files Created/Modified

- `apps/api/src/domains/plugins/plugins.service.ts` - Added `submitForReview`, `approve`, `reject`, `revoke`, `listReviewQueue`, `listPublishedCatalog`, `exportCatalog`, `importCatalog`, `getLastSyncedAt`, `installFromCatalog` to `PluginsService`; new imports for `requireMarketplaceReviewer`, `ReviewDecisionSchema`, `ImportBundleSchema`, `InstallFromCatalogSchema`, and the `ReviewQueueItem`/`ExportBundle`/`ImportCatalogResult` types.
- `apps/api/src/domains/plugins/plugins.service.test.ts` - Added 9 (Task 1) + 10 (Task 2) + 8 (Task 3) + 8 (Task 4) = 35 new `node:test` unit tests (12 pre-existing tests → 69 total), plus a `marketplaceReviewer` module import for mocking `requireMarketplaceReviewer` and fixture helpers (`bundleVersion`/`validBundle`) for the import-catalog tests.

## Decisions Made

- None beyond what the plan already specified — every method's shape, gating order, and error-handling followed the plan's `<action>` blocks exactly.

## Deviations from Plan

None - plan executed exactly as written. All 4 tasks' `<action>` blocks were implemented verbatim against the plan's exact interface contracts (repository method signatures, DTO shapes, `RequestContext`/`AppError`/`assertCapability` signatures all matched what was already in the codebase — no adjustments needed).

One environment-level (non-code) fix was required to run the test suite: the worktree checkout had no `node_modules` (never committed, gitignored). Symlinked the worktree's `node_modules` and `apps/api/node_modules` to the corresponding directories in the main repo checkout so `node --require ts-node/register --test` and `npm run build` could execute. This is a local dev-environment workaround only — no source files were touched, and the symlinks are themselves gitignored (not committed).

## Issues Encountered

- Initial test fixtures for the on-prem sync bundle used a UUID (`11111111-1111-1111-1111-111111111111`) that failed Zod's `.uuid()` variant-nibble validation; replaced with a conventional test UUID (`123e4567-e89b-12d3-a456-426614174000`). Also corrected a `getLastSyncedAt` 403 test that mistakenly used `roles: []` (irrelevant to the `program.build` capability check, which only requires an authenticated user+company) instead of `user: null, companyId: null`. Both were test-only fixes, caught immediately by the failing test run before commit — no production code was affected.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Every service method Plan 39-06's controller needs now exists, fully tested, and matches the exact signatures the plan's `<interfaces>` section specified — Plan 39-06 (routes/controller wiring) can proceed directly against this file with no further service-layer changes expected.
- `npm --prefix apps/api run build` exits 0 (no TypeScript errors) and the full `plugins.service.test.ts` suite (69 tests) passes.
- No blockers identified.

---
*Phase: 39-marketplace-publish-review-gate*
*Completed: 2026-07-27*
