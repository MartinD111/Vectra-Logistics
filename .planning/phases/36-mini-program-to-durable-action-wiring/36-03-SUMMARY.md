---
phase: 36-mini-program-to-durable-action-wiring
plan: 03
subsystem: verification
tags: [mini-programs, actions, durable-workflows, human-uat, checkpoint]

# Dependency graph
requires:
  - phase: 36-02
    provides: "runAction() durable-action wiring + vectra.runworkflow builtin plugin — the live chain this plan proves"
provides:
  - "Operator sign-off accepting Phase 36 as code-complete, with the live end-to-end proof deferred to human-UAT"
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns: []

key-files:
  created: []
  modified: []

key-decisions:
  - "Plan ships zero code (files_modified: []) — Waves 1 & 2 already shipped every line it exercises; this plan is exclusively a live human-verified proof"
  - "Operator elected to ACCEPT the plan as code-complete and DEFER the live end-to-end proof (grants seed, real workflow_runs row, double-click idempotency, failure-path inline error) to human-UAT, consistent with prior phases' human_needed UAT precedent (e.g. Phase 25/26/34)"
  - "No live SQL/browser verification was performed during this execution — the 7-step proof in 36-03-PLAN.md Task 3 remains to be walked through against a running local API + database"

patterns-established: []

requirements-completed: []
requirements-partial: [MPA-01, MPA-02]

# Metrics
duration: n/a
completed: 2026-07-22
---

# Phase 36 Plan 03: Live End-to-End Proof — Accepted, Live UAT Deferred

**Operator accepted Phase 36 as code-complete (Waves 1 & 2 shipped and green); the live, human-verified end-to-end proof (real `workflow_runs` row, double-click idempotency, failure-path inline error) is recorded as deferred human-UAT rather than executed during this run.**

## What this plan is

Plan 36-03 ships **no code** — `files_modified: []`. All three of its tasks are `checkpoint:human-action` / `checkpoint:human-verify`, `gate="blocking"`, requiring an authenticated `workspace.admin` session against a running local API + database and live browser interaction. It mirrors Phase 35's D-04 precedent: no browser-automation test infra exists in this repo, and grant creation requires admin credentials a headless agent does not hold.

## Disposition

The operator reviewed the checkpoint tasks and chose to **accept + defer**:

- **Code is complete.** Plans 36-01 and 36-02 shipped and committed every line the proof exercises (manifest `durableAction` contract + closed-vocabulary validation + `actions.api.ts` client; `runAction()` durable-action wiring + pure functions + `vectra.runworkflow` builtin plugin). Both plans' builds and `tsx` smoke tests pass.
- **Live proof deferred.** The following remain to be performed by an operator against a running dev stack, and are NOT confirmed by this summary:
  1. **Task 1** — seed capability grants (`POST /api/v1/actions/grants` for `action.workflow.run` and `action.notification.create`); without these every invocation 403s (RESEARCH Pitfall #2).
  2. **Task 2** — configure a real `active` workflow with exactly one `action.notification.create` node as the "Run Workflow" plugin's target (RESEARCH Pitfall #3).
  3. **Task 3** — the 7-step live proof: real `workflow_runs` row confirmed via SQL, single invocation on rapid double-click, two distinct idempotency keys on two separate clicks, and a resolved-but-failed invocation rendering as an inline error rather than a false success (success criteria #3 and #4).

## Requirements

MPA-01 and MPA-02 are **code-complete** but their behavioral success criteria (#3 live `workflow_runs` row, #4 no double-execution) are **not yet live-verified** — marked partial pending the deferred UAT above.

## Deferred item (carried forward)

| Category | Item | Status |
|----------|------|--------|
| uat | Phase 36 live end-to-end proof (36-03 Tasks 1–3): grants seed, real `workflow_runs` row, double-click idempotency, failure-path inline error | human_needed |

## Deviations from Plan

The plan expects all three checkpoints to be confirmed live. Per operator decision, they were accepted-and-deferred rather than walked through. Recorded faithfully here so the gap is visible, not hidden.

---
*Phase: 36-mini-program-to-durable-action-wiring*
*Completed (accepted): 2026-07-22*

## Self-Check: PASSED (accept-and-defer)

No code artifacts to verify (files_modified: []). Disposition recorded honestly: code complete via 36-01/36-02, live proof deferred to human-UAT.
