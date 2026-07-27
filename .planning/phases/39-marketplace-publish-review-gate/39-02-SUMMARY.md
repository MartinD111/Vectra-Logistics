---
phase: 39-marketplace-publish-review-gate
plan: 02
subsystem: auth
tags: [express-middleware, node-test, marketplace-reviewer, allowlist, tdd]

# Dependency graph
requires: []
provides:
  - "requireMarketplaceReviewer(ctx): Promise<string> — DB-resolved, allow-listed reviewer identity check, fails closed on misconfiguration"
  - "requireMarketplaceReviewerMw — Express middleware wrapper for router.get/post gating"
  - "getReviewerAllowlist() — lazy MARKETPLACE_REVIEWERS env parser, exported for symmetry with Plan 39-06's queue/export routes"
affects: [39-05, 39-06]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Cross-tenant authorization check kept fully separate from capabilityService (which only reasons about ctx.companyId-scoped roles) — D-01"
    - "Lazy process.env read inside function body (never module scope), matching cors.ts's getAllowedOrigins() convention, so the module is dotenv-safe to import in tests"

key-files:
  created:
    - apps/api/src/core/auth/marketplaceReviewer.ts
    - apps/api/src/core/auth/marketplaceReviewer.test.ts
  modified: []

key-decisions:
  - "Reviewer identity is resolved via SELECT email FROM users WHERE id = $1 keyed on the JWT-authenticated ctx.user.id, never a client-supplied field, since RequestUser/the JWT payload carries no email today"
  - "Empty/unset MARKETPLACE_REVIEWERS allow-list checked and rejected (403) BEFORE any db.query call — fail closed, not open"
  - "requireMarketplaceReviewer returns the resolved lowercase email (not void) so Plan 39-05's service layer can persist it as reviewed_by_email without a second DB round-trip"

patterns-established:
  - "Cross-tenant allow-list auth checks live in core/auth/ as standalone async functions + a thin Express middleware wrapper, not as a CapabilityName"

requirements-completed: [MKT-02]

# Metrics
duration: 12min
completed: 2026-07-27
---

# Phase 39 Plan 02: Marketplace Reviewer Allow-List Check Summary

**Env-configured, case-insensitive MARKETPLACE_REVIEWERS email allow-list checked against a DB-resolved (never client-supplied) identity, failing closed on misconfiguration.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-07-27T00:00:00Z (approx, worktree session)
- **Completed:** 2026-07-27
- **Tasks:** 1 (TDD: RED + GREEN)
- **Files modified:** 2 (both created)

## Accomplishments
- `requireMarketplaceReviewer(ctx)` resolves the caller's email via `SELECT email FROM users WHERE id = $1` on `ctx.user.id`, never trusting a client-supplied claim
- Fails closed (403) on an empty/unset `MARKETPLACE_REVIEWERS` allow-list, verified to never call `db.query` in that path
- `requireMarketplaceReviewerMw` Express middleware wrapper ready for Plan 39-06 to wire onto the 5 reviewer-only routes (queue, approve, reject, revoke, export)
- 9/9 unit tests pass; `getReviewerAllowlist` exported for route-layer reuse

## Task Commits

Each task was committed atomically (TDD RED → GREEN):

1. **Task 1 (RED): add failing test for marketplace reviewer allow-list check** - `2c01cfb` (test)
2. **Task 1 (GREEN): implement requireMarketplaceReviewer + requireMarketplaceReviewerMw** - `cd5a4f3` (feat)

## Files Created/Modified
- `apps/api/src/core/auth/marketplaceReviewer.ts` - `getReviewerAllowlist()`, `requireMarketplaceReviewer(ctx)`, `requireMarketplaceReviewerMw`
- `apps/api/src/core/auth/marketplaceReviewer.test.ts` - 9 `node:test` cases covering allow-list parsing, 401/403 fail-closed paths, case-insensitive match, exact SQL/params shape, and middleware `next()`/`next(error)` behavior

## Decisions Made
- Followed the plan's exact interface contract (lazy env read, DB-lookup-only identity, fail-closed-before-query ordering, lowercase-normalized return value) with no deviations from the specified shape.

## Deviations from Plan

None - plan executed exactly as written. One minor TypeScript strictness fix was needed in the test file itself (a `.arguments as [string, unknown[]]` cast on the `db.query` mock's overloaded signature needed an intermediate `as unknown` per `error TS2352`) — this is test-file-only, does not affect the implementation or its behavior, and is not a deviation from plan behavior, just a compile-time cast adjustment.

## Issues Encountered

**Worktree lacks its own `node_modules`.** This worktree checkout has no `node_modules` installed (dependencies aren't checked into git and no `npm install` had been run here). Tests were run successfully by pointing `node --require` at the main checkout's `apps/api/node_modules/ts-node/register` (root `node_modules` provides `express`/`pg`/`typescript` via hoisting for everything this plan's files touch). A full `tsc --noEmit` type-check of the whole `apps/api` package showed 2 pre-existing errors in an unrelated file (`src/core/db/redis.ts`, missing `redis` type declarations) — root-caused to the same missing-`node_modules` gap (the `redis` package is installed locally in the main checkout's `apps/api/node_modules`, not hoisted to root, so it isn't visible from the worktree's resolution path at all). This file was not touched by this plan and the errors are out of scope per the deviation-rules scope boundary (pre-existing, unrelated file). No errors were reported against `marketplaceReviewer.ts` or `marketplaceReviewer.test.ts`.

## User Setup Required

None - no external service configuration required. Operators will need to set `MARKETPLACE_REVIEWERS` (comma-separated emails) in the deployment environment before Plan 39-06's reviewer routes go live, but that is a runtime configuration step for a later plan, not a setup requirement for this plan's code.

## Next Phase Readiness
- `requireMarketplaceReviewer` / `requireMarketplaceReviewerMw` are ready for Plan 39-05 (service layer, to persist `reviewed_by_email`) and Plan 39-06 (routes, to gate `/marketplace/queue` and the 4 other reviewer-only endpoints) to import.
- No blockers.

---
*Phase: 39-marketplace-publish-review-gate*
*Completed: 2026-07-27*

## Self-Check: PASSED

- FOUND: apps/api/src/core/auth/marketplaceReviewer.ts
- FOUND: apps/api/src/core/auth/marketplaceReviewer.test.ts
- FOUND commit: 2c01cfb (test)
- FOUND commit: cd5a4f3 (feat)
