---
phase: 37-backend-plugin-registry-install
plan: 07
subsystem: ui
tags: [react, next.js, mini-program, plugins, runtime-context]

# Dependency graph
requires:
  - phase: 37-backend-plugin-registry-install
    provides: "Plan 37-03's per-install grant model (plugin_id resolution server-side) and Plan 37-06's hydrateInstalledPlugins()/registry.hydrate() contracts"
provides:
  - "RuntimeProvider triggers one-time, non-blocking, fail-silent plugin-registry hydration on mount"
  - "DynamicBlockView's durable-action invoke call now identifies the calling plugin via plugin_id"
  - "MiniProgramBuilder's palette shows each plugin's real origin (builtin/company/ai/marketplace) instead of a generic 'plugin' tag"
affects: [37-05, 37-08]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "One-time useEffect hydration trigger at the shared provider mount point (RuntimeProvider), not duplicated per-component"

key-files:
  created: []
  modified:
    - apps/workspaces/src/lib/miniProgram/runtime.tsx
    - apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx
    - apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx

key-decisions:
  - "Hydration effect placed in RuntimeProvider (not MiniProgramBuilder) so any future standalone player route reusing the same provider also gets registry hydration for free"
  - "Origin badge falls back to 'company' only when a manifest has no origin set at all (defensive; every real manifest post-37-01/37-06 has one)"

patterns-established:
  - "ORIGIN_TONE: Record<string, string> local color map mirrors the existing BADGE_TONE convention in DynamicBlockView.tsx"

requirements-completed: [PLG-01, PLG-05]

# Metrics
duration: 12min
completed: 2026-07-24
---

# Phase 37 Plan 07: Wire Plugin Registry Hydration, plugin_id Threading, and Origin Badge Summary

**RuntimeProvider now hydrates the plugin registry from the backend on mount, runAction() sends plugin_id with every durable-action invoke, and the builder palette shows each plugin's real origin instead of a hardcoded "plugin" tag.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-07-24T06:17:00Z
- **Completed:** 2026-07-24T06:29:28Z
- **Tasks:** 3
- **Files modified:** 3

## Accomplishments
- `RuntimeProvider` fires `hydrateInstalledPlugins()` once per mount via a non-blocking `useEffect`, making PLG-01's "palette hydrates from backend" criterion true at runtime for both the builder and any future standalone player
- `DynamicBlockView.tsx::runAction()` now sends `plugin_id: manifest.id` on every durable-action invoke, completing Plan 37-03's per-install grant threading on the frontend side
- `MiniProgramBuilder.tsx`'s palette renders each plugin's real `origin` (builtin/company/ai/marketplace) with a distinct color per origin, satisfying PLG-05

## Task Commits

Each task was committed atomically:

1. **Task 1: Trigger registry hydration from RuntimeProvider** - `99b0ea9` (feat)
2. **Task 2: Thread plugin_id through DynamicBlockView.tsx's runAction()** - `b8ac05c` (feat)
3. **Task 3: Palette origin badge in MiniProgramBuilder.tsx** - `c25b4a2` (feat)

_Note: All three tasks were single-file, single-purpose changes; no test/refactor sub-commits were needed._

## Files Created/Modified
- `apps/workspaces/src/lib/miniProgram/runtime.tsx` - Imports `hydrateInstalledPlugins` and calls it in a one-time `useEffect` inside `RuntimeProvider`
- `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx` - `actionsApi.invoke()` call now includes `plugin_id: manifest.id`
- `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx` - Added `ORIGIN_TONE` map; palette badge now renders `p.origin ?? 'company'` instead of the literal string `plugin`

## Decisions Made
- Hydration triggered from `RuntimeProvider` rather than `MiniProgramBuilder` directly, per the plan's rationale: this is the single mount point common to both the builder and any future standalone player route, so hydrating here covers both without duplication.
- No new loading state was introduced — the effect is fire-and-forget and the builtin-only initial render remains correct and complete before hydration resolves.

## Deviations from Plan

None - plan executed exactly as written. All three tasks matched their `read_first` context exactly (line numbers, existing conventions, and interfaces referenced in the plan were confirmed present before editing).

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- PLG-01 and PLG-05 are now observable at runtime, not just possible in principle
- Plan 37-03's per-install grant model has a live frontend caller sending `plugin_id`
- Ready for Plan 37-05's live checkpoint and Plan 37-08's own verification to smoke-test the builder palette and durable-action invoke end-to-end
- `npm --prefix apps/workspaces run build` passes with all 29 routes generated successfully

---
*Phase: 37-backend-plugin-registry-install*
*Completed: 2026-07-24*

## Self-Check: PASSED

All modified files and all task commit hashes (99b0ea9, b8ac05c, c25b4a2, ef7abe2) verified present.
