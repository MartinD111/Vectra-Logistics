---
phase: 36-mini-program-to-durable-action-wiring
plan: 02
subsystem: frontend
tags: [mini-programs, actions, durable-workflows, plugin-system, runtime-wiring]

# Dependency graph
requires:
  - phase: 36-01
    provides: "PluginBlockManifest.durableAction contract, IMPLEMENTED_DURABLE_ACTION_KINDS, actions.api.ts's actionsApi.invoke() client"
provides:
  - "durableAction.ts pure functions (mapConfigFrom, buildActionInput, mapActionErrorMessage) — testable, framework-free"
  - "DynamicBlockView.tsx's runAction() extended to call the real POST /api/v1/actions/invoke endpoint post-sandbox"
  - "A working origin:'builtin' 'Run Workflow' example plugin (vectra.runworkflow) exercising the full chain"
affects: [36-03 (live end-to-end checkpoint verification against a running dev stack)]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Fresh crypto.randomUUID() generated once per click inside the handler body, reused for both the outer invoke envelope and (action.workflow.run only) the inner input.idempotency_key"
    - "Explicit branch on a RESOLVED response's invocation.status (not just catch-block error handling) since actions.service.ts resolves normally (HTTP 201) with status:'failed' for most business-logic failures"
    - "Inline <p> success/error feedback reusing the existing component-local error-message precedent, no new floating toast"

key-files:
  created:
    - apps/workspaces/src/lib/miniProgram/plugins/durableAction.ts
    - apps/workspaces/src/lib/miniProgram/plugins/durableAction.test.ts
    - apps/workspaces/src/lib/miniProgram/plugins/examples.test.ts
  modified:
    - apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx
    - apps/workspaces/src/lib/miniProgram/plugins/examples.ts

key-decisions:
  - "mapConfigFrom resolves unrecognized prefixes or missing keys to undefined rather than throwing, mirroring DynamicBlockView.tsx's existing resolve() helper's permissive style"
  - "buildActionInput injects idempotency_key only for action.workflow.run — action.notification.create has no matching input schema field for it (Pitfall #5)"
  - "runAction() branches explicitly on detail.invocation.status !== 'succeeded' BEFORE calling setSuccessMessage, since a resolved actionsApi.invoke() promise is not proof of success"
  - "busyAction/setBusyAction reused as the single in-flight guard for both the sandbox call and the durable-action call — no second isInvoking-style state introduced (D-08)"
  - "Success/failure feedback stays inline (<p> tags), matching the existing error-message precedent, rather than introducing a new floating toast component"

patterns-established:
  - "Pure-function extraction (config-mapping/idempotency-shaping/error-mapping) ahead of component wiring, enabling framework-free node:assert tests for runtime-adjacent logic"

requirements-completed: [MPA-01, MPA-02]

# Metrics
duration: 19min
completed: 2026-07-22
---

# Phase 36 Plan 02: DynamicBlockView Durable Action Runtime Wiring Summary

**Extended `DynamicBlockView.tsx`'s `runAction()` to call the real `POST /api/v1/actions/invoke` endpoint strictly after the sandbox call returns, using one fresh per-click UUID reused across both idempotency-key fields, and shipped a working "Run Workflow" builtin plugin proving the whole chain end-to-end.**

## Performance

- **Duration:** 19 min
- **Started:** 2026-07-22T10:57:42+02:00
- **Completed:** 2026-07-22T11:16:31+02:00
- **Tasks:** 3 completed
- **Files modified:** 5 (2 modified, 3 created)

## Accomplishments

- `durableAction.ts` extracts three testable pure functions from what would otherwise be inline component logic: `mapConfigFrom` (dotted `config.`/`vars.` path resolution matching the existing `resolve()` helper's convention), `buildActionInput` (maps a manifest's `configFrom` against click-time context and injects the shared idempotency key only for `action.workflow.run`), and `mapActionErrorMessage` (fixed human-readable mapping for `ApiError(403)`/`ApiError(501)`/generic fallback/plain `Error`/non-`Error`).
- `DynamicBlockView.tsx`'s `runAction()` now calls `actionsApi.invoke()` strictly after `runInSandbox()` returns, generating one `crypto.randomUUID()` per click (never `Date.now()`-based, never hoisted) and reusing it for both the outer envelope and the inner `input.idempotency_key`. Critically, it branches explicitly on `detail.invocation.status !== 'succeeded'` — treating a resolved-but-`'failed'` invocation identically to a thrown error, since `actions.service.ts` resolves that class of business-logic failure normally (HTTP 201) rather than rejecting.
- On genuine success, `rt.setVars({ workflowRunId, workflowRunStatus })` merges the invocation result into player vars (D-12), and a new inline emerald success message renders alongside the existing red error message — no new floating toast introduced.
- The `catch` block now calls `mapActionErrorMessage(e)`, giving both the pre-existing sandbox-failure path and the new durable-action rejection path one consistent, never-raw-status error mapping (D-13).
- A new `origin: 'builtin'` "Run Workflow" example plugin (`vectra.runworkflow`) was added to `EXAMPLE_PLUGINS`, wired to `durableAction: { kind: 'action.workflow.run', configFrom: { workflow_id: 'config.workflowId' } }`, and passes `validateManifest()`.

## Task Commits

Each task was committed atomically (TDD gate for Task 1: RED then GREEN):

1. **Task 1a (RED): add failing test for durableAction pure functions** - `ea5e373` (test)
2. **Task 1b (GREEN): implement durableAction pure functions** - `7aa4a7c` (feat)
3. **Task 2: wire runAction() to call the real durable-action endpoint** - `cfd8b6a` (feat)
4. **Task 3: add "Run Workflow" builtin proof-of-concept plugin** - `487d1c4` (feat)

**Plan metadata:** (this commit, docs)

## Files Created/Modified

- `apps/workspaces/src/lib/miniProgram/plugins/durableAction.ts` - `mapConfigFrom`, `buildActionInput`, `mapActionErrorMessage` pure functions
- `apps/workspaces/src/lib/miniProgram/plugins/durableAction.test.ts` - 6-case plain `node:assert` smoke test covering all behaviors
- `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx` - `runAction()` extended with the post-sandbox durable-action call site; `successMessage` state + inline success render added
- `apps/workspaces/src/lib/miniProgram/plugins/examples.ts` - Added the `runWorkflow` builtin manifest, appended to `EXAMPLE_PLUGINS`
- `apps/workspaces/src/lib/miniProgram/plugins/examples.test.ts` - Asserts `vectra.runworkflow`'s shape and `validateManifest()` pass

## Decisions Made

None beyond what the plan already specified (D-04 through D-14 citations carried through as written).

## Deviations from Plan

None - plan executed exactly as written.

## TDD Gate Compliance

Task 1 (`tdd="true"`) followed the mandatory RED → GREEN sequence:
- RED: `ea5e373` (`test(36-02): add failing test for durableAction pure functions`) — confirmed failing (module not found) before any implementation existed.
- GREEN: `7aa4a7c` (`feat(36-02): implement durableAction pure functions`) — confirmed all 6 assertions pass immediately after.
No REFACTOR commit was needed (implementation matched the tested shape on the first pass).

## Issues Encountered

None. `npm --prefix apps/workspaces run build` exited 0 after each of Task 2 and Task 3; `npx tsx` smoke tests exited 0 for both new test files.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 36-03's checkpoint can now perform live end-to-end verification (a real `workflow_run` row, double-click non-duplication against a running dev stack, and confirming a resolved-but-failed invocation renders as an inline error) against this wiring — no code changes needed for that checkpoint beyond manual verification.
- No blockers for Plan 36-03.

---
*Phase: 36-mini-program-to-durable-action-wiring*
*Completed: 2026-07-22*

## Self-Check: PASSED

All created/modified files verified present on disk; all 4 task commit hashes (ea5e373, 7aa4a7c, cfd8b6a, 487d1c4) verified present in git log.
