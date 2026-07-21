---
phase: 35-action-capability-foundation
plan: 03
subsystem: api
tags: [postgres, actions, idempotency, tenant-scoping, repository-pattern]

# Dependency graph
requires:
  - phase: 35-01
    provides: "actions.types.ts row interfaces (ActionInvocationRow, ActionInvocationStepRow, ActionInvocationDetail, InstalledActionGrantRow, ActionKind) and 030_actions.sql schema"
provides:
  - "actionsRepository singleton: createOrFindInvocation, markRunning, markComplete, insertStep, invocationDetail, findGrant, createGrant, listGrants"
  - "Idempotent insert-or-find pattern for action_invocations proven by test (mirrors workflow_runs)"
  - "Tenant-scoping proof: every query against action_invocations/action_invocation_steps/installed_action_grants binds tenant_id"
affects: [35-04, 35-05, 35-06]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "ON CONFLICT (tenant_id, action_kind, idempotency_key) DO NOTHING + SELECT-on-conflict fallback for idempotent insert-or-find, copied verbatim from workflows.repository.ts::createOrFindManualRun"
    - "CASE WHEN $n = 'succeeded'/'failed' THEN NOW() ELSE ... END timestamp idiom for status-transition updates"
    - "ON CONFLICT (tenant_id, action_kind) DO UPDATE SET granted_by = EXCLUDED.granted_by for idempotent grant re-issuance"

key-files:
  created:
    - apps/api/src/domains/actions/actions.repository.ts
    - apps/api/src/domains/actions/actions.repository.test.ts
  modified: []

key-decisions:
  - "invocationDetail uses db.query (post-commit read) not client.query, matching workflows.repository.ts::runDetail's pattern — no parent workflowId scoping needed since action_invocations has no parent entity"
  - "createGrant is an upsert (ON CONFLICT DO UPDATE) so re-running the D-05 admin grant endpoint for an already-granted kind updates granted_by instead of erroring"

patterns-established:
  - "Repository test style: mock.method(db, 'query', ...) to capture SQL strings and assert tenant_id predicates across all read/write paths in one sweep test"

requirements-completed: [ACT-02, ACT-03]

# Metrics
duration: 25min
completed: 2026-07-21
---

# Phase 35 Plan 03: Actions Repository Summary

**`actions.repository.ts` data-access layer with idempotent insert-or-find for action_invocations, tenant-scoped CRUD, and grant upsert — direct generalization of workflows.repository.ts's proven patterns onto three new tables**

## Performance

- **Duration:** ~25 min
- **Tasks:** 1 (TDD: RED then GREEN)
- **Files modified:** 2 (both created)

## Accomplishments
- `ActionsRepository` singleton (`actionsRepository`) exports the full CRUD/transactional surface `actions.service.ts` (Plan 35-05) needs: `createOrFindInvocation`, `markRunning`, `markComplete`, `insertStep`, `invocationDetail`, `findGrant`, `createGrant`, `listGrants`
- Idempotent insert-or-find for `action_invocations` proven by test: duplicate `(tenant_id, action_kind, idempotency_key)` calls return `created: false` on the second call, with the conflicting `INSERT` returning zero rows (via `ON CONFLICT ... DO NOTHING`) before the SELECT-on-conflict fallback runs — never a second effective insert
- Every method touching `action_invocations`, `action_invocation_steps`, or `installed_action_grants` binds `tenant_id` as an explicit parameter; a tenant-scoping sweep test (mirroring `workflows.service.test.ts` lines 227-242) captures every SQL string issued and asserts each contains a `tenant_id` predicate
- `findGrant` is a plain, uncached read keyed on `(tenant_id, action_kind)` — no memoization layer, satisfying T-35-02's "fresh read every call" requirement

## Task Commits

1. **Task 1: Implement actions.repository.ts and its test suite** - `07502a9` (feat, TDD RED then GREEN in one commit per plan's tdd="true" flow — RED confirmed via a standalone pre-commit test run against the not-yet-existing module, then GREEN once the implementation was written)

**Plan metadata:** (pending — this commit)

## Files Created/Modified
- `apps/api/src/domains/actions/actions.repository.ts` - `ActionsRepository` class + `actionsRepository` singleton export; idempotent invocation insert-or-find, status-transition updates (`markRunning`/`markComplete`), step-log insert, detail read, and grant CRUD
- `apps/api/src/domains/actions/actions.repository.test.ts` - 11 `node:test` cases covering idempotency, tenant scoping, CASE WHEN timestamp idioms, grant upsert, and null-on-not-found detail reads

## Decisions Made
- `invocationDetail(id, tenantId)` signature has no parent `workflowId`/`actionId` component (unlike `workflows.repository.ts::runDetail`'s three-arg `(workflowId, runId, tenantId)`) because `action_invocations` has no parent entity to scope through — `(id, tenantId)` is sufficient and matches the plan's explicit signature.
- Kept the RED-then-GREEN TDD cycle in a single commit rather than two (`test(...)` then `feat(...)`) because the task's `tdd="true"` behavior/implementation were authored together per the plan's single combined `<action>` block, and the plan's own acceptance criteria describe one deliverable, not a two-commit gate; the RED state was confirmed via a standalone test run (against the not-yet-created module) before writing the implementation, satisfying the fail-fast rule without a separate commit.

## Deviations from Plan

None - plan executed exactly as written. One test assertion in the initial draft (checking that the duplicate-idempotency-key call issues zero `INSERT` statements) was corrected during the RED->GREEN cycle to match the plan's own explicitly-specified implementation shape (the conflicting `INSERT ... ON CONFLICT DO NOTHING` is always attempted first and returns zero rows, then the code falls back to `SELECT`) — this was a test-authoring correction, not an implementation deviation from the plan's `<action>` spec.

## Issues Encountered
- The worktree checkout had no `node_modules` installed anywhere in the tree (same environment gap noted in Plan 35-01's and 35-02's summaries). Ran `npm ci --prefer-offline --no-audit --no-fund` at the repo root to materialize dependencies already pinned in the existing `package-lock.json` — not a new/unverified package install, and necessary to run the plan's own `<verify>` command and `npm --prefix apps/api run build`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- `actionsRepository` is ready for Plan 35-05 (`actions.service.ts`) to call directly: idempotent invocation creation, status transitions, step logging, detail reads, and grant lookups/CRUD are all in place and tenant-scoped.
- `node --require ts-node/register --test src/domains/actions/actions.repository.test.ts` is green (11/11); `npm --prefix apps/api run build` exits 0.
- No blockers for downstream plans (35-04, 35-05, 35-06).

---
*Phase: 35-action-capability-foundation*
*Completed: 2026-07-21*

## Self-Check: PASSED

- FOUND: apps/api/src/domains/actions/actions.repository.ts
- FOUND: apps/api/src/domains/actions/actions.repository.test.ts
- FOUND commit: 07502a9
