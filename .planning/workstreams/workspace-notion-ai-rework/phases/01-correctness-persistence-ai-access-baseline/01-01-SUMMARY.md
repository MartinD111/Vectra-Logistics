---
phase: 01-correctness-persistence-ai-access-baseline
plan: 01
subsystem: correctness
tags: [react-hooks, typescript, tendering, mini-program, smoke-tests]

requires: []
provides:
  - Stable hook order and invalid-coordinate guards in workspace map markers
  - Tender lifecycle types kept separate from Control Tower funnel stages
  - Manifest-derived AI prompt vocabulary regression coverage
affects: [phase-2, workspace-canvas, mini-program-ai]

tech-stack:
  added: []
  patterns:
    - Derive prompt vocabulary tests from the authoritative manifest set
    - Keep React hooks unconditional before invalid-input guards

key-files:
  created: []
  modified:
    - apps/workspaces/src/components/maps/LoadMarker.tsx
    - apps/workspaces/src/components/dispatch/control-tower/ControlTower.test.ts
    - apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts

key-decisions:
  - "Keep spot_market as a funnel stage and preserve the persisted tender status union."
  - "Use IMPLEMENTED_DURABLE_ACTION_KINDS as the AI prompt vocabulary test oracle."

patterns-established:
  - "Map marker components run hooks on every render path, then guard invalid coordinates."
  - "Prompt action token tests compare against the manifest-derived set and reject unknown tokens."

requirements-completed: [STAB-01, STAB-02]

duration: 10min
completed: 2026-10-07
---

# Phase 1 Plan 1: Correctness, Persistence & AI Access Baseline Summary

**Workspace marker hooks, tender funnel typing, and AI action vocabulary now have focused correctness coverage.**

## Performance

- **Duration:** 10 min
- **Started:** 2026-10-07T22:56:00+02:00
- **Completed:** 2026-10-07T23:06:20+02:00
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments

- Kept VehicleMarker and StopPinMarker hooks unconditional, with finite-coordinate guards after their memo hooks.
- Preserved the persisted LoadTenderRecord lifecycle union and typed the Control Tower fixture with its separate spot_market stage.
- Compared generated prompt action tokens to IMPLEMENTED_DURABLE_ACTION_KINDS, retaining the exact-set check that rejects unknown action tokens.
- Confirmed the tendering API and manifest implementation already matched the plan, so no edits were needed there.

## Task Commits

1. **Task 1: Reconcile marker hook order and tender lifecycle types** — 176d818
2. **Task 2: Reconcile the AI generator vocabulary contract** — 724d469

## Files Created/Modified

- apps/workspaces/src/components/maps/LoadMarker.tsx — Places invalid coordinate guards after marker memo hooks.
- apps/workspaces/src/components/dispatch/control-tower/ControlTower.test.ts — Includes the separate spot_market funnel fixture stage.
- apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts — Uses the manifest action set as the prompt vocabulary oracle.

## Decisions Made

- Kept spot_market out of LoadTenderRecord.status and represented it only as a funnel stage.
- Kept the prompt vocabulary test tied to the authoritative manifest set without introducing another action list.

## Deviations from Plan

None — plan executed as written; existing source implementations were inspected and retained where already correct.

**Total deviations:** 0 auto-fixed.
**Impact on plan:** All planned behaviors are covered without scope expansion.

## Issues Encountered

- Workspace lint exited successfully with existing warnings in unrelated dispatch, profile, EDI, mini-program, accessibility, and image-rendering files.
- An existing unstaged JSON parsing refactor in aiGenerator.ts was preserved and excluded from these task commits.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- STAB-01 and STAB-02 have focused automated evidence. Continue with the remaining Phase 1 plans.

---
*Phase: 01-correctness-persistence-ai-access-baseline*
*Completed: 2026-10-07*
