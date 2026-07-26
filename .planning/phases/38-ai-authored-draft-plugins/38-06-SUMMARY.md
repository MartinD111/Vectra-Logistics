---
phase: 38-ai-authored-draft-plugins
plan: 06
subsystem: frontend
tags: [react, react-query, plugins, capability-consent, ui]

# Dependency graph
requires:
  - phase: 38-ai-authored-draft-plugins
    plan: 02
    provides: "plugins.service.ts::grantCapabilities() — server-derived capability-consent write path"
  - phase: 38-ai-authored-draft-plugins
    plan: 03
    provides: "pluginsApi.grantCapabilities()/useGrantCapabilities() hook, corrected flattenInstallDetail() mapping"
provides:
  - "needsGrantCapabilities() pure eligibility function (apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.ts)"
  - "Grant-capabilities button + confirm panel wired into InstalledPluginsCard.tsx"
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "needsGrantCapabilities() mirrors manifest.ts's plugins/*.ts dependency-free pure-function convention, structurally typed (no import of InstalledPlugin) so the call site's real type satisfies it"
    - "Grant-capabilities confirm panel copies the existing confirmUpgrade panel's exact JSX shape (amber box, action-kind <ul>, Confirm/Cancel buttons) rather than introducing a new visual pattern"

key-files:
  created:
    - apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.ts
    - apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.test.ts
  modified:
    - apps/workspaces/src/components/settings/InstalledPluginsCard.tsx

key-decisions:
  - "Grant-capabilities affordance goes straight to a confirm panel on the first click (no two-attempt probe like onUpgradeClick) because needsGrantCapabilities() already fully determines eligibility and the exact action-kind list ahead of any network call — there is no ambiguous 'did the set change' question to resolve first"
  - "needsGrantCapabilities() takes a loosely-typed structural parameter, not InstalledPlugin directly, keeping the file import-free per this codebase's plugins/*.ts pure-utility convention"

patterns-established:
  - "needsGrantCapabilities()'s origin === 'ai' scoping is the only place a Plan-38-02 zero-grant-by-default install can be recovered from via UI — non-AI origins never show this affordance since their grants are always confirmed at install/upgrade time"

requirements-completed: [AIP-03]

# Metrics
duration: ~20min
completed: 2026-07-26
---

# Phase 38 Plan 06: Grant-Capabilities Human-Consent UI Summary

**Admin-only "Grant capabilities" button + confirm panel on `InstalledPluginsCard.tsx`, shown only for AI-authored installs with a declared-but-ungranted durable action, reusing the existing Upgrade flow's exact two-step consent pattern and writing grants via `useGrantCapabilities()`.**

## Performance

- **Duration:** ~20 min
- **Started:** 2026-07-26T14:35:00Z (approx)
- **Completed:** 2026-07-26T14:55:06Z
- **Tasks:** 2 completed
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments

- Implemented `needsGrantCapabilities()` on `grantEligibility.ts`: a pure, dependency-free eligibility check scoped to `origin === 'ai'` with a declared (`manifest.durableAction`) but not-fully-granted action kind — the only condition Plan 38-02's `authorAndInstall()` zero-grant-by-default guarantee (D-09) can ever produce.
- Added `grantEligibility.test.ts` covering all 5 specified behaviors (ungranted declared action, fully granted, no durableAction, non-AI origins excluded even with an ungranted declared action, mismatched/partial grant coverage still counts as needing granting).
- Wired the "Grant capabilities" button and confirm panel into `InstalledPluginsCard.tsx`, mirroring the existing `confirmUpgrade` state/panel pattern exactly: button appears only when `needsGrantCapabilities(install)` is true, click opens a confirm panel listing the declared action kind(s), explicit second click calls `useGrantCapabilities().mutate(installId)`.
- The whole affordance inherits the card's existing top-level `if (!isAdmin) return null;` gate — no new admin check was added or needed.
- Grant success invalidates the shared `useListInstalls()` query (already wired in `useGrantCapabilities()` from Plan 38-03), so the card refreshes without a page reload or manual state sync.

## Task Commits

Each task was committed atomically:

1. **Task 1: needsGrantCapabilities() pure eligibility function** - `c1d3e79` (test, RED) → `f17bdaf` (feat, GREEN)
2. **Task 2: Wire the Grant-capabilities affordance into InstalledPluginsCard.tsx** - `8a726e7` (feat)

_Task 1 was TDD (`tdd="true"`): the test file was written and confirmed to fail with `Cannot find module './grantEligibility'` (implementation temporarily removed) before the implementation was restored and confirmed passing — genuine RED before GREEN, not a retroactive test. No refactor commit needed — GREEN implementation was already clean on first pass._

## Files Created/Modified

- `apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.ts` - New `needsGrantCapabilities()` pure function
- `apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.test.ts` - New smoke test (`npx tsx`, plain `node:assert`), mirrors `manifest.test.ts`'s numbered-block convention
- `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` - Added `useGrantCapabilities()` hook usage, `confirmGrant`/`grantError` state, `onGrantClick`/`onConfirmGrant` handlers, the Grant-capabilities button (violet tone, `ShieldCheck` icon), its confirm panel, and a `grantError` render block

## Decisions Made

- The Grant-capabilities click goes straight to a confirm panel (single-click-to-open, not `onUpgradeClick`'s two-attempt "try, catch re-confirm signal, then show panel" dance) — since `needsGrantCapabilities()` already establishes eligibility and the exact declared action-kind list client-side, there's nothing ambiguous to probe via a first network attempt.
- `needsGrantCapabilities()` accepts a structurally-typed parameter rather than importing `InstalledPlugin` from `plugins.api.ts`, keeping the file at zero imports (verified via `grep -n "^import"` returning no matches) per this codebase's `plugins/*.ts` pure-utility convention (e.g. `manifest.ts`, `idSuffix.ts`).

## Deviations from Plan

None - plan executed exactly as written. One environment-setup step was required but is not a plan deviation: this worktree branch started behind `main` with zero unique commits (same class of issue documented in Plans 38-01/38-02/38-03's Summaries). Resolved with a safe `git merge main --ff-only` before any task work began.

## Issues Encountered

None beyond the stale-worktree-base issue noted above, resolved identically to prior plans in this phase.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- AIP-03's human-consent UI is complete: an admin can now recover any AI-authored install stuck in Plan 38-02's zero-grant state, using the same confirm pattern as every other capability-affecting action in this card.
- No blockers identified for downstream plans (38-07).

---
*Phase: 38-ai-authored-draft-plugins*
*Completed: 2026-07-26*

## Self-Check: PASSED

All 3 created/modified source files and the SUMMARY.md verified present on disk; all 3 task/commit hashes (c1d3e79, f17bdaf, 8a726e7) verified present in git log.
