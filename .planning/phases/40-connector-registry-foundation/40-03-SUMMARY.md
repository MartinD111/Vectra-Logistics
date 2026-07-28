---
phase: 40-connector-registry-foundation
plan: 03
subsystem: backend
tags: [typescript, oauth2-simulation, locking, action-handlers, connector-registry]

# Dependency graph
requires:
  - phase: 40-01
    provides: "connector_definitions/connections/connection_logs schema and connectors.types.ts TypeScript contracts"
  - phase: 40-02
    provides: "connectorsRepository claim-with-lock (batch + single-row), connection CRUD, connection_logs persistence"
provides:
  - "connectorsService: catalog listing, demo connect/disconnect/toggle, lock-guarded token refresh, on-demand test + scheduled health-check sweep sharing one refresh path, invokeConnectorAction"
  - "real action.connector.invoke handler in ACTION_HANDLERS, replacing the 501 stub, closing CONN-06"
affects: [40-04, 40-05, 40-06, 41-outlook-migration, 42-gmail-connector]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "ensureFreshToken(tenantId, connection, workerId, alreadyLocked=false) as the single shared refresh path for both an on-demand caller that must acquire its own single-row claim, and a scheduled-sweep caller that already holds the row via a prior batch claim"
    - "connection-scoped granted_action_kinds check inside invokeConnectorAction, layered beneath actions.service.ts's tenant-wide installed_action_grants check, mirroring the plugin_installs per-install grant narrowing model"

key-files:
  created:
    - apps/api/src/domains/connectors/connectors.service.ts
  modified:
    - apps/api/src/domains/actions/actions.handlers.ts

key-decisions:
  - "ensureFreshToken() takes an alreadyLocked flag (default false) instead of always calling claimConnectionForRefresh — the scheduled sweep already holds the row's lock via claimDueConnectionsForHealthCheck's own batch claim, so a redundant single-row re-claim using the same workerId would always fail its own freshness check (locked_at just set, not stale) and silently skip a genuinely-due refresh. The on-demand testConnection path still goes through the real claim (alreadyLocked left false), preserving the guard against two concurrent on-demand testers racing the same connection."
  - "testConnection() captures the connection's status before calling ensureFreshToken, and only clears a prior error/needs_reauth status back to connected if the refresh step did not itself just fail (refreshed.status !== 'needs_reauth') — prevents a masked-over failed refresh from being reported as a healthy probe."
  - "connect() throws AppError(404) both when the connectorId isn't in connector_definitions at all AND when the definition exists but demo_only is false — no real (non-demo) connector's connect flow is implemented this phase, so silently no-op-ing would be worse than a clear 404."

requirements-completed: [CONN-01, CONN-02, CONN-03, CONN-05, CONN-06]

# Metrics
duration: 8min
completed: 2026-07-28
---

# Phase 40 Plan 03: Connector Service & action.connector.invoke Handler Summary

**ConnectorsService implementing the Test Connector's fully-simulated OAuth2 demo lifecycle (connect/disconnect/toggle), a single lock-guarded ensureFreshToken refresh path shared by on-demand test and scheduled health-check sweep, and the CONN-06 action.connector.invoke handler wired into the existing ACTION_HANDLERS registry with a connection-scoped grant check**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-07-28T13:39:50Z
- **Completed:** 2026-07-28T13:47:18Z
- **Tasks:** 2
- **Files modified:** 2 (1 created, 1 modified)

## Accomplishments
- `connectorsService` singleton: `listCatalog`, `getConnectionDetail`, `connect` (D-03 in-process OAuth2 simulation, 404 for any connector not in the catalog or not `demo_only`), `disconnect`, `setEnabled` (D-09 — never touches `credentials_json`, never inserts a `connection_logs` row)
- Private `ensureFreshToken` — the CONN-05 row-level-lock-guarded refresh path distinguishing "still fresh" / "refreshed successfully" / "refresh failed → needs_reauth" (D-10), shared by both `testConnection` and the scheduled sweep via a new `alreadyLocked` flag
- `testConnection` (CONN-03 on-demand) and `runHealthCheckSweep`/`healthCheckOne` (CONN-03 scheduled, jittered `next_health_check_at`, `Promise.allSettled`-isolated per connection per T-40-11) both funnel through `ensureFreshToken`
- `getLogs` and `invokeConnectorAction` (CONN-06) — the latter enforces a connection-scoped `granted_action_kinds` check independent of `actions.service.ts`'s tenant-wide grant (T-40-08)
- `actions.handlers.ts`'s `'action.connector.invoke'` stub replaced with a real handler delegating only to `connectorsService.invokeConnectorAction`

## Task Commits

Each task was committed atomically:

1. **Task 1: connectors.service.ts — catalog, connect/disconnect/toggle, lock-guarded refresh** - `497f1fe` (feat)
2. **Task 2: testConnection, health-check sweep, invokeConnectorAction, actions.handlers.ts wiring** - `10d742f` (feat)

_No TDD tasks in this plan — service/business-logic layer only, no `<behavior>` blocks._

## Files Created/Modified
- `apps/api/src/domains/connectors/connectors.service.ts` - `ConnectorsService` class (singleton `connectorsService`): catalog reads, demo connect/disconnect/toggle, lock-guarded `ensureFreshToken`, on-demand `testConnection`, scheduled `runHealthCheckSweep`/`healthCheckOne`, `getLogs`, `invokeConnectorAction`
- `apps/api/src/domains/actions/actions.handlers.ts` - imports `connectorsService`, replaces the `action.connector.invoke` 501 stub with a real handler

## Decisions Made
- `ensureFreshToken` gained an `alreadyLocked` parameter (not in the plan's literal method signature, but required for the scheduled sweep to actually function — see Deviations below).
- `testConnection` compares `refreshed.status !== 'needs_reauth'` (not just checking `statusBeforeProbe`) before clearing a stale error state back to `connected`, so a refresh that fails during the on-demand test itself is never masked as a successful health probe.
- Everything else followed the plan's literal method shapes, error codes, and log/event-recording calls as written.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `ensureFreshToken` needed an `alreadyLocked` bypass so the scheduled health-check sweep can actually refresh tokens**
- **Found during:** Task 2, while implementing `healthCheckOne` per the plan's literal instruction to call `this.ensureFreshToken(connection.tenant_id, connection, workerId)`.
- **Issue:** `runHealthCheckSweep` claims a batch of connections via `claimDueConnectionsForHealthCheck(workerId, limit)`, which sets `locked_at = NOW()`/`locked_by = workerId` on each claimed row in one atomic batch UPDATE. If `healthCheckOne` then called the plan's literal `ensureFreshToken(tenantId, connection, workerId)` unchanged, that method's internal `claimConnectionForRefresh(tenantId, connection.id, workerId)` call would re-check the SAME row's lock freshness (`locked_at IS NULL OR locked_at < NOW() - INTERVAL '5 minutes'`) — but `locked_at` was set moments earlier in the very same sweep, so it is never stale. The single-row re-claim would therefore always return `null` ("another refresh already in flight"), causing `ensureFreshToken` to return the connection unchanged even when its token genuinely needed refreshing. Net effect: the scheduled health-check sweep would silently never refresh an expired token, defeating CONN-05's scheduled-refresh requirement, while reporting the (stale, unrefreshed) connection as healthy.
- **Fix:** Added a fourth `alreadyLocked` parameter to `ensureFreshToken` (default `false`, preserving the plan's original call shape for `testConnection`). When `true` (passed only by `healthCheckOne`, which already holds the row's lock via the sweep's own batch claim), the method skips the redundant single-row `claimConnectionForRefresh` call and proceeds directly to the refresh-and-persist logic. `testConnection`'s on-demand call path is unchanged (`alreadyLocked` left `false`), so two concurrent on-demand testers racing the same connection are still correctly guarded against a double refresh by the original single-row claim.
- **Files modified:** `apps/api/src/domains/connectors/connectors.service.ts`
- **Commit:** `10d742f`

## Issues Encountered

**Environment limitation (not a code defect):** This worktree has no `node_modules` installed anywhere (checked worktree root and `apps/api`), so `tsc` could not be run to type-check this plan's changes directly. Verified type correctness by manual review against:
- `connectors.types.ts`'s exact field names/types (`ConnectionRow`, `ConnectionCredentials`, `ConnectionStatus`, `ConnectionLogRow`, `ConnectorCatalogEntry`, `ConnectionDetail`) from Plan 40-01.
- `connectors.repository.ts`'s exact method signatures (`getConnection`, `findConnectionByConnector`, `upsertConnection`, `setEnabled`, `setStatus`, `updateCredentials`, `disconnectConnection`, `claimDueConnectionsForHealthCheck`, `claimConnectionForRefresh`, `completeHealthCheck`, `releaseLock`, `insertLog`, `listLogs`, `latestLog`) from Plan 40-02.
- `RequestContext`/`requireCompanyId`/`requireUserId` signatures from `core/auth/request-context.ts`.
- `AppError`, `recordEvent`, `encryptSecret`/`decryptSecret` signatures from their respective source files.
- `actions.types.ts`'s `ActionHandlerFn` signature (`(ctx, input) => Promise<Record<string, unknown>>`) and `ACTION_KINDS` already reserving `'action.connector.invoke'`.

Also grep-verified every literal acceptance criterion (stub removal, real handler wiring, `Math.random` jitter presence, `Promise.allSettled` usage, `granted_action_kinds.includes` check, no `fetch(`/`axios.` call in the connect path, `setEnabled`'s body containing no `insertLog`/`credentials_json` reference).

Live invocation trace (`actionsService.invoke(ctx, { action_kind: 'action.connector.invoke', ... })` against a real running API + Postgres) was not performed in this sandboxed worktree (no running server/DB) — this should be included in the phase's live-verification checklist alongside Plans 40-01/40-02's deferred `psql` verification.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

`connectorsService` gives Plan 40-04 (controller/routes) a complete business-logic layer to delegate to — no raw repository calls or business rules should be needed in the controller. `runHealthCheckSweep`/`healthCheckOne` are ready for Plan 40-05's `connectorHealthCheck.worker.ts` to call on a BullMQ repeatable schedule. `action.connector.invoke` is a real, connection-grant-checked handler, closing CONN-06 — no blockers for downstream plans.

---
*Phase: 40-connector-registry-foundation*
*Completed: 2026-07-28*

## Self-Check: PASSED

All created/modified files verified present on disk (`apps/api/src/domains/connectors/connectors.service.ts`, `apps/api/src/domains/actions/actions.handlers.ts`, this SUMMARY.md). All 3 commit hashes (`497f1fe`, `10d742f`, `1f18d8f`) confirmed present in `git log --oneline --all`.
