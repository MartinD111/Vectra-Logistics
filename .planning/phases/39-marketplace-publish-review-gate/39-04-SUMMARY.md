---
phase: 39-marketplace-publish-review-gate
plan: 04
subsystem: testing
tags: [postgres, integration-test, multi-tenancy, marketplace, node-test]

# Dependency graph
requires:
  - phase: 39-marketplace-publish-review-gate (Plan 39-01)
    provides: "032_plugin_marketplace_review.sql migration with status column and plugin_versions_visible() cross-tenant visibility predicate"
provides:
  - "Real-Postgres proof that plugin_versions_visible() correctly splits cross-company published/draft visibility"
  - "Real-Postgres proof that plugin_installs remains tenant_id-scoped, independent of the catalog visibility change (Pitfall-4 regression guard)"
affects: [39-03, 39-05, 39-06, marketplace-repository-plans]

# Tech tracking
tech-stack:
  added: []
  patterns: ["real-Postgres integration test scoped to throwaway company_ids, mirroring folders.integration.test.ts's before/after fixture lifecycle"]

key-files:
  created: [apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts]
  modified: []

key-decisions:
  - "Test queries plugin_versions_visible() and plugin_installs directly via db.query() rather than through the (not-yet-rewritten) repository layer, since this plan only depends on Plan 39-01's migration, not Plan 39-03's repository rewrite — allowing it to run in parallel in the same wave."

patterns-established:
  - "MKT-03-prefixed test names for requirement traceability, matching folders.integration.test.ts's HIER-02-style naming convention."

requirements-completed: [MKT-03]

# Metrics
duration: 12min
completed: 2026-07-27
---

# Phase 39 Plan 04: MKT-03 Real-Postgres Tenant-Isolation Integration Test Summary

**Real-Postgres node:test suite proving `plugin_versions_visible()`'s cross-company published/draft split and `plugin_installs`'s continued tenant_id scoping — the database-level proof for MKT-03.**

## Performance

- **Duration:** ~12 min
- **Started:** 2026-07-27T (session start)
- **Completed:** 2026-07-27
- **Tasks:** 1
- **Files modified:** 1 (created)

## Accomplishments
- Wrote `plugins.marketplace.integration.test.ts`, a 4-test suite that talks to the live dev Postgres database (not a mock) to prove MKT-03's cross-tenant catalog visibility contract.
- Test 1 proves Company B can see Company A's `published` `plugin_versions` row via `plugin_versions_visible()`.
- Test 2 proves Company B cannot see Company A's `draft` `plugin_versions` row via the same function.
- Test 3 is the explicit Pitfall-4 regression guard: proves `plugin_installs` stays strictly `tenant_id`-scoped in both directions (Company B sees 0 rows for Company A's install, Company A sees 1).
- Test 4 proves a company can always see its own rows regardless of `status` (own-company visibility unaffected).
- Verified the suite is idempotent: ran it twice back-to-back against the dev database, both runs passed cleanly (4/4), confirming `after()` fully cleans up every fixture row (2 companies, 2 `plugin_versions` rows, 1 `plugin_installs` row).

## Task Commits

Each task was committed atomically:

1. **Task 1: Write the MKT-03 tenant-isolation integration test** - `065afc6` (test)

**Plan metadata:** committed alongside this SUMMARY.md (worktree mode — orchestrator handles STATE.md/ROADMAP.md centrally after merge)

## Files Created/Modified
- `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` - 4-test real-Postgres suite proving MKT-03's cross-company catalog visibility split and the `plugin_installs` tenant-scoping regression guard, mirroring `folders.integration.test.ts`'s fixture lifecycle shape.

## Decisions Made
- Followed the plan's interface spec exactly: fixture shape (`companyAId`/`companyBId`/`testCompanyIds`), column list for the minimal `plugin_versions` insert, and cleanup order (`plugin_installs` → `plugin_versions` → `companies`) all match the plan's `<action>` block verbatim.
- No repository-layer dependency introduced — the test queries `plugin_versions_visible()` and `plugin_installs` directly via `db.query()`, keeping this plan decoupled from Plan 39-03's repository rewrite as intended by the plan's wave placement.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

The worktree checkout has no local `node_modules` (worktrees don't duplicate installed dependencies). Ran the test with `NODE_PATH` pointing at the main checkout's `apps/api/node_modules` and root `node_modules` so `ts-node/register` and `pg` resolve correctly, while executing from within the worktree so the new test file (and all worktree-local source) is what actually runs. This is a local verification-environment workaround only — no source or config files were changed, and CI/normal `npm test` invocations (run from a checkout with its own `node_modules`) are unaffected.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- MKT-03's database-level contract is now proven independently of the repository layer, giving Plan 39-03 (repository rewrite) and later marketplace UI plans a verified schema-level guarantee to build on.
- No blockers for subsequent Phase 39 plans.

---
*Phase: 39-marketplace-publish-review-gate*
*Completed: 2026-07-27*

## Self-Check: PASSED

- FOUND: apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts
- FOUND: .planning/phases/39-marketplace-publish-review-gate/39-04-SUMMARY.md
- FOUND commit: 065afc6
