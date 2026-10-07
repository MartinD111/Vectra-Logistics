---
phase: 01-correctness-persistence-ai-access-baseline
plan: 02
subsystem: ai
tags: [ai, express, authorization, react-query]

# Dependency graph
requires: []
provides:
  - Authenticated same-company access to sanitized AI capability metadata
  - HTTP regression coverage for secret redaction and admin-only config writes
affects: [AI Mini Programs, Phase 4 AI Copilot]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Public AI config is an explicit allowlist mapped by the service layer.
    - Reads use authenticated company scope; configuration writes retain the admin role guard.

key-files:
  created: [apps/api/src/domains/ai/ai.routes.test.ts]
  modified: [apps/api/src/domains/ai/ai.routes.ts]

key-decisions:
  - "The existing sanitized frontend type and cloud/local completion paths already met Task 2, so no frontend code change was needed."

requirements-completed: [STAB-03]

# Metrics
duration: 7 min
completed: 2026-10-07
---

# Phase 01 Plan 02: AI Capability Access Baseline Summary

**Authenticated workspace members can read company-scoped AI capabilities while API key material remains behind the admin-only write boundary.**

## Performance

- **Duration:** 7 min
- **Started:** 2026-10-07T21:04:00Z
- **Completed:** 2026-10-07T21:11:05Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments

- Kept `GET /ai/config` available to any authenticated company member; `requireCompany()` derives scope from the authenticated user and the service returns `AiConfigPublic`.
- Extended the HTTP regression test to prove unauthenticated and company-less denial, dispatcher read access, exact redacted response keys, company-scoped lookup, dispatcher write denial, and admin write success.
- Verified the existing frontend consumes only `AiConfigPublic` and preserves cloud API proxy versus browser-direct local completion routing.

## Task Commits

1. **Task 1: Enforce the AI config route and secret boundary** - `44bb410` (`fix`)
2. **Task 2: Preserve safe frontend AI capability and provider routing** - No code commit; the existing implementation already met the acceptance criteria.

## Files Created/Modified

- `apps/api/src/domains/ai/ai.routes.ts` - Removes the admin guard from authenticated capability reads while retaining it on configuration writes.
- `apps/api/src/domains/ai/ai.routes.test.ts` - Covers authorization, company scoping, exact public keys, secret absence, and allowed admin writes.

## Decisions Made

- Reused the existing company-scoped repository lookup and `AiConfigPublic` mapping; no controller or service changes were needed.
- Kept existing frontend API/hook behavior unchanged for this plan. Pre-existing timeout/cancellation WIP in those files is deferred Phase 4 scope and remains unstaged.

## Deviations from Plan

None - plan executed as written.

## Issues Encountered

- The prescribed npm API test wrapper also launches the entire API suite. It emitted unrelated database-backed auth and shipment access/chat failures, so the broad run was stopped. The equivalent focused command, `node --require ts-node/register --test src/domains/ai/ai.routes.test.ts`, passed.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

STAB-03 is complete and verified. No blocker remains for the other Phase 1 plans.

## Self-Check: PASSED

- Task commit `44bb410` exists; the route and regression-test files are present.
- Focused AI route test and `npm run typecheck:web` both pass.

---
*Phase: 01-correctness-persistence-ai-access-baseline*
*Completed: 2026-10-07*
