---
phase: 35-action-capability-foundation
plan: 04
subsystem: api
tags: [actions, workflows, dispatch-registry, notifications, typescript]

# Dependency graph
requires:
  - phase: 35-01
    provides: actions.types.ts (ActionHandlerFn, ActionKind, ACTION_KINDS), dto/actions.dto.ts, database/migrations/030_actions.sql
  - phase: 35-02
    provides: outbox registry, action.invoke capability
provides:
  - actions.handlers.ts::executeNotificationCreateAction — single shared implementation of "create a workflow-triggered notification"
  - actions.handlers.ts::ACTION_HANDLERS — static Record<ActionKind, ActionHandlerFn> dispatch registry (all 4 kinds)
  - workflows.service.ts::manualRun refactored to call the shared executor instead of a private inline copy
affects: [35-05, 36]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Static object-literal dispatch registry (ACTION_HANDLERS) keyed by a fixed union type — TypeScript's Record<ActionKind, ...> makes a missing/extra key a compile error, closing off dynamic/plugin-authored server-side handler code"
    - "Intentional, call-time-only module cycle between two domain services (actions.handlers.ts <-> workflows.service.ts), proven safe at runtime via an explicit require()-then-check-exports smoke test rather than relying on tsc alone"

key-files:
  created:
    - apps/api/src/domains/actions/actions.handlers.ts
  modified:
    - apps/api/src/domains/workflows/workflows.service.ts

key-decisions:
  - "Kept workflows.service.test.ts's existing mock target (notificationsService.create) unchanged rather than switching it to mock executeNotificationCreateAction — verified at runtime that the shared singleton mock still intercepts the deeper call correctly"
  - "action.workflow.run passes through the real caller RequestContext into workflowsService.manualRun unmodified, so manualRun's own assertCapability(ctx, 'workflow.run') check remains the sole authorization gate for that path (no synthetic/elevated context)"
  - "action.record.update and action.connector.invoke throw AppError(501) via a shared notImplemented(kind) factory rather than two near-duplicate handler bodies"

requirements-completed: [ACT-01, ACT-03]

# Metrics
duration: 12min
completed: 2026-07-21
---

# Phase 35 Plan 04: Action Handler Extraction & Static Dispatch Registry Summary

**Extracted the notification-creation side effect from `workflows.service.ts::manualRun` into a shared `executeNotificationCreateAction`, then built the static 4-kind `ACTION_HANDLERS` registry where `action.workflow.run` genuinely calls `workflowsService.manualRun` and the two undeclared kinds throw `AppError(501)`.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-07-21T13:XX:XXZ
- **Completed:** 2026-07-21T13:XX:XXZ
- **Tasks:** 2
- **Files modified:** 2 (1 created, 1 modified)

## Accomplishments
- `executeNotificationCreateAction` is now the single source of truth for "create a workflow-triggered notification" — `workflows.service.ts::manualRun` and `ACTION_HANDLERS['action.notification.create']` both call it, eliminating the risk of a second, divergent copy (Pitfall 4 from RESEARCH.md)
- `ACTION_HANDLERS['action.workflow.run']` genuinely delegates to `workflowsService.manualRun`, passing through the real `RequestContext` unmodified so `manualRun`'s own `assertCapability(ctx, 'workflow.run')` check still applies — not a bookkeeping-only stub (Pitfall 5)
- `action.record.update` and `action.connector.invoke` throw `AppError(501, 'Action kind not yet implemented: ...')` per D-02
- `ACTION_HANDLERS` is a static `Record<ActionKind, ActionHandlerFn>` object literal — no `eval`, `new Function`, or dynamic `require`; TypeScript's `Record` type makes a missing key a compile error
- The genuine `actions.handlers.ts <-> workflows.service.ts` module-level cycle introduced by this plan (workflows -> actions in Task 1, actions -> workflows in Task 2) is proven safe at runtime via an explicit `require()`-then-check-exports smoke test, not merely assumed from `tsc` compiling cleanly
- All 5 existing tests in `workflows.service.test.ts` pass unmodified (no mechanical mock-target change was even needed — the existing `notificationsService.create` mock still intercepts the call one layer deeper)

## Task Commits

Each task was committed atomically:

1. **Task 1: Extract executeNotificationCreateAction; refactor workflows.service.ts::manualRun to call it** - `91d0a43` (feat)
2. **Task 2: Build ACTION_HANDLERS registry (workflow.run real handler, not-implemented handlers)** - `4bd064d` (feat)

**Plan metadata:** committed alongside this SUMMARY.md (see final commit)

## Files Created/Modified
- `apps/api/src/domains/actions/actions.handlers.ts` - New file. Exports `executeNotificationCreateAction` (shared notification-creation logic) and `ACTION_HANDLERS` (static 4-kind dispatch registry: real `action.notification.create` and `action.workflow.run` handlers, `AppError(501)` stubs for `action.record.update`/`action.connector.invoke`)
- `apps/api/src/domains/workflows/workflows.service.ts` - `manualRun` now imports and calls `executeNotificationCreateAction` instead of calling `notificationsService.create` directly; the `notification.id` reference at the `insertStep` output was updated to use the returned `notificationId`. `notificationsService` import removed (was the file's only usage)

## Decisions Made
- Kept mocking `notificationsService.create` in `workflows.service.test.ts` rather than switching to mock `executeNotificationCreateAction` — verified this still works because both files import the same singleton `notificationsService` instance and `node:test`'s `mock.method` patches the shared object, not the call site
- `action.workflow.run`'s handler forwards the caller's real `ctx` unchanged into `workflowsService.manualRun`, deliberately layering `workflow.run` capability enforcement on top of any `action.invoke`-level grant check that runs before dispatch (Plan 35-05), rather than trying to shortcut/bypass it
- Used a single `notImplemented(kind: ActionKind): ActionHandlerFn` factory for both stub handlers instead of writing two near-identical inline functions

## Deviations from Plan

None - plan executed exactly as written. Both tasks matched their `<action>` specifications precisely; no auto-fixes, no architectural questions, no blockers.

## Issues Encountered
- The worktree checkout had no `node_modules` at either the repo root or `apps/api/` (git worktrees don't carry gitignored directories). Created local symlinks (`node_modules` -> main repo's `node_modules`, `apps/api/node_modules` -> main repo's `apps/api/node_modules`) purely to run the plan's `<verify>` commands (`node --require ts-node/register --test ...`, `npm --prefix apps/api run build`). These symlinks are gitignored, untracked, and were confirmed absent from `git status --short` before every commit — they have no effect on the committed tree.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- `ACTION_HANDLERS` is ready to be indexed by Plan 35-05's `actions.service.ts`, which will validate the outer envelope (`action_kind`, grant check) and per-kind input/output schemas (`ACTION_INPUT_SCHEMAS`/`ACTION_OUTPUT_SCHEMAS` from Plan 35-01) before dispatching into this registry
- Full end-to-end confirmation that `ACTION_HANDLERS` behaves correctly under the `actions.handlers.ts <-> workflows.service.ts` cycle when exercised through the real `POST /actions/invoke` path lands with Plan 35-05's `actions.service.test.ts`, which imports this file transitively
- No blockers for Plan 35-05

---
*Phase: 35-action-capability-foundation*
*Completed: 2026-07-21*

## Self-Check: PASSED

- FOUND: apps/api/src/domains/actions/actions.handlers.ts
- FOUND: .planning/phases/35-action-capability-foundation/35-04-SUMMARY.md
- FOUND commit: 91d0a43
- FOUND commit: 4bd064d
- FOUND commit: f739f7c
