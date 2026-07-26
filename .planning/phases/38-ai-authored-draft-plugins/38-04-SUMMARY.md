---
phase: 38-ai-authored-draft-plugins
plan: 04
subsystem: ui
tags: [mini-programs, plugins, ai-authoring, prompt-engineering, json-parsing]

# Dependency graph
requires:
  - phase: 36-mini-program-durable-actions
    provides: "IMPLEMENTED_DURABLE_ACTION_KINDS closed vocabulary and PluginBlockManifest/validateManifest() in manifest.ts"
provides:
  - "buildAuthoringSystemPrompt(datasetColumns): string — AI plugin-authoring system prompt"
  - "parseGeneratedManifest(raw): { ok, manifest?, error? } — tolerant JSON extraction/parse for AI responses"
affects: [38-05-ai-authoring-ui, plugins, mini-programs]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Extract pure functions ahead of component wiring (mirrors generator.ts and durableAction.ts) — AI-authoring flows get a testable prompt-builder + parser module before any UI wiring lands"
    - "Closed vocabularies interpolated from their single source of truth (IMPLEMENTED_DURABLE_ACTION_KINDS) rather than hand-duplicated into prompt text, preventing prompt/enforcement drift"
    - "AI response parsing stops at JSON-syntax validity; structural/security validation is always delegated to the pre-existing validateManifest() rather than reimplemented"

key-files:
  created:
    - apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.ts
    - apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts
  modified: []

key-decisions:
  - "Copied extractJsonObject() verbatim from generator.ts into aiGenerator.ts (small, self-contained, no cross-file dependency worth introducing) rather than extracting a shared helper module"
  - "FieldSpecType/UiNode vocabularies are hand-written descriptive text in the prompt (manifest.ts does not export them as string arrays) — validateManifest() remains the real enforcement backstop for any prompt/vocabulary drift, noted in a code comment"
  - "parseGeneratedManifest() deliberately stops after JSON.parse — no block/manifest rebuilding — leaving validateManifest() as the single, unduplicated structural-validation path (D-05/AIP-01)"

patterns-established:
  - "AI-authoring prompt builders interpolate closed vocabularies from their real TypeScript source (`[...SET].join(', ')`) instead of ever hand-typing enum values into prompt text"

requirements-completed: [AIP-01]

# Metrics
duration: 18min
completed: 2026-07-26
---

# Phase 38 Plan 04: AI Plugin-Authoring Prompt + Parser Summary

**buildAuthoringSystemPrompt()/parseGeneratedManifest() pure-function module for AI-authored plugin manifests, mirroring generator.ts's whole-program-generation pattern and delegating all structural validation to the existing validateManifest().**

## Performance

- **Duration:** 18 min
- **Started:** 2026-07-26T14:05:00Z
- **Completed:** 2026-07-26T14:23:00Z
- **Tasks:** 1 (TDD: RED → GREEN)
- **Files modified:** 2 (both created)

## Accomplishments
- `buildAuthoringSystemPrompt(datasetColumns)` builds a full authoring system prompt: manifest JSON shape, closed FieldSpec/UiNode vocabulary description, and the closed durable-action-kind list interpolated directly from `IMPLEMENTED_DURABLE_ACTION_KINDS` (never hand-typed, so it can't silently drift from `validateManifest()`'s real enforcement)
- Dataset column names (D-03) are appended as an additive context line only when the array is non-empty
- `parseGeneratedManifest(raw)` tolerantly extracts a JSON object from a raw AI response (handles markdown code fences and stray prose via the same `extractJsonObject()` algorithm as `generator.ts`) and reports malformed/non-JSON responses through a unified `{ ok, error }` shape (D-05/D-07), without attempting any structural manifest validation itself

## Task Commits

Each task was committed atomically (TDD RED → GREEN):

1. **Task 1 (RED): failing tests for prompt builder + parser** - `ac3106f` (test)
2. **Task 1 (GREEN): implement buildAuthoringSystemPrompt() + parseGeneratedManifest()** - `f26578b` (feat)

**Plan metadata:** (this commit, docs: complete plan)

## Files Created/Modified
- `apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.ts` - `buildAuthoringSystemPrompt()` and `parseGeneratedManifest()` pure functions
- `apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts` - node:assert smoke tests (6 behaviors), mirrors `manifest.test.ts`/`durableAction.test.ts` convention

## Decisions Made
- Copied `extractJsonObject()` verbatim from `generator.ts` rather than factoring out a shared helper — plan explicitly called for this to avoid a cross-file dependency for a small self-contained function
- `parseGeneratedManifest()`'s return type intentionally omits any `validateManifest` import/call (verified via grep in the acceptance criteria and the test suite) — the caller (Plan 38-05) is responsible for running the parsed value through the real validator

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed two test-only bugs discovered during the RED→GREEN cycle**
- **Found during:** Task 1, after implementing `aiGenerator.ts` and re-running the tests (first GREEN attempt)
- **Issue:** (a) The Test 1 regex `/action\.[a-zA-Z.]+/g` greedily captured the trailing sentence period after `action.workflow.run` in the prompt's prose ("...one of: ...action.workflow.run.`"), producing a false failure. (b) Test 6's blanket `/validateManifest/` string check also matched this file's own explanatory code comments (which reference `validateManifest()` by name, as the plan's task description explicitly asks for), not just an actual import/call.
- **Fix:** (a) Tightened the regex to `/action\.[a-zA-Z]+(?:\.[a-zA-Z]+)*/g` so it stops at a trailing bare period. (b) Narrowed the check to `/\bimport\b[^;]*validateManifest/` so it only fails on an actual import statement, matching the acceptance criteria's literal wording ("grep confirms no import of it in this file").
- **Files modified:** `apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts` (part of the same RED commit's follow-up edits, folded into the GREEN commit's test file)
- **Verification:** `npx tsx apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts` passes all 6 behaviors; `npm --prefix apps/workspaces run build` exits 0
- **Committed in:** `f26578b` (Task 1 GREEN commit, which included the corrected test file)

---

**Total deviations:** 1 auto-fixed (test-bug fixes only; no implementation-code deviations)
**Impact on plan:** No scope creep — both fixes were to the test assertions I wrote, not to the plan's required behavior. `aiGenerator.ts` was implemented exactly per the plan's `<action>` spec.

## Issues Encountered
- This worktree's branch had diverged from `main` before the Phase 38 planning commits (`c165728`..`e7b1e50`) landed, so `.planning/phases/38-ai-authored-draft-plugins/` was initially missing. Resolved by merging `main` into the worktree branch (`chore: merge main to pick up phase 38 planning docs`) before starting task execution — this pulled in the plan file plus unrelated upstream work (Phase 35-37 domains) already merged to `main`, with no conflicts.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- `buildAuthoringSystemPrompt()` and `parseGeneratedManifest()` are ready for Plan 38-05 to wire into the authoring UI component alongside the existing `useAiComplete()` hook and `validateManifest()`
- No blockers

---
*Phase: 38-ai-authored-draft-plugins*
*Completed: 2026-07-26*

## Self-Check: PASSED

- FOUND: apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.ts
- FOUND: apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts
- FOUND: .planning/phases/38-ai-authored-draft-plugins/38-04-SUMMARY.md
- FOUND commit: ac3106f (test)
- FOUND commit: f26578b (feat)
- FOUND commit: 3e97f11 (docs)
