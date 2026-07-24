---
phase: 37-backend-plugin-registry-install
plan: 06
subsystem: frontend-plugin-registry
tags: [typescript, nextjs, react, plugin-registry, tdd, drift-guard]

# Dependency graph
requires:
  - phase: 37-backend-plugin-registry-install
    provides: "31/37-01's plugin_versions/plugin_installs schema, 031_plugins.sql's seeded builtin rows, and 37-04/37-05's /api/v1/plugins* backend routes"
provides:
  - "plugins.api.ts typed client mirroring actions.api.ts's shape, all 6 backend plugin registry routes"
  - "actions.api.ts's ActionInvokeRequest.plugin_id optional field"
  - "registry.ts's PluginRegistry.hydrate() (additive-only) and hydrateInstalledPlugins() (fail-silent) seam"
  - "builtinSnapshot.ts (renamed from examples.ts) as the D-02 offline-fallback/drift-test subject"
  - "builtinSnapshot.drift.test.ts (D-02) and originLabel.test.ts (PLG-05) automated guards"
affects: [37-07, 37-08]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "[domain].api.ts client shape: apiFetch<T>() thin object wrappers, no class, no try/catch"
    - "Additive hydrate() seam on an in-memory registry: constructor seed stays authoritative-fallback, hydrate() only ever adds, never replaces"
    - "Fail-silent network hydration: catch-and-keep-prior-state, no error surfaced to any caller (D-06 palette-never-empty guarantee)"
    - "Plain node:assert + fs.readFileSync text-parse drift guards between frontend bundled constants and backend SQL migration seed rows (no live DB, no cross-app import)"

key-files:
  created:
    - apps/workspaces/src/lib/api/plugins.api.ts
    - apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.ts
    - apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.test.ts
    - apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.drift.test.ts
    - apps/workspaces/src/lib/miniProgram/plugins/originLabel.test.ts
  modified:
    - apps/workspaces/src/lib/api/actions.api.ts
    - apps/workspaces/src/lib/miniProgram/plugins/registry.ts

key-decisions:
  - "InstalledPlugin carries the full manifest: PluginBlockManifest field (not a metadata-only shape) — hydrate() needs the complete manifest to register a renderable block, not just install bookkeeping"
  - "PluginRegistry class exported (was previously private to the module) so registry.ts's own test suite can construct isolated instances for hydrate()/emit()-batching assertions without mutating the shared singleton"
  - "hydrateInstalledPlugins() guarded by a module-level hydrationAttempted flag so multiple RuntimeProvider mounts trigger at most one network fetch"

patterns-established:
  - "registry.ts's constructor seed (builtin-only) vs hydrate() (additive-only) split is the seam Plan 37-07's RuntimeProvider wiring and Plan 37-08's install/uninstall UI both build on"

requirements-completed: [PLG-01, PLG-02, PLG-05]

duration: 27min
completed: 2026-07-24
---

# Phase 37 Plan 06: Frontend Plugin Contracts & Registry Hydration Summary

**`plugins.api.ts` typed client, `registry.ts`'s additive `hydrate()`/`hydrateInstalledPlugins()` seam, and the `examples.ts` -> `builtinSnapshot.ts` rename with D-02 drift/PLG-05 origin structural guards.**

## Performance

- **Duration:** 27 min
- **Started:** 2026-07-24T05:51:00Z
- **Completed:** 2026-07-24T06:18:09Z
- **Tasks:** 3 completed
- **Files modified:** 7 (2 created API-layer, 3 created plugin-registry-layer tests, 1 renamed, 1 modified)

## Accomplishments
- `plugins.api.ts` gives Plan 37-07/37-08 a typed client for all 6 backend plugin routes, with `InstalledPlugin` carrying the full `manifest: PluginBlockManifest` (not a metadata-only draft) so `hydrate()` can actually register a renderable block
- `registry.ts`'s constructor seed stays strictly builtin-only; `hydrate()` is additive-only and `hydrateInstalledPlugins()` is fail-silent on backend unreachability (D-06 — palette never fully empty), both proven by 4 explicit behavior tests
- `examples.ts` fully renamed to `builtinSnapshot.ts` with zero dangling references; its role shifted from "the seed" to "the D-02 offline-fallback + drift-test subject"
- Two new Wave-0 automated guards: a drift test proving the bundled snapshot never silently diverges from `031_plugins.sql`'s seeded builtin rows (D-02), and a structural test proving every builtin manifest's `origin` is correctly `'builtin'` (PLG-05)

## Task Commits

Each task was committed atomically:

1. **Task 1: plugins.api.ts client + actions.api.ts plugin_id field** - `afbc307` (feat)
2. **Task 2: registry.ts hydrate() + rename examples.ts to builtinSnapshot.ts** - `2d2857e` (test, RED) -> `9e7ed68` (feat, GREEN)
3. **Task 3: Wave-0 tests — builtin snapshot drift guard + origin label structural check** - `296e724` (test)

## Files Created/Modified
- `apps/workspaces/src/lib/api/plugins.api.ts` - `pluginsApi` typed client (listAvailable/listVersions/listInstalls/install/upgrade/uninstall), `InstalledPlugin`/`AvailablePlugin`/`PluginOrigin` types
- `apps/workspaces/src/lib/api/actions.api.ts` - added `plugin_id?: string` to `ActionInvokeRequest`
- `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` - exported `PluginRegistry` class, added `hydrate()` and module-level `hydrateInstalledPlugins()`, constructor seed now imports `BUILTIN_PLUGIN_SNAPSHOT` from `./builtinSnapshot`
- `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.ts` - renamed from `examples.ts`; `EXAMPLE_PLUGINS` -> `BUILTIN_PLUGIN_SNAPSHOT`, header comment updated to describe D-02 offline-fallback role
- `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.test.ts` - renamed smoke-test assertions plus 4 new hydrate()/hydrateInstalledPlugins() behavior tests
- `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.drift.test.ts` - D-02 drift guard vs `database/migrations/031_plugins.sql`
- `apps/workspaces/src/lib/miniProgram/plugins/originLabel.test.ts` - PLG-05 structural origin check
- `apps/workspaces/src/lib/miniProgram/plugins/examples.ts`, `examples.test.ts` - removed (superseded)

## Decisions Made
- `InstalledPlugin` includes the full `manifest: PluginBlockManifest` field per the plan's explicit instruction, diverging from RESEARCH.md's metadata-only draft
- Exported the `PluginRegistry` class (previously module-private) so isolated instances could be constructed in tests without touching the shared `pluginRegistry` singleton
- Test 4 (`hydrateInstalledPlugins()` failure path) monkey-patches `pluginsApi.listInstalls` directly on the plain exported object rather than introducing a mocking library — consistent with this codebase's dependency-free `node:assert` + `tsx` smoke-test convention

## Deviations from Plan

None - plan executed exactly as written, including the TDD RED/GREEN gate sequence for Task 2 (`test(37-06)` commit `2d2857e` before `feat(37-06)` commit `9e7ed68`).

## Issues Encountered

`npx tsx` on this environment does not support top-level `await` (esbuild's cjs output format) — Test 4's async assertions in `builtinSnapshot.test.ts` are wrapped in an `async function main()` invoked without top-level `await`, with `.catch()` routing failures to `process.exit(1)`. Verified this correctly produces a non-zero exit code on assertion failure before finalizing the test file.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

`plugins.api.ts`, `registry.ts`'s `hydrate()`/`hydrateInstalledPlugins()`, and the renamed `builtinSnapshot.ts` are ready for Plan 37-07 (player/builder wiring — calling `hydrateInstalledPlugins()` from `RuntimeProvider`, using `actionsApi`'s new `plugin_id` field in `DynamicBlockView.tsx`) and Plan 37-08 (install management UI, consuming `pluginsApi`'s install/upgrade/uninstall methods). No blockers.

---
*Phase: 37-backend-plugin-registry-install*
*Completed: 2026-07-24*

## Self-Check: PASSED

All created files verified present on disk; `examples.ts`/`examples.test.ts` confirmed removed. All 5 commit hashes (`afbc307`, `2d2857e`, `9e7ed68`, `296e724`, `8c079e1`) verified present in git log.
