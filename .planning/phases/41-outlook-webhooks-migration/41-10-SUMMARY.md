---
phase: 41-outlook-webhooks-migration
plan: 10
subsystem: api
tags: [oauth2, connectors, outlook, bullmq, error-handling, gap-closure]

# Dependency graph
requires:
  - phase: 41-outlook-webhooks-migration
    provides: shared connectors/oauth2.ts helper (Plan 41-05) and connectors.repository.ts (insertLog/setStatus/releaseLock)
provides:
  - oauth2.ts::ensureFreshToken catches refresh failures instead of throwing uncaught, restoring the pre-phase-41 "never throws" contract for getFreshAccessToken/syncCalendar/syncEmails
  - Failed Outlook token refresh now flips the connection to needs_reauth with a logged connection_logs entry, instead of silently returning stale credentials forever
  - email.worker.ts's scheduled sweep logs every rejected per-company sync (previously completely invisible)
affects: [42-gmail-connector]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "OAuth2 refresh-failure catch block mirrors connectors.service.ts's own D-10 catch pattern (insertLog -> setStatus -> return null), reusable by any future OAuth2 connector (Gmail, Phase 42)"
    - "Worker sweep logic extracted into a standalone exported async function (runEmailSyncSweep) for direct node:test testability without a real BullMQ Worker/Redis connection, mirroring telematics.worker.ts's fetchActiveIntegrations/extractApiKey convention"

key-files:
  created:
    - apps/api/src/workers/email.worker.test.ts
  modified:
    - apps/api/src/domains/connectors/oauth2.ts
    - apps/api/src/domains/connectors/oauth2.test.ts
    - apps/api/src/workers/email.worker.ts

key-decisions:
  - "Fixed the refresh-failure contract inside connectors/oauth2.ts::ensureFreshToken itself (not outlook.service.ts) per 41-VERIFICATION.md's own recommendation, so every future OAuth2 connector inherits the fix for free"
  - "No change made to outlook.service.ts — its wrapper already treats a null return as 'keep the existing, possibly-stale creds', which is exactly the restored pre-phase-41 contract"
  - "email.worker.ts's Worker processor callback now delegates to an exported runEmailSyncSweep() function rather than duplicating sweep logic inline, enabling direct unit testing"

patterns-established:
  - "Shared OAuth2 connectors: a failed refresh always logs a connection_logs(kind:'refresh', status:'failed') entry and flips the connection to needs_reauth before returning null; callers never see the failure as a thrown exception"

requirements-completed: [CMIG-01]

# Metrics
duration: 25min
completed: 2026-07-30
---

# Phase 41 Plan 10: Outlook Webhooks Migration Gap Closure (CR-03) Summary

**oauth2.ts's ensureFreshToken now catches refresh failures (logs to connection_logs, flips status to needs_reauth, returns null) instead of throwing uncaught, and email.worker.ts's scheduled sweep logs every rejected per-company sync instead of swallowing it silently.**

## Performance

- **Duration:** 25 min
- **Tasks:** 2 completed
- **Files modified:** 4 (1 created, 3 modified)

## Accomplishments
- Restored Outlook's pre-phase-41 "never throws" contract for `getFreshAccessToken`/`syncCalendar`/`syncEmails` by adding a `catch` clause to `oauth2.ts::ensureFreshToken` that mirrors `connectors.service.ts`'s existing D-10 pattern (`insertLog` -> `setStatus('needs_reauth')` -> `releaseLock` via unchanged `finally` -> return `null`)
- Added real operational visibility that did not exist pre-phase-41: a failed refresh now produces a `connection_logs` entry and flips `connections.status` to `needs_reauth`, instead of silently returning stale credentials forever
- Extracted `email.worker.ts`'s Worker processor body into an exported `runEmailSyncSweep()` function and made it inspect every `Promise.allSettled` result, logging rejected per-company syncs via `console.error` with the company id and failure reason

## Task Commits

Each task was committed atomically:

1. **Task 1: oauth2.ts::ensureFreshToken catches refresh failures instead of throwing uncaught** - `ffd4b6b` (feat, tdd)
2. **Task 2: email.worker.ts logs rejected per-company syncs instead of swallowing them silently** - `dcceb6f` (feat, tdd)

_Note: both tasks were TDD tasks; tests were authored alongside the implementation change in the same commit per the plan's `<behavior>`/`<action>` structure (matching this codebase's existing `oauth2.test.ts`/`telematics.worker.test.ts` co-located test conventions), then verified green before committing._

## Files Created/Modified
- `apps/api/src/domains/connectors/oauth2.ts` - `ensureFreshToken`'s refresh-fetch block gained a `catch` clause between the existing `try` and `finally`: on `!res.ok`, logs a `connection_logs` entry (`kind:'refresh', status:'failed'`), flips the connection to `needs_reauth` via `setStatus`, and returns `null` instead of letting the `AppError(502, ...)` propagate uncaught
- `apps/api/src/domains/connectors/oauth2.test.ts` - 2 new tests: failed-refresh logs/flips-status/releases-lock/resolves-null (with explicit call-order assertion `['claim', 'fetch', 'insertLog', 'setStatus', 'release']`), and failed-refresh never invokes the `onRefreshed` callback
- `apps/api/src/workers/email.worker.ts` - Sweep logic extracted into exported `runEmailSyncSweep()`; every `Promise.allSettled` result is now inspected and rejected syncs are logged via `console.error('[EmailSync] Sync failed for company ${companyId}:', ...)`; `startEmailWorker`'s processor now calls `runEmailSyncSweep()` instead of duplicating the logic inline
- `apps/api/src/workers/email.worker.test.ts` (new) - 3 tests: rejected-sync logging (company id + reason, exactly once, never throws), no-error-on-all-resolved, and empty-mailboxes early return (no `syncEmails` calls)

## Decisions Made
- Followed the plan's explicit preference: fix lives in `connectors/oauth2.ts` (shared helper), not `outlook.service.ts`, so Gmail (Phase 42) and any future OAuth2 connector inherit the same safe-refresh contract automatically
- Left `exchangeCode`'s `AppError(502, ...)` throw on token-exchange failure untouched — it is the initial-connect flow with a different contract than the background-refresh "never throws" contract this plan restores

## Deviations from Plan

None - plan executed exactly as written. Two minor TypeScript strict-mode fixes were needed in the new `oauth2.test.ts` assertions (non-null assertions on `mock.calls[0]` and `.arguments[0]`, required by the project's `strict: true` tsconfig) — mechanical test-file syntax adjustments, not a change in test behavior or coverage; included in the Task 1 commit.

## Issues Encountered
- The worktree's git branch (`worktree-agent-a3254f6f7fb821ac3`) was found pointed at a stale commit (`c6b5cd9`, 537 commits behind `main`, zero unique commits of its own) at spawn time — Phase 41 planning docs and the `41-10-PLAN.md` file did not exist on that stale ref. Per the executor's mandatory worktree-branch-check setup step, confirmed the branch had no unique commits ahead of `main` (safe to reset) and ran `git reset --hard main` before beginning any work, bringing the worktree to `main`'s current tip (`1cf5e8f`) where the plan and all referenced source files exist.
- `node_modules` was absent in this worktree (not shared across worktrees, gitignored) — ran `npm install` at the worktree root before tests could execute.

## Next Phase Readiness
- CR-03 (41-VERIFICATION.md Truth 5, BLOCKER) is closed: `ensureFreshToken` never throws on a refresh failure, a `needs_reauth` status flip + `connection_logs` entry now provide operational visibility, and `email.worker.ts`'s sweep logs every rejected sync
- Requirement CMIG-01 is satisfied by this plan alongside prior Phase 41 plans (Outlook migrated onto the shared connector lifecycle with `connectors/oauth2.ts`)
- Phase 41 gap-closure plans 41-08/41-09/41-10 are all that remained per STATE.md's "Operator Next Steps" — re-verification of Phase 41 (via `/gsd:execute-phase 41 --gaps-only` completion) should follow before proceeding to Phase 42 (Gmail Connector)

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-30*

## Self-Check: PASSED

All created/modified files exist on disk and both task commit hashes (`ffd4b6b`, `dcceb6f`) are present in git history.
