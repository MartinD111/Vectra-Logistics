---
phase: 35-action-capability-foundation
plan: 02
subsystem: api
tags: [outbox, event-sourcing, capabilities, authorization, typescript]

# Dependency graph
requires: []
provides:
  - "EVENT_PROJECTORS name-to-handler registry in outbox.ts, replacing the single hardcoded if-branch in publishDurableEvent — behavior-preserving for records.collection.created, future action-related event names register here"
  - "'action.invoke' as a coarse, authenticated-company-gated CapabilityName in capabilities/index.ts"
affects: [35-04, 35-05]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Static, project-authored object-literal dispatch table (EVENT_PROJECTORS) for event-name-keyed side effects — never built from request input"
    - "Coarse capability gate added to the existing authenticated-company case group, deferring fine-grained per-tenant/per-kind authorization to a separate grant table in a later plan"

key-files:
  created: []
  modified:
    - apps/api/src/core/events/outbox.ts
    - apps/api/src/core/events/outbox.test.ts
    - apps/api/src/core/capabilities/index.ts

key-decisions:
  - "EVENT_PROJECTORS defined as a plain Record object literal (not a Map, not dynamic), satisfying the 'never execute plugin-authored code server-side' rule at the dispatch-table level"
  - "No 'action.invoked' entry added to EVENT_PROJECTORS this plan — per RESEARCH.md's resolution of Open Question 1, action_invocations does not insert a literal event_outbox row this phase"
  - "'action.invoke' placed in the same coarse authenticated-company case group as 'workflow.run', explicitly NOT in the workspace.admin/integration.admin admin-only group — fine-grained per-(tenant, action_kind) grant enforcement is deferred to Plan 35-05's actions.service.ts against the installed_action_grants table"

patterns-established:
  - "Registry-based event projection dispatch (EVENT_PROJECTORS) — precedent for Plan 35-04's ACTION_HANDLERS registry"

requirements-completed: [ACT-02, ACT-03]

# Metrics
duration: 12min
completed: 2026-07-21
---

# Phase 35 Plan 02: Outbox Registry Refactor & action.invoke Capability Summary

**Refactored `publishDurableEvent`'s hardcoded if-branch into a static `EVENT_PROJECTORS` dispatch table and added `'action.invoke'` as a coarse, authenticated-company-gated `CapabilityName`.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-07-21T13:00:00Z (approx, worktree init)
- **Completed:** 2026-07-21T13:08:30Z
- **Tasks:** 2 completed
- **Files modified:** 3

## Accomplishments
- `publishDurableEvent` now dispatches projection via `EVENT_PROJECTORS[event.event_name]` lookup instead of a single hardcoded `if` — behavior-preserving for the existing `records.collection.created` case, and provably no-ops for unregistered event names
- `'action.invoke'` is now a valid `CapabilityName`, resolving to the same coarse `hasAuthenticatedCompany(ctx)` check as `workflow.run` — the coarse half of ACT-02's two-layer authorization model
- Both prerequisite refactors CONTEXT.md required ahead of the new `actions` domain are now landed, unblocking Plans 35-04/35-05

## Task Commits

Each task was committed atomically:

1. **Task 1: Refactor publishDurableEvent to a name-to-handler registry** - `08d6a14` (feat, tdd)
2. **Task 2: Add 'action.invoke' to CapabilityName** - `fd38781` (feat)

_Note: Task 1 was tdd="true" but the plan's `<behavior>` described adding to an existing passing test suite rather than a strict RED-first cycle (the existing `records.collection.created` test already existed and passed before this plan); the new "unregistered event name" test was written and verified passing alongside the refactor, consistent with the plan's `<action>` and `<verify>` instructions._

## Files Created/Modified
- `apps/api/src/core/events/outbox.ts` - Added `EVENT_PROJECTORS` registry (object literal, one entry: `'records.collection.created'` → `projectActivityEvent`); `publishDurableEvent` now does a registry lookup instead of a hardcoded `if`
- `apps/api/src/core/events/outbox.test.ts` - Added test: `publishDurableEvent skips projection for an unregistered event_name and only updates event_outbox`
- `apps/api/src/core/capabilities/index.ts` - Added `'action.invoke'` to `CapabilityName` union and to the coarse authenticated-company `case` group

## Decisions Made
- Kept `EVENT_PROJECTORS` as a plain `Record<string, ...>` object literal per the plan's explicit instruction (not `Map`, not dynamic/caller-supplied lookup) — this is the mitigation for threat T-35-06 (Elevation of Privilege via dynamic dispatch)
- Did not add a `canInvokeAction()` convenience wrapper to `CapabilityService`, matching the plan's instruction that `assertCapability(ctx, 'action.invoke')` will be called directly (same pattern as `workflow.run` in `workflows.service.ts::manualRun` today)

## Deviations from Plan

None - plan executed exactly as written. Both files matched the plan's described line numbers and shapes; no auto-fixes, no blocking issues, no architectural changes needed.

One environment note (not a deviation from the plan's task content): the worktree checkout had no `node_modules` installed anywhere in the tree. Ran `npm ci --prefer-offline --no-audit --no-fund` at the repo root to materialize dependencies already pinned in the existing `package-lock.json` — this is not a new/unverified package install (Rule 3's package-manager-install exclusion applies to installing new packages, not to `npm ci` against an existing lockfile for a fresh worktree checkout) and was necessary to run the plan's own `<verify>` commands.

## Issues Encountered
None.

## Next Phase Readiness
- Both prerequisite refactors are landed and verified: `EVENT_PROJECTORS` registry (behavior-preserving, tested) and `'action.invoke'` coarse capability (compiles, correctly gated)
- Plan 35-05 can now call `assertCapability(ctx, 'action.invoke')` in `actions.service.ts::invoke`, layering the fine-grained `installed_action_grants` check on top
- Plan 35-04's `ACTION_HANDLERS` registry has a direct precedent in this plan's `EVENT_PROJECTORS` pattern
- No blockers

## Self-Check: PASSED

- FOUND: apps/api/src/core/events/outbox.ts
- FOUND: apps/api/src/core/events/outbox.test.ts
- FOUND: apps/api/src/core/capabilities/index.ts
- FOUND: commit 08d6a14
- FOUND: commit fd38781

---
*Phase: 35-action-capability-foundation*
*Completed: 2026-07-21*
