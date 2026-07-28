---
phase: 40-connector-registry-foundation
plan: 05
subsystem: infra
tags: [bullmq, worker, connector-registry, background-jobs, typescript]

# Dependency graph
requires:
  - phase: 40-03
    provides: "connectorsService.runHealthCheckSweep(workerId, limit) — CONN-03 scheduled health-check sweep with jittered next_health_check_at"
provides:
  - "startConnectorHealthCheckWorker/scheduleConnectorHealthCheckDispatch BullMQ start/schedule pair calling connectorsService.runHealthCheckSweep on a 60-second poll"
  - "Worker actually registered and started in server.ts's bootstrap(), unlike telematics.worker.ts's dead start/schedule pair"
affects: [40-06, 41-outlook-migration, 42-gmail-connector]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "start*Worker()/schedule*() BullMQ pair mirrored exactly from eventOutbox.worker.ts: Worker<Payload>(QUEUE_NAME, handler, { connection: queueConnection, concurrency: 1 }), worker.on('completed'|'failed'|'error') logging, queue.add('dispatch', data, { repeat: { every }, jobId, removeOnComplete/removeOnFail })"

key-files:
  created:
    - apps/api/src/workers/connectorHealthCheck.worker.ts
  modified:
    - apps/api/src/server.ts

key-decisions:
  - "Followed the plan's literal structure exactly — no deviations. The worker's job handler calls connectorsService.runHealthCheckSweep, never connectorsRepository directly, keeping business logic out of the worker layer."

requirements-completed: [CONN-03, CONN-05]

# Metrics
duration: 8min
completed: 2026-07-28
---

# Phase 40 Plan 05: Connector Health-Check Worker Registration Summary

**BullMQ start/schedule pair (`connectorHealthCheck.worker.ts`) wiring `connectorsService.runHealthCheckSweep` into a 60-second repeatable poll job, actually registered in `server.ts`'s `bootstrap()` — closing the CONN-03 gap that `telematics.worker.ts` left as dead code**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-07-28T13:47:30Z
- **Completed:** 2026-07-28T13:55:33Z
- **Tasks:** 2
- **Files modified:** 2 (1 created, 1 modified)

## Accomplishments
- `connectorHealthCheck.worker.ts` created, structurally identical to `eventOutbox.worker.ts`'s `start*Worker()`/`schedule*()` pair: `startConnectorHealthCheckWorker()` builds a BullMQ `Worker` with `concurrency: 1` whose handler calls `connectorsService.runHealthCheckSweep(workerId, limit)`; `scheduleConnectorHealthCheckDispatch()` registers a repeatable `dispatch` job on queue `connector-health-check` with a stable `jobId` (`connector-health-check-repeatable`) and `repeat: { every: 60 * 1000 }`
- Inline comment on `scheduleConnectorHealthCheckDispatch` clarifies the 60s interval is only the *poll* frequency — actual per-connection timing comes from `next_health_check_at` jitter set by `connectorsService` (Plan 40-03), so most poll ticks claim zero-to-few rows
- `server.ts`'s `bootstrap()` now imports and calls both `startConnectorHealthCheckWorker()` and `await scheduleConnectorHealthCheckDispatch()`, placed immediately after the existing event-outbox pair and before `server.listen(...)` — the worker is live at every server boot, not defined-but-never-called like `telematics.worker.ts`'s `startTelematicsWorker`/`scheduleTelematicsSync`

## Task Commits

Each task was committed atomically:

1. **Task 1: connectorHealthCheck.worker.ts** - `947b6c8` (feat)
2. **Task 2: Register the worker in server.ts bootstrap()** - `136d9c9` (feat)

_No TDD tasks in this plan — worker/infra wiring only, no `<behavior>` blocks._

## Files Created/Modified
- `apps/api/src/workers/connectorHealthCheck.worker.ts` - `startConnectorHealthCheckWorker` (BullMQ Worker, concurrency 1, delegates to `connectorsService.runHealthCheckSweep`) + `scheduleConnectorHealthCheckDispatch` (60s repeatable poll job, stable `jobId`)
- `apps/api/src/server.ts` - Added import of the new worker pair; `bootstrap()` now calls `startConnectorHealthCheckWorker()` and `await scheduleConnectorHealthCheckDispatch()` after the event-outbox pair, before `server.listen`

## Decisions Made
None beyond the plan's literal instructions — the plan's `<action>` blocks specified the exact code shape (mirroring `eventOutbox.worker.ts`), and it was followed as written.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

**Environment limitation (not a code defect):** This worktree has no `node_modules` installed anywhere (checked worktree root and `apps/api`), consistent with Plan 40-03's noted limitation, so `tsc` could not be run to type-check this plan's changes directly. Verified type correctness by manual review against:
- `eventOutbox.worker.ts`'s exact `Worker<Payload>`/`getQueue`/`queueConnection` usage, mirrored 1:1 for the connector variant.
- `connectorsService.runHealthCheckSweep(workerId: string, limit = 25): Promise<{ claimed: number; succeeded: number; failed: number }>`'s exact signature from `connectors.service.ts` (Plan 40-03) — confirmed the worker's destructured `result.claimed`/`result.succeeded`/`result.failed` fields match.
- `core/queue/index.ts`'s `queueConnection`/`getQueue(name: string): Queue` export shapes.

Also grep-verified every literal acceptance criterion: the import line, both `bootstrap()` call sites (`startConnectorHealthCheckWorker();` and `await scheduleConnectorHealthCheckDispatch();`), and that the health-check worker file calls `connectorsService.runHealthCheckSweep` (not the repository directly).

Live server boot to confirm the `[ConnectorHealthCheck] Worker started` / `[ConnectorHealthCheck] Repeatable dispatch job scheduled` log lines was not performed in this sandboxed worktree (no running Redis/Postgres/`npm install`) — this should be included in the phase's live-verification checklist alongside Plans 40-01/40-02/40-03's deferred runtime verification.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

`connectorHealthCheck.worker.ts` is registered and live at boot — `runHealthCheckSweep` (Plan 40-03) is no longer a correct-but-never-invoked function. CONN-03's scheduled background health check requirement is now fully closed end-to-end (repository lock claim → service sweep → BullMQ scheduling → server bootstrap registration). No blockers for downstream connector plans (40-06, Outlook/Gmail connector migrations).

---
*Phase: 40-connector-registry-foundation*
*Completed: 2026-07-28*

## Self-Check: PASSED

Both created/modified files verified present on disk (`apps/api/src/workers/connectorHealthCheck.worker.ts`, `apps/api/src/server.ts`). Both task commit hashes (`947b6c8`, `136d9c9`) confirmed present in `git log --oneline --all`.
