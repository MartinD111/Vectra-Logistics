---
phase: 38-ai-authored-draft-plugins
plan: 05
subsystem: ui
tags: [react, mini-programs, plugins, ai-authoring, react-query]

# Dependency graph
requires:
  - phase: 38-ai-authored-draft-plugins
    plan: 02
    provides: "plugins.service.ts::authorAndInstall() write path, POST /author route, D-13 409 race-safety net"
  - phase: 38-ai-authored-draft-plugins
    plan: 03
    provides: "pluginsApi.author(), useAuthorPlugin(), suggestUniquePluginId()"
  - phase: 38-ai-authored-draft-plugins
    plan: 04
    provides: "buildAuthoringSystemPrompt(), parseGeneratedManifest()"
provides:
  - "AiPluginAuthoring.tsx — generate -> validate -> preview/edit-id -> save modal, reachable from the mini-program builder palette"
  - "authorSave.ts — buildAuthorPayload()/classifySaveError()/nextIdAfterCollision()/MAX_COLLISION_RETRIES pure functions for the D-13 transparent collision-retry loop"
affects: [38-06, 38-07]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Small pure Save-flow module (authorSave.ts) + its own npx tsx test file, mirroring aiGenerator.ts/idSuffix.ts's established convention"
    - "Unified JSON-parse-failure/validateManifest-failure error UI: both set the same `errors: string[]` state and render through the same JSX branch (D-05/D-07)"
    - "Transparent id-collision retry: a 409 from POST /author never reaches the user as an error on an ordinary Save attempt — classifySaveError()/nextIdAfterCollision() drive a capped recursive retry that silently updates the pluginId field"

key-files:
  created:
    - apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx
    - apps/workspaces/src/lib/miniProgram/plugins/authorSave.ts
    - apps/workspaces/src/lib/miniProgram/plugins/authorSave.test.ts
  modified:
    - apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx

key-decisions:
  - "Regenerate failures (from the preview step) fall back to the edit step so the unified error-list UI branch is always the one place errors are visible, regardless of whether the AI call was the initial Generate or a Regenerate from preview — not explicitly spelled out in the plan's action block, but required by D-05/D-07's 'one rendering branch' guarantee once Regenerate is considered"
  - "attemptSave()'s recursive collision-retry loop is implemented exactly as the plan's action block pseudo-code specifies (closure-captured `triedIds` state, not a freshly-threaded local accumulator) — termination is still guaranteed by MAX_COLLISION_RETRIES and nextIdAfterCollision()'s per-call exclusion of the current id, proven independently by authorSave.test.ts's Test 7"

requirements-completed: [AIP-01, AIP-02]

# Metrics
duration: ~55min (includes npm install — this worktree had no node_modules)
completed: 2026-07-26
---

# Phase 38 Plan 05: AI Plugin Authoring UI Summary

**`AiPluginAuthoring.tsx` — a self-contained "Generate with AI" modal wiring `useAiComplete()` + `parseGeneratedManifest()` + the unmodified `validateManifest()` + `useAuthorPlugin()` into a generate -> validate -> preview/edit-id -> save flow, reachable unconditionally from `MiniProgramBuilder.tsx`'s existing palette, with a tested `authorSave.ts` pure module guaranteeing id-collision Saves never surface as user-facing errors (D-13).**

## Performance

- **Duration:** ~55 min (includes `npm install` — this worktree had no `node_modules` at all)
- **Started:** 2026-07-26T14:00:00Z (approx)
- **Completed:** 2026-07-26T14:58:31Z
- **Tasks:** 2 completed
- **Files modified:** 4 (3 created, 1 modified)

## Accomplishments

- `authorSave.ts`: `buildAuthorPayload()` (forces `manifest.id`/`manifest.version` to the current `pluginId`/`'1.0.0'`, defense-in-depth mirror of the backend's own overwrite), `classifySaveError()` (409 -> `'collision'`, everything else -> `'other'`), `nextIdAfterCollision()` (reuses Plan 38-03's `suggestUniquePluginId()`), `MAX_COLLISION_RETRIES = 20` — a pure module with its own `npx tsx` test file, 7 behaviors covered, all passing.
- `AiPluginAuthoring.tsx`: a self-contained trigger button + modal mirroring `AiGeneratePanel.tsx`'s exact shell/overlay pattern. Generates via `useAiComplete()` (never a raw `/api/v1/ai/complete` fetch, so local-provider on-prem companies work correctly), parses via `parseGeneratedManifest()`, validates the parsed output through the exact same `validateManifest()` a human-authored manifest uses, and unifies both failure modes into one `errors: string[]` state rendered through one JSX branch. On a valid manifest, fetches `pluginsApi.listAvailable()` to seed an editable, collision-avoided `pluginId` suggestion and moves to a preview step (title/description/group, editable id input, a durable-action capability notice when `manifest.durableAction` is present). Save calls `authorSave.ts`'s helpers through a capped recursive `attemptSave()` — an id collision silently re-suffixes and retries, visible only as the id field updating, never as a blocking error. On success, hydrates `pluginRegistry` from the server-echoed manifest (`response.install.manifest`), so the new plugin appears in the palette immediately without a page reload.
- Wired `<AiPluginAuthoring />` into `MiniProgramBuilder.tsx`'s "Add block" palette, placed as a sibling of (not nested inside) the `plugins.length > 0` conditional block, so it's reachable even when a company has zero installed plugins — a 4-line diff touching nothing else in the file.

## Task Commits

Each task was committed atomically:

1. **Task 1: Build AiPluginAuthoring.tsx (TDD: RED -> GREEN)**
   - RED (test): `3304943` — `authorSave.test.ts` written first, confirmed failing (`Cannot find module './authorSave'`) before any implementation existed
   - GREEN (feat): `a79d7d7` — `authorSave.ts` + `AiPluginAuthoring.tsx` implemented; all 7 `authorSave.test.ts` behaviors pass; `npm --prefix apps/workspaces run build` exits 0
   - No REFACTOR commit needed — GREEN implementation was clean on first pass.
2. **Task 2: Wire the entry point into MiniProgramBuilder.tsx's palette (D-01)** - `e047620` (feat)

## Files Created/Modified

- `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx` - The generate -> validate -> preview/edit-id -> save modal
- `apps/workspaces/src/lib/miniProgram/plugins/authorSave.ts` - Pure Save-flow helper module (payload building, error classification, collision-retry id computation)
- `apps/workspaces/src/lib/miniProgram/plugins/authorSave.test.ts` - `npx tsx` + `node:assert` smoke test, 7 behaviors
- `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx` - Added the `AiPluginAuthoring` import + render inside the palette `<details>` block

## Decisions Made

- Regenerate (triggered from the preview step) falls back to `step: 'edit'` on any failure (parse failure, validation failure, or thrown error), so the single unified error-list UI branch is always where errors surface — the plan's Behavior 3/4 describe this for the initial Generate click (already on the edit step), but Behavior 6 (Regenerate) implies re-running the same generate logic from the preview step, so a failure there needed an explicit path back to the visible error UI rather than failing silently behind the preview.
- `attemptSave()`'s recursive retry loop follows the plan's action-block pseudo-code verbatim, including its closure-captured (not per-call-threaded) `triedIds` state read. `authorSave.test.ts`'s Test 7 independently proves `nextIdAfterCollision()` always makes forward progress and never repeats across `MAX_COLLISION_RETRIES` sequential calls even when `triedIds` is properly accumulated, so the termination guarantee holds regardless of the React closure timing nuance.

## Deviations from Plan

None - plan executed exactly as written, including its literal `attemptSave()` pseudo-code. The Regenerate-failure step-fallback (see Decisions Made) is a direct, uncontroversial application of D-05/D-07's "single error UI branch" truth once Regenerate is considered as an entry point, not a scope change.

## Issues Encountered

- This worktree had no `node_modules` installed at all (fresh checkout, unlike Plan 38-02/38-03's "stale base" issue). Ran `npm install` at the monorepo root before any test/build command — a routine dependency restoration from the existing `package-lock.json`, not a new/unverified package (Plan 38-02's Summary documents the identical prerequisite).
- Worktree branch was fast-forwarded via `git merge main --ff-only` at the start of this session (per the parallel_execution instructions) — brought in the Phase 38 planning docs and Plans 38-01 through 38-04's merged work with zero conflicts.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- `AiPluginAuthoring.tsx` and `authorSave.ts` are ready; the "Generate with AI" entry point is live in the builder palette for any company with an AI provider configured.
- Plan 38-06 (grant-capabilities UI) can proceed independently — `AiPluginAuthoring.tsx` never calls `grantCapabilities()` itself (AI-authored plugins are always zero-grant per D-09/AIP-03, by design); the grant flow is a separate, later admin action on the resulting install.
- No blockers identified.

---
*Phase: 38-ai-authored-draft-plugins*
*Completed: 2026-07-26*

## Self-Check: PASSED

- FOUND: apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx
- FOUND: apps/workspaces/src/lib/miniProgram/plugins/authorSave.ts
- FOUND: apps/workspaces/src/lib/miniProgram/plugins/authorSave.test.ts
- FOUND: .planning/phases/38-ai-authored-draft-plugins/38-05-SUMMARY.md
- FOUND commit: 3304943 (test, RED)
- FOUND commit: a79d7d7 (feat, GREEN)
- FOUND commit: e047620 (feat, Task 2)
