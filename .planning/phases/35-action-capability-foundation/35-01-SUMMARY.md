---
phase: 35-action-capability-foundation
plan: 01
subsystem: api
tags: [zod, postgresql, actions, dto, typescript]

# Dependency graph
requires:
  - phase: 30-workflow-mvp
    provides: "workflow_runs / workflow_run_steps SQL pattern and WorkflowRunRow/WorkflowRunStepRow TS pattern used as direct analogs"
provides:
  - "action_invocations, action_invocation_steps, installed_action_grants tables (030_actions.sql)"
  - "ActionKind closed vocabulary (4-member union) + row interfaces (actions.types.ts)"
  - "ActionInvokeEnvelopeSchema, per-kind ACTION_INPUT_SCHEMAS/ACTION_OUTPUT_SCHEMAS registry, CreateGrantSchema (dto/actions.dto.ts)"
affects: [35-03, 35-04, 35-05, 35-06]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Closed vocabulary enforced at both DB CHECK constraint and Zod z.enum layers simultaneously"
    - "Static per-kind Zod schema registry (Record<ActionKind, z.ZodTypeAny>) indexed after outer envelope validates kind"

key-files:
  created:
    - database/migrations/030_actions.sql
    - apps/api/src/domains/actions/actions.types.ts
    - apps/api/src/domains/actions/dto/actions.dto.ts
  modified: []

key-decisions:
  - "action_invocations mirrors workflow_runs's own UNIQUE-constraint durability model, not records's event_outbox fan-out (per RESEARCH.md Open Question 1)"
  - "installed_action_grants scopes grants to (tenant_id, action_kind) only, company-wide not per-install, per D-06; Phase 37 can add install-scoping later without breaking shape"
  - "CreateGrantSchema has no company_id field by design — tenant is always derived server-side from RequestContext, never accepted from request body (T-35-03 mitigation)"

patterns-established:
  - "ActionHandlerFn is a static-dispatch-only contract (ctx, input) => Promise<output>; never constructed dynamically, per PROJECT.md's hard rule against server-side plugin code execution"

requirements-completed: [ACT-01, ACT-03]

# Metrics
duration: 7min
completed: 2026-07-21
---

# Phase 35 Plan 01: Action & Capability Foundation Contracts Summary

**Closed 4-member ActionKind vocabulary enforced simultaneously by a Postgres CHECK constraint and a Zod z.enum outer-envelope parse, plus the full per-kind input/output schema registry for all 4 action kinds.**

## Performance

- **Duration:** ~7 min
- **Started:** 2026-07-21T15:01:26+02:00 (base commit)
- **Completed:** 2026-07-21T15:08:04+02:00
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- `030_actions.sql`: idempotent migration adding `action_invocations` (mirrors `workflow_runs`), `action_invocation_steps` (mirrors `workflow_run_steps`), and `installed_action_grants` (new, per D-05/D-06), with tenant-scoped indexes and a documented decision to NOT insert into `event_outbox`
- `actions.types.ts`: `ACTION_KINDS` closed union, `ActionInvocationRow`/`ActionInvocationStepRow`/`ActionInvocationDetail`/`InstalledActionGrantRow` interfaces mirroring the workflows domain field-for-field, and the `ActionHandlerFn` static-dispatch contract
- `dto/actions.dto.ts`: 4 per-kind input schemas + 4 per-kind output schemas, `ACTION_INPUT_SCHEMAS`/`ACTION_OUTPUT_SCHEMAS` registries, the outer `ActionInvokeEnvelopeSchema` (closes the vocabulary at the outermost parse), and `CreateGrantSchema` (structurally cannot carry a caller-supplied tenant id)

## Task Commits

Each task was committed atomically:

1. **Task 1: Write the 030_actions.sql migration** - `00d58b7` (feat)
2. **Task 2: Write actions.types.ts and dto/actions.dto.ts** - `e19b8eb` (feat)

_Note: worktree mode — plan metadata commit (SUMMARY.md) is committed separately per parallel-execution instructions; STATE.md/ROADMAP.md are not touched by this agent._

## Files Created/Modified
- `database/migrations/030_actions.sql` - `action_invocations`, `action_invocation_steps`, `installed_action_grants` tables + indexes
- `apps/api/src/domains/actions/actions.types.ts` - `ActionKind` closed vocabulary, row interfaces, `ActionHandlerFn` contract
- `apps/api/src/domains/actions/dto/actions.dto.ts` - per-kind Zod schema registry, outer invoke envelope, grant creation schema

## Decisions Made
- Mirrored `workflow_runs`'s own-UNIQUE-constraint durability model rather than `records`'s `event_outbox` fan-out pattern for `action_invocations`, per RESEARCH.md's resolution of Open Question 1; explicit SQL comment added so a future reader does not "fix" this by adding an outbox insert.
- `installed_action_grants` intentionally has no install-scoping column yet (grants target `(tenant_id, action_kind)` company-wide); documented as a Phase 37 forward-compatible extension point.
- `CreateGrantSchema` has exactly one field (`action_kind`) — no `company_id` — so tenant scope can only ever be derived server-side in the service layer (Plan 35-05), closing off a request-body tenant-spoofing vector before that layer even exists.

## Deviations from Plan

None - plan executed exactly as written.

**Environment note (not a plan deviation):** The worktree had no `node_modules` installed at all (`npm --prefix apps/api run build` initially failed with `Cannot find module 'redis'`). Ran `npm install` at the repo root to provision the already-declared dependencies from `package-lock.json` (no new packages added, nothing installed outside what `package.json`/`package-lock.json` already specify). This is environment provisioning, not a code deviation — no files were changed as a result, and `node_modules` remains gitignored/untracked.

## Issues Encountered
None beyond the environment provisioning noted above; `npm --prefix apps/api run build` exits 0 after `npm install`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- `030_actions.sql`, `actions.types.ts`, `dto/actions.dto.ts` are in place and compile cleanly; Plans 35-03 (repository), 35-04 (handlers), 35-05 (service), 35-06 (controller) can import `ACTION_KINDS`/`ActionKind`/row interfaces/`ActionHandlerFn` from `actions.types.ts` and the schema registries/`ActionInvokeEnvelopeSchema`/`CreateGrantSchema` from `dto/actions.dto.ts` without further contract changes.
- No blockers. This plan is contracts-only by design — no runtime behavior exists yet to exercise beyond the structural build check.

---
*Phase: 35-action-capability-foundation*
*Completed: 2026-07-21*

## Self-Check: PASSED

All created files found on disk and both task commits (`00d58b7`, `e19b8eb`) verified present in `git log --oneline --all`.
