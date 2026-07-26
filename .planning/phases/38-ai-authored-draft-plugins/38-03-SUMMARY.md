---
phase: 38-ai-authored-draft-plugins
plan: 03
subsystem: api
tags: [react-query, typescript, plugins, api-client]

# Dependency graph
requires:
  - phase: 37-backend-plugin-registry-install
    provides: "pluginsApi typed client, InstalledPlugin type, /api/v1/plugins* routes, PluginInstallDetail backend response shape"
provides:
  - "Corrected flattenInstallDetail() mapping used by every install-returning pluginsApi method (fixes a pre-existing Phase 37 wire-shape defect)"
  - "pluginsApi.author() and pluginsApi.grantCapabilities() client methods"
  - "useAuthorPlugin()/useGrantCapabilities() React Query hooks"
  - "suggestUniquePluginId() pure function for D-13 id-collision avoidance"
affects: [38-05-ai-plugin-authoring-component, 38-06-grant-capabilities-ui]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "flattenInstallDetail(): pure mapping function unwrapping backend's nested PluginInstallDetail wire shape into a flat client-side InstalledPlugin type"
    - "suggestUniquePluginId(): pure, deterministic Set-based id-collision-avoidance helper, client-side UX courtesy only (backend DB unique constraint is the real integrity boundary)"

key-files:
  created:
    - apps/workspaces/src/lib/api/plugins.api.test.ts
    - apps/workspaces/src/lib/miniProgram/plugins/idSuffix.ts
    - apps/workspaces/src/lib/miniProgram/plugins/idSuffix.test.ts
  modified:
    - apps/workspaces/src/lib/api/plugins.api.ts
    - apps/workspaces/src/lib/hooks/usePluginInstalls.ts

key-decisions:
  - "Fixed the pre-existing Phase 37 response-shape bug in-scope (not deferred) because Plan 38-06's grant-capabilities UI depends on install_id/origin being correct at runtime"
  - "flattenInstallDetail() exported as a standalone pure function so it's independently testable and reused identically by listInstalls/install/upgrade/author/grantCapabilities"

patterns-established:
  - "Backend wire-shape mismatches between a nested API response and a flat client-side type are fixed via a single exported pure mapping function, not by changing the backend or duplicating unwrap logic per call site"

requirements-completed: [AIP-02, AIP-03]

duration: 25min
completed: 2026-07-26
---

# Phase 38 Plan 03: Plugin API Client Fixes + Authoring Contracts Summary

**Fixed a silent Phase 37 wire-shape bug where `install_id`/`origin`/`pinned_version` were `undefined` on every plugins.api.ts install-returning method, and added the `author()`/`grantCapabilities()` client contracts + `suggestUniquePluginId()` that Plans 38-05/38-06 build on.**

## Performance

- **Duration:** ~25 min
- **Completed:** 2026-07-26T14:25:06Z
- **Tasks:** 2 completed
- **Files modified:** 5 (2 modified, 3 created)

## Accomplishments

- Discovered and fixed a pre-existing Phase 37 defect: the backend actually sends a nested `PluginInstallDetail` shape (`{ install: { id, plugin_id, pinned_version, origin_at_install, ... }, manifest, granted_action_kinds, update_available_version }`) for every install-returning endpoint, but `plugins.api.ts` typed and returned it as flat `InstalledPlugin` with no runtime transformation — meaning `install_id`/`plugin_id`/`pinned_version`/`origin` were `undefined` at runtime everywhere they were consumed (e.g. `InstalledPluginsCard.tsx`'s Uninstall/Upgrade buttons).
- Added `flattenInstallDetail()`, a single exported pure function that correctly unwraps the raw backend shape, and routed `listInstalls`/`install`/`upgrade` through it.
- Added `pluginsApi.author()` and `pluginsApi.grantCapabilities()` client methods (used by the not-yet-built `/author` and `/installs/:id/grant-capabilities` backend routes from Plans 38-01/38-02/38-04), using the same flattening.
- Added `useAuthorPlugin()`/`useGrantCapabilities()` React Query hooks mirroring the existing `useInstallPlugin()`/`useUninstallPluginInstall()` shape.
- Added `suggestUniquePluginId(candidateId, existingIds)` — a pure, deterministic, Set-based helper implementing D-13's id-collision-avoidance UX (auto-suffix `-2`, `-3`, ... rather than blocking Save).

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix response-shape mapping + add author()/grantCapabilities() + hooks** - `939cdc3` (feat)
2. **Task 2: Id-collision-avoidance pure function (D-13)** - `7114287` (feat)

## Files Created/Modified

- `apps/workspaces/src/lib/api/plugins.api.ts` - Added `RawInstallDetail` type + exported `flattenInstallDetail()`; `listInstalls`/`install`/`upgrade` now route through it; added `author()`/`grantCapabilities()` methods using the same flattening
- `apps/workspaces/src/lib/api/plugins.api.test.ts` - New smoke test (`npx tsx`, plain `node:assert`) covering `flattenInstallDetail()`'s field mapping and totality
- `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` - Added `useAuthorPlugin()`/`useGrantCapabilities()` hooks, both invalidating the `['plugins', 'installs']` query key on success
- `apps/workspaces/src/lib/miniProgram/plugins/idSuffix.ts` - New `suggestUniquePluginId()` pure function
- `apps/workspaces/src/lib/miniProgram/plugins/idSuffix.test.ts` - New smoke test covering all 5 documented behaviors (no collision, single collision, monotonic increment, determinism, false-positive avoidance)

## Decisions Made

- Fixed the Phase 37 wire-shape bug in this plan rather than filing it as a separate follow-up, because it was already documented in this plan's `<interfaces>` section as a required prerequisite for Plan 38-06 (Grant capabilities UI) to be functional at all. No backend changes were needed or made — the fix is scoped entirely to `plugins.api.ts`'s client-side mapping.
- `flattenInstallDetail()` is exported (not a private helper) so it can be unit-tested directly without needing to mock `apiFetch`/`fetch`.

## Deviations from Plan

None - plan executed exactly as written. The response-shape fix was already explicitly scoped into this plan's objective and task 1 (not an unplanned deviation).

## Issues Encountered

- `npx tsc --noEmit` surfaces pre-existing, unrelated errors in `actionKindsDrift.test.ts`, `builtinSnapshot.drift.test.ts` (Set<string> iteration without `--downlevelIteration`), and `builtinSnapshot.test.ts` (an `as` cast type-overlap error in a mock of `pluginsApi.listInstalls`). Verified all three are pre-existing by diffing against `HEAD` and temporarily restoring the pre-change `plugins.api.ts` — the same errors reproduce identically. None of these files are in this plan's `files_modified` scope; left untouched per the deviation rules' scope boundary. `npm run build` (which is this plan's actual acceptance criterion) exits 0 regardless, since Next.js's build step skips full type validation.

## Next Phase Readiness

- `pluginsApi.author()`/`grantCapabilities()` and their hooks are ready for Plan 38-05 (AiPluginAuthoring component) and Plan 38-06 (grant-capabilities UI) to consume, once the corresponding backend routes exist (Plans 38-01/38-02/38-04).
- `suggestUniquePluginId()` is ready for Plan 38-05's id-collision UX.
- `InstalledPluginsCard.tsx` required zero code changes — its existing `install.install_id`/`install.origin`/`install.pinned_version` usages now resolve correctly at runtime as a side effect of the flattening fix.

---
*Phase: 38-ai-authored-draft-plugins*
*Completed: 2026-07-26*

## Self-Check: PASSED

All created/modified files verified present on disk; all 3 task/commit hashes (939cdc3, 7114287, dcc1527) verified present in git log.
