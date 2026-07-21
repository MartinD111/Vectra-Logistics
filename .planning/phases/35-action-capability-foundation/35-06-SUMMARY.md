---
phase: 35-action-capability-foundation
plan: 06
subsystem: api
tags: [actions, express, routing, capabilities, http]

# Dependency graph
requires:
  - phase: 35-action-capability-foundation
    provides: "actionsService.{invoke, getInvocationDetail, createGrant, listGrants} (Plan 35-05)"
provides:
  - "POST /api/v1/actions/invoke — gated requireCapability('action.invoke')"
  - "GET /api/v1/actions/invocations/:id — auth only, tenant isolation enforced inside the service layer"
  - "POST /api/v1/actions/grants, GET /api/v1/actions/grants — gated requireCapability('workspace.admin')"
  - "actionsRouter mounted at /actions on the main domain router"
affects: [36-mini-programs-actions-connector-lifecycle, 37-app-store-publish-review]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Thin controller delegates wrapped in asyncHandler, mirroring workflows.controller.ts exactly — no business logic in the controller layer"
    - "Route-level capability gates only; fine-grained per-tenant grant check stays inside actionsService.invoke, never duplicated at the routing layer (T-35-02)"

key-files:
  created:
    - apps/api/src/domains/actions/actions.controller.ts
    - apps/api/src/domains/actions/actions.routes.ts
  modified:
    - apps/api/src/domains/index.ts

key-decisions:
  - "Task 2 (D-04 manual end-to-end verification) could not be executed by the orchestrator's sandboxed shell — Docker is unreachable from that environment (docker ps / docker compose ps return silently, no daemon connection). The checkpoint was handed to the human operator directly instead of being run inside a worktree agent."
  - "Operator confirmed all 7 D-04 verification steps (grant creation, invoke success, idempotency dedupe, grant-check-before-dispatch 403/501 sequencing, redacted DB rows, and zero event_outbox rows for action.invoked) against a live API and database."

patterns-established: []

requirements-completed: [ACT-02, ACT-04]

# Metrics
duration: ~5min (Task 1 automated wiring) + human verification time
completed: 2026-07-21
---

# Phase 35 Plan 06: Actions HTTP Surface + D-04 Manual Verification Summary

**Wired the `actions` domain onto the main HTTP router — thin controller delegates, capability-gated routes, and mounting — then had the operator confirm the whole phase works end-to-end against a live API and database (D-04).**

## Performance

- **Task 1 (automated):** ~5 min, worktree `agent-a4ac3b5aa25adf7a0`
- **Task 2 (human checkpoint):** handed to operator directly (not executed by a subagent — required live Docker/Postgres unreachable from the sandboxed execution shell)
- **Tasks:** 2 (1 auto, 1 checkpoint:human-verify)
- **Files modified:** 3 (2 new, 1 modified)

## Accomplishments
- `actions.controller.ts` exports `invokeAction`, `getInvocationDetail`, `createGrant`, `listGrants`, each a 1-3 line `asyncHandler`-wrapped delegate to `actionsService`, matching `workflows.controller.ts`'s established style exactly.
- `actions.routes.ts` wires `POST /invoke` behind `requireCapability('action.invoke')`, `GET /invocations/:id` behind auth only (tenant isolation lives in `actionsRepository.invocationDetail`), and both `/grants` routes behind `requireCapability('workspace.admin')` — mirroring `folders.routes.ts`'s admin-gate idiom.
- `domains/index.ts` imports and mounts `actionsRouter` at `/actions`, alongside the existing `workflowsRouter` mount — the actions domain is now reachable end-to-end.
- Operator ran the full D-04 manual verification against a live local API + PostgreSQL and confirmed: grant creation, successful invocation, idempotency-key dedupe, grant-check-before-dispatch ordering (403 without grant, 501 with grant but no handler), redacted rows in `action_invocations`/`action_invocation_steps`/`activity_events`, and zero `event_outbox` rows for `action.invoked` (the locked ACT-03 design).

## Task Commits

1. **Task 1: Write actions.controller.ts and actions.routes.ts; mount on domains/index.ts** - `39d5482` (feat), merged via `678ff00`
2. **Task 2: D-04 manual end-to-end verification** - no code change; operator-confirmed checkpoint (no commit)

## Files Created/Modified
- `apps/api/src/domains/actions/actions.controller.ts` - New: 4 thin controller delegates
- `apps/api/src/domains/actions/actions.routes.ts` - New: route definitions with capability gates
- `apps/api/src/domains/index.ts` - Modified: import + mount `actionsRouter` at `/actions`

## Decisions Made
- Task 2 was executed as a direct orchestrator-to-operator checkpoint rather than inside a background worktree agent, since a background agent cannot interactively collect human verification and the sandboxed Bash tool cannot reach a live Docker daemon. The orchestrator explicitly instructed the Task 1 executor to stop before Task 2 and not fabricate its completion.

## Deviations from Plan
- Execution mechanics differed from a fully-autonomous worktree run (Task 1 ran in a worktree; Task 2 ran as a direct conversational checkpoint) because of this specific sandbox's lack of Docker access — the plan's actual content and verification requirements were followed unchanged.

## Issues Encountered
- The worktree checkout had no `node_modules`; NTFS junctions to the main repo's installs were created to run the build, then removed before the agent returned.
- Docker daemon unreachable from the orchestrator's sandboxed shell (`docker ps` / `docker compose ps` returned silently) — this is why Task 2 required direct operator involvement instead of automation.

## User Setup Required
- None going forward — operator already ran the required local stack (Postgres, API) to perform D-04 verification.

## Next Phase Readiness
- All 4 phase success criteria (ACT-01 through ACT-04) are implemented, unit-tested, and now live-verified end-to-end.
- `POST /api/v1/actions/invoke`, `POST/GET /api/v1/actions/grants`, `GET /api/v1/actions/invocations/:id` are reachable, gated, and durable.
- Phase 35 (action-capability-foundation) is ready for Phase 36 (mini-programs actions & connector lifecycle) to build on top of `actionsService`, `ACTION_HANDLERS`, and the grant model.

---
*Phase: 35-action-capability-foundation*
*Completed: 2026-07-21*

## Self-Check: PASSED

- FOUND: apps/api/src/domains/actions/actions.controller.ts
- FOUND: apps/api/src/domains/actions/actions.routes.ts
- FOUND: apps/api/src/domains/index.ts (mount confirmed)
- FOUND: .planning/phases/35-action-capability-foundation/35-06-SUMMARY.md
- FOUND commit: 39d5482 (Task 1)
- CONFIRMED: Task 2 D-04 checkpoint approved by operator
