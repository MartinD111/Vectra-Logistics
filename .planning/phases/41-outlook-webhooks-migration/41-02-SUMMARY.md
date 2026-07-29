---
phase: 41-outlook-webhooks-migration
plan: 02
subsystem: api
tags: [connectors, oauth2, health-check, tdd, node-test]

# Dependency graph
requires:
  - phase: 40-connector-registry-foundation
    provides: generic connector registry domain (connectors.types.ts/repository.ts/service.ts), Test Connector demo-only simulated refresh, scheduled health-check sweep
provides:
  - "ConnectionRow.last_sync_at nullable field mirroring Plan 41-01's migration column"
  - "connectorsRepository.getConnectionById(id) — the one deliberate no-tenant-filter connection lookup, for the unauthenticated webhook route (Plan 41-06)"
  - "connectorsRepository.claimDueConnectionsForHealthCheck scoped to demo_only = true connectors only"
  - "connectorsService.ensureFreshToken demo_only guard — non-demo connections are returned unchanged before the freshness check, never handed to the Test-Connector-only simulateCredentials refresh"
  - "connectorsService.testConnection demo_only guard — non-demo connections skip the fake 'succeeded' health_check log write and the error/needs_reauth status clear"
affects: [41-outlook-webhooks-migration, 41-05-outlook-connector-migration, 41-06-webhook-route-migration]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "demo_only guard checked via connectorsRepository.getDefinition(connection.connector_id) at two independent call sites (ensureFreshToken internally, testConnection's own log/status logic) — defense in depth rather than a single shared check, because the two call sites run at different points in the request flow"
    - "node:test + node:assert/strict + mock.method on the singleton repository instance (connectorsRepository), following the outlook.service.test.ts idiom; real encryptSecret/decryptSecret used (not mocked) via a test-only ENCRYPTION_KEY/DEPLOYMENT_MODE env bootstrap"

key-files:
  created:
    - apps/api/src/domains/connectors/connectors.service.test.ts
  modified:
    - apps/api/src/domains/connectors/connectors.types.ts
    - apps/api/src/domains/connectors/connectors.repository.ts
    - apps/api/src/domains/connectors/connectors.service.ts

key-decisions:
  - "Used real encryptSecret/decryptSecret in tests (with a test-local ENCRYPTION_KEY env var) instead of mocking the crypto module, avoiding uncertainty around mocking named function imports under ts-node's CJS transpilation"
  - "Added FOR UPDATE OF c to claimDueConnectionsForHealthCheck's CTE (not explicitly specified in the plan) so the new connector_definitions JOIN does not also row-lock the shared, cross-tenant connector_definitions catalog rows during the claim — locking only the connections row being claimed, consistent with the query's original single-table locking intent"

patterns-established:
  - "Connector-domain tests set process.env.ENCRYPTION_KEY and process.env.DEPLOYMENT_MODE at module top-level before constructing a RequestContext, since both are validated once and cached per-process"

requirements-completed: [CMIG-01, CMIG-02]

# Metrics
duration: ~35min
completed: 2026-07-29
---

# Phase 41 Plan 02: Connector Domain Hardening for Real (Non-Demo) Connectors Summary

**Defense-in-depth `demo_only` guards in `connectors.repository.ts`/`connectors.service.ts` prevent Phase 40's Test-Connector-only simulated OAuth refresh and fake-success health-check logging from ever touching a real (Outlook) connector row, proven by 4 new `node:test` cases.**

## Performance

- **Duration:** ~35 min
- **Started:** 2026-07-29 (worktree resumed after a session reset; Task 1 was already committed at start of this segment)
- **Completed:** 2026-07-29
- **Tasks:** 2 (Task 1: types + repository; Task 2: TDD service guards + tests)
- **Files modified:** 4 (3 modified, 1 created)

## Accomplishments
- `ConnectionRow` gained `last_sync_at: Date | null`, matching the column Plan 41-01's migration adds — Outlook's repository (Plan 41-05) can rely on this type immediately.
- `connectorsRepository.getConnectionById(id)` — the single, documented exception to the class's universal tenant-scoping rule — is ready for the unauthenticated webhook route (Plan 41-06).
- `claimDueConnectionsForHealthCheck` now joins `connector_definitions` and filters `demo_only = true`, so the 60s scheduled sweep can never claim a real connector's row and hand it to the simulated-refresh path.
- `ensureFreshToken` and `testConnection` each independently guard on `demo_only` (defense in depth for the on-demand path, which bypasses the claim-query filter entirely) — proven by a RED→GREEN TDD cycle in `connectors.service.test.ts`.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add last_sync_at type field, getConnectionById, and demo_only-scoped health-check claim** - `7d08236` (feat)
2. **Task 2 (RED): Add failing tests for the demo_only guards** - `526555e` (test)
2. **Task 2 (GREEN): Implement the demo_only guards** - `9cde588` (feat)

**Plan metadata:** (this commit, docs — SUMMARY.md)

_Note: Task 2 is `tdd="true"` — RED (test) and GREEN (feat) commits are separate per the TDD execution protocol. No REFACTOR commit was needed; the GREEN implementation required no cleanup pass._

## Files Created/Modified
- `apps/api/src/domains/connectors/connectors.types.ts` - `ConnectionRow.last_sync_at: Date | null` added
- `apps/api/src/domains/connectors/connectors.repository.ts` - `getConnectionById` (no tenant filter) added after `findConnectionByConnector`; `claimDueConnectionsForHealthCheck`'s CTE now `JOIN`s `connector_definitions` and filters `demo_only = true`, with `FOR UPDATE OF c` to keep the row lock scoped to `connections` only
- `apps/api/src/domains/connectors/connectors.service.ts` - `ensureFreshToken` returns a non-demo connection unchanged before its freshness check; `testConnection` returns `ensureFreshToken`'s result unchanged for non-demo connectors, skipping the `insertLog`/`setStatus` fake-success path
- `apps/api/src/domains/connectors/connectors.service.test.ts` (new) - 4 `node:test` cases proving both guards fire for `demo_only: false` connectors while leaving `demo_only: true` (Test Connector) behavior byte-for-byte unchanged

## Decisions Made
- Real `encryptSecret`/`decryptSecret` used in tests via a test-local `ENCRYPTION_KEY` env var (set at module top-level, before `buildServiceRequestContext`/any encrypt call) rather than mocking `secretBox` — simpler and avoids relying on named-import mock-ability assumptions.
- `process.env.DEPLOYMENT_MODE` also set at module top-level (defaulted to `'cloud'` if unset) because `buildServiceRequestContext` transitively calls the once-per-process-cached `getDeploymentMode()` validator, which the plan's `read_first` list did not flag but which is required for any test to construct a `RequestContext` at all.
- Added `FOR UPDATE OF c` to the new `JOIN`ed claim query (Rule 1/2 — correctness): without it, Postgres's `FOR UPDATE` on a multi-table `SELECT` inside the CTE would also attempt to row-lock the matched `connector_definitions` row, which is unnecessary contention against a small, shared, cross-tenant catalog table the query never intends to mutate.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Scoped the new claim-query row lock to `connections` only via `FOR UPDATE OF c`**
- **Found during:** Task 1 (`claimDueConnectionsForHealthCheck` JOIN addition)
- **Issue:** Adding `JOIN connector_definitions cd` to a `SELECT ... FOR UPDATE` CTE without `FOR UPDATE OF <alias>` locks matched rows in *every* joined table, not just the one being claimed. Since `connector_definitions` is a small, shared, cross-tenant catalog table, an unscoped lock here would introduce unnecessary contention against a table this query never mutates.
- **Fix:** Added `FOR UPDATE OF c` so only the `connections` row being claimed is locked, matching the query's original single-table locking intent.
- **Files modified:** `apps/api/src/domains/connectors/connectors.repository.ts`
- **Verification:** SQL text reviewed; no automated Postgres integration test available in this environment (no Docker/Postgres), consistent with Phase 40's existing test-coverage boundary for this file.
- **Committed in:** `7d08236` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 missing-critical correctness fix)
**Impact on plan:** Locking-scope fix only; no behavior change to the plan's specified guard logic. No scope creep.

## Issues Encountered
- This worktree had no `node_modules` installed (fresh git worktree checkout, npm workspace root install lives only in the main repo checkout). Symlinked `node_modules` (repo root and `apps/api/node_modules`) from the main repo checkout into this worktree to run `node --require ts-node/register --test`. These are filesystem symlinks only, not committed (node_modules is gitignored) — confirmed via `git status --short` before and after.
- Running the TDD tests requires `ENCRYPTION_KEY` and `DEPLOYMENT_MODE` env vars (transitively required by `buildServiceRequestContext`/`encryptSecret`), which the plan's `read_first` list did not call out. Set both at the top of `connectors.service.test.ts` for this test file's process.
- Initial RED run of Test 1 hit a real Postgres connection attempt (SASL error) because `completeHealthCheck`/`releaseLock` weren't yet mocked and the guard didn't exist yet to short-circuit before reaching them — added those mocks to the test so the RED failure is a clean assertion mismatch rather than an infra error. This did not change the test's behavioral assertions, only made the RED signal cleaner.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Plan 41-05 (Outlook connector migration) can now rely on `ConnectionRow.last_sync_at` and the `demo_only` guard protecting Outlook's real OAuth tokens from the scheduled sweep and on-demand test path.
- Plan 41-06 (webhook route migration) can now use `connectorsRepository.getConnectionById` for its unauthenticated, URL-keyed connection lookup.
- No blockers identified for downstream plans in this phase.

## Self-Check: PASSED

- FOUND: apps/api/src/domains/connectors/connectors.types.ts
- FOUND: apps/api/src/domains/connectors/connectors.repository.ts
- FOUND: apps/api/src/domains/connectors/connectors.service.ts
- FOUND: apps/api/src/domains/connectors/connectors.service.test.ts
- FOUND: .planning/phases/41-outlook-webhooks-migration/41-02-SUMMARY.md
- FOUND commit: 7d08236 (Task 1)
- FOUND commit: 526555e (Task 2 RED)
- FOUND commit: 9cde588 (Task 2 GREEN)

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-29*
