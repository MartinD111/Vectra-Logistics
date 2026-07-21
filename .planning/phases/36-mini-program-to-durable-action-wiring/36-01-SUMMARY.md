---
phase: 36-mini-program-to-durable-action-wiring
plan: 01
subsystem: api
tags: [mini-programs, actions, durable-workflows, manifest-validation, plugin-system]

# Dependency graph
requires:
  - phase: 35 (action/capability enforcement)
    provides: "POST /api/v1/actions/invoke, ACTION_HANDLERS registry, action.notification.create/action.workflow.run real handlers"
provides:
  - "PluginBlockManifest.durableAction optional field + closed-vocabulary structural validation in validateManifest()"
  - "IMPLEMENTED_DURABLE_ACTION_KINDS exported Set (2-member allow-list)"
  - "actions.api.ts frontend client exposing actionsApi.invoke()"
  - "Automated drift test enforcing D-03 lockstep between frontend allow-list and backend ACTION_HANDLERS"
affects: [36-02 (DynamicBlockView.tsx runAction() runtime wiring)]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Closed-vocabulary Set.has() structural validation (matches existing FIELD_TYPES/UI_NODES pattern in manifest.ts)"
    - "Cross-app-boundary drift enforcement via plain-text regex parsing (no cross-app TS import possible between apps/workspaces and apps/api)"

key-files:
  created:
    - apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts
    - apps/workspaces/src/lib/api/actions.api.ts
    - apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts
  modified:
    - apps/workspaces/src/lib/miniProgram/plugins/manifest.ts

key-decisions:
  - "durableAction.kind restricted to the 2 ActionKinds with real handlers today (action.workflow.run, action.notification.create) per D-01"
  - "Restriction enforced structurally inside validateManifest() itself, not merely warned about at runtime, per D-02"
  - "D-03's frontend/backend allow-list lockstep requirement is enforced by an automated text-parsing drift test, not left as a documented-only convention"
  - "manifest.ts stays dependency-free (no Zod) to match its existing zero-dependency style"

patterns-established:
  - "IMPLEMENTED_DURABLE_ACTION_KINDS as the single source of truth for frontend-authorable action kinds, cross-referenced (not imported) from the backend's ACTION_HANDLERS"

requirements-completed: [MPA-01]

# Metrics
duration: 3min
completed: 2026-07-21
---

# Phase 36 Plan 01: Manifest durableAction Contract + Actions Client Summary

**Additive `durableAction` field on `PluginBlockManifest` with closed-vocabulary validation restricted to the 2 real (non-501) action handlers, a mirrored `actions.api.ts` frontend client for `POST /api/v1/actions/invoke`, and an automated text-parsing drift test enforcing frontend/backend allow-list lockstep.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-07-21T20:32:06Z
- **Completed:** 2026-07-21T20:35:06Z
- **Tasks:** 3 completed
- **Files modified:** 4 (1 modified, 3 created)

## Accomplishments
- `manifest.ts`'s `PluginBlockManifest` gained an optional `durableAction` field, and `validateManifest()` now rejects any manifest whose `durableAction.kind` falls outside the 2-member `IMPLEMENTED_DURABLE_ACTION_KINDS` set (`action.notification.create`, `action.workflow.run`) — structurally, at validation time, matching the file's existing zero-dependency `Set`/`.has()` style.
- `actions.api.ts` created, mirroring `workflows.api.ts`'s established `[domain].api.ts` shape exactly: `actionsApi.invoke()` POSTs to `/api/v1/actions/invoke` via the shared `apiFetch` client, no try/catch, errors propagate as `ApiError`.
- An automated drift test (`actionKindsDrift.test.ts`) text-parses the backend's `ACTION_HANDLERS` object literal and asserts set-equality against `manifest.ts`'s `IMPLEMENTED_DURABLE_ACTION_KINDS`, converting D-03 from a documented-only convention into an enforced, CI-catchable one.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add durableAction field + closed-vocabulary validation to manifest.ts** - `4d6ce3b` (feat)
2. **Task 2: Create actions.api.ts frontend client** - `740dec6` (feat)
3. **Task 3: Add lockstep drift test between backend ACTION_HANDLERS and IMPLEMENTED_DURABLE_ACTION_KINDS (D-03)** - `5f5de26` (test)

**Plan metadata:** (this commit, docs)

## Files Created/Modified
- `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` - Added `durableAction` optional field to `PluginBlockManifest`, exported `IMPLEMENTED_DURABLE_ACTION_KINDS` Set, and added closed-vocabulary validation inside `validateManifest()`
- `apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` - Plain `node:assert` smoke tests covering reject/accept/non-object/omitted `durableAction` cases
- `apps/workspaces/src/lib/api/actions.api.ts` - New frontend client exposing `actionsApi.invoke()`, `ActionKind`, `ActionInvokeRequest`, `ActionInvocationDetail`
- `apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts` - Text-parses `apps/api/src/domains/actions/actions.handlers.ts` and asserts lockstep with `manifest.ts`'s allow-list

## Decisions Made
None beyond what the plan already specified (D-01/D-02/D-03 citations carried through as written).

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Plan 36-02 (`DynamicBlockView.tsx`'s `runAction()`) can now import both `manifest.ts`'s new `durableAction` type/`IMPLEMENTED_DURABLE_ACTION_KINDS` and `actions.api.ts`'s `actionsApi.invoke()` client to wire the actual runtime call site.
- No runtime wiring exists yet by design (this plan is interface-first, Wave 1) — `npx tsx` tests and `npm --prefix apps/workspaces run build` all pass; no blockers for Plan 36-02.

---
*Phase: 36-mini-program-to-durable-action-wiring*
*Completed: 2026-07-21*

## Self-Check: PASSED

All created files verified present on disk; all 3 task commit hashes (4d6ce3b, 740dec6, 5f5de26) verified present in git log.
