---
phase: 39-marketplace-publish-review-gate
plan: 03
subsystem: api
tags: [postgres, plugins-domain, marketplace, review-gate, repository-layer]

# Dependency graph
requires:
  - phase: 39-marketplace-publish-review-gate
    plan: 01
    provides: "plugin_versions_visible() SQL function, PluginReviewStatus lifecycle columns, marketplace_sync_log table, ReviewQueueItem/MarketplaceSyncLogRow/ImportCatalogResult/ExportBundle(Version) types, ImportBundleDto"
provides:
  - "Centralized-visibility reads: listVisiblePlugins/getVersion/getVersionById/latestVersionFor/listVersions, all selecting FROM plugin_versions_visible($1)"
  - "getVersionById() — collision-safe D-06 install-from-catalog resolution path"
  - "Review-state write methods: markSubmitted/markPublished/markRejected/markRevoked, each guarded by an expected-prior-state WHERE clause"
  - "Reviewer-facing reads: findVersionById/latestPublishedVersion/listReviewQueue/listPublishedCatalog (deliberately unscoped by tenant)"
  - "On-prem sync methods: exportCatalog/importCatalog/recordSyncLog/getLastSyncedAt"
affects: [39-05, 39-06, 39-07, 39-08, 39-09]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Every review-state UPDATE is a single-row statement guarded by WHERE id = $1 AND status = '<expected prior state>', returning null (not throwing) on a state-mismatch race"
    - "DISTINCT ON (publisher_company_id, plugin_id) instead of bare plugin_id — prevents cross-company plugin_id collisions from silently collapsing rows"
    - "Reviewer visibility boundary (findVersionById/listReviewQueue/listPublishedCatalog) documented in code as structurally distinct from plugin_versions_visible()'s company visibility boundary"

key-files:
  created: []
  modified:
    - apps/api/src/domains/plugins/plugins.repository.ts
    - apps/api/src/domains/plugins/plugins.repository.test.ts

key-decisions:
  - "listInstalls()'s pinned_version_status/revoked_reason mapping had already landed as a Rule-3 build-fix deviation in Plan 39-01 (repository.ts was a listed consumer of the extended PluginVersionRow/PluginInstallDetail types) — Task 2 added explicit test coverage for that existing mapping rather than re-implementing it"
  - "markPublished() is the single write path for BOTH manual reviewer approval and patch-release auto-approval — the service layer (Plan 39-05) supplies different argument values (reviewedBy: null for auto-approval) rather than the repository having two separate methods"

requirements-completed: [MKT-01, MKT-03, MKT-04, MKT-05]

# Metrics
duration: ~55min
completed: 2026-07-27
---

# Phase 39 Plan 03: Plugins Repository Review-Gate Rewrite Summary

**Rewrote `plugins.repository.ts`'s four cross-tenant read methods to route through `plugin_versions_visible()`, fixed the `DISTINCT ON` collision key, added `getVersionById()` for collision-safe catalog resolution, and added every review-state write/read and on-prem sync method the service layer (Plan 39-05) needs.**

## Performance

- **Duration:** ~55 min
- **Tasks:** 3/3 completed
- **Files modified:** 2

## Accomplishments

- `listVisiblePlugins`/`latestVersionFor`/`getVersion`/`listVersions` all select FROM `plugin_versions_visible($1)` — zero hand-duplicated `publisher_company_id IS NULL` predicates remain in the file
- `listVisiblePlugins` uses `DISTINCT ON (publisher_company_id, plugin_id)` — two companies' same-named `plugin_id` no longer silently collapse into one visible row
- `getVersionById(tenantId, versionId)` added as the collision-safe D-06 install-from-catalog resolution path — resolves by the version row's own UUID, never a client-influenceable `(plugin_id, version)` string pair
- `markSubmitted`/`markPublished`/`markRejected`/`markRevoked` added — each state transition is a single-row UPDATE guarded by `WHERE id = $1 AND status = '<expected prior state>'`, returning `null` (never throwing) on a state-mismatch race; `markPublished` sets `origin = 'marketplace'` only at publish time (D-07) and is shared by both manual approve and patch-release auto-approval; `markRevoked`'s SQL never references `installed_action_grants` (D-10)
- `findVersionById`/`latestPublishedVersion`/`listReviewQueue`/`listPublishedCatalog` added — the reviewer visibility boundary, deliberately unscoped by tenant (reviewers are cross-tenant by design, D-02/D-03/MKT-04), documented in code as structurally distinct from `plugin_versions_visible()`'s company visibility boundary
- `listInstalls()`'s existing `pinned_version_status`/`revoked_reason` surfacing (landed as a Plan 39-01 build-fix deviation) now has explicit test coverage proving both the revoked and non-revoked branches
- `exportCatalog`/`importCatalog`/`recordSyncLog`/`getLastSyncedAt` added — `importCatalog` upserts a placeholder `companies` row per version then inserts `plugin_versions` with `ON CONFLICT ... DO NOTHING` only (never an UPDATE, D-14), always forcing `created_by`/`reviewed_by` to `NULL` since the real FK columns cannot reference the exporting deployment's user UUIDs
- `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.repository.test.ts` — 34/34 tests pass (18 pre-existing/rewritten + 16 new)
- `npm --prefix apps/api run build` exits 0
- `plugins.service.test.ts` (unaffected consumer suite) — 34/34 tests still pass

## Task Commits

Each task was committed atomically:

1. **Task 1: Centralize cross-tenant reads through plugin_versions_visible() + getVersionById()** - `59d5ebc` (feat)
2. **Task 2: Review-state write/read methods + listInstalls() status surfacing** - `bb4c5ca` (feat)
3. **Task 3: exportCatalog/importCatalog/recordSyncLog/getLastSyncedAt** - `a16e226` (feat)

_Note: This is a worktree parallel-executor run — the plan-metadata commit (SUMMARY.md) is committed separately per the orchestrator's worktree protocol; STATE.md/ROADMAP.md are updated centrally by the orchestrator after merge, not by this agent._

## Files Created/Modified

- `apps/api/src/domains/plugins/plugins.repository.ts` — 4 cross-tenant reads rewritten to select FROM `plugin_versions_visible($1)`; `getVersionById` added; `markSubmitted`/`markPublished`/`markRejected`/`markRevoked`/`findVersionById`/`latestPublishedVersion`/`listReviewQueue`/`listPublishedCatalog`/`exportCatalog`/`importCatalog`/`recordSyncLog`/`getLastSyncedAt` all added
- `apps/api/src/domains/plugins/plugins.repository.test.ts` — 2 pre-existing tests updated to assert the new `plugin_versions_visible()` predicate instead of the removed hand-duplicated WHERE clause; 16 new tests covering all 3 tasks' behaviors

## Decisions Made

- Followed the plan's explicit placement instructions: `getVersionById()` directly after `getVersion()`; the shared reviewer-vs-company visibility-boundary doc comment directly above `listReviewQueue()`, covering both it and `listPublishedCatalog()`.
- Did not add a separate `markAutoApproved` method — `markPublished()` is the single write path for both the manual reviewer approve and patch-release auto-approval flows, matching the plan's explicit instruction that the service layer decides the argument values.

## Deviations from Plan

None — plan executed exactly as written. `listInstalls()`'s `pinned_version_status`/`revoked_reason` mapping (Task 2's `<action>` describes modifying `listInstalls()`'s SELECT and `.map()`) was already present in the repository file, having landed as a documented Rule-3 build-fix deviation during Plan 39-01's execution (see 39-01-SUMMARY.md's Deviations section — `plugins.repository.ts::listInstalls()` was a listed consumer of the extended `PluginVersionRow`/`PluginInstallDetail` types that had to be updated to keep the build/test suite green). Task 2's Test 9 (verifying both the revoked and non-revoked branches) had no prior explicit coverage, so it was added as new test code against the existing implementation — no production code change was needed for that specific sub-requirement.

## Threat Flags

None — this plan's changes stay entirely within the threat model already declared in the plan's `<threat_model>` section (T-39-03a through T-39-03f). No new network endpoints, auth paths, or trust boundaries were introduced beyond what the plan explicitly scoped (the reviewer-vs-company visibility boundary distinction, and the export/import bundle trust boundary).

## Issues Encountered

- Fresh worktree checkout had no `node_modules`. Ran `npm ci --workspace @vectra/api --workspace @vectra/types --include-workspace-root` (314 packages) to enable `tsc`/`ts-node`/`node --test`, matching the pattern documented in 39-01-SUMMARY.md.
- Two source-string regex assertions (Task 2 Test 10, verifying the reviewer-vs-company visibility boundary doc comment) initially failed due to comment line-wrapping and an escaped-backtick mismatch; adjusted the regexes to tolerate `\r\n`-wrapped comment lines rather than expecting single-line contiguous text.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Plan 39-05 (service layer) can now call every repository method it needs: `getVersionById` for install-from-catalog, `markSubmitted`/`markPublished`/`markRejected`/`markRevoked` for the review-state machine, `findVersionById`/`latestPublishedVersion`/`listReviewQueue`/`listPublishedCatalog` for reviewer flows, and `exportCatalog`/`importCatalog`/`recordSyncLog`/`getLastSyncedAt` for on-prem catalog sync.
- Plan 39-04 (real-DB tenant-isolation proof) can now exercise `plugin_versions_visible()` through the rewritten repository methods against a live Postgres instance.
- No blockers.

---
*Phase: 39-marketplace-publish-review-gate*
*Completed: 2026-07-27*

## Self-Check: PASSED

All modified artifact paths (`apps/api/src/domains/plugins/plugins.repository.ts`, `apps/api/src/domains/plugins/plugins.repository.test.ts`) verified present on disk; all 3 task commit hashes (`59d5ebc`, `bb4c5ca`, `a16e226`) verified present in `git log`.
