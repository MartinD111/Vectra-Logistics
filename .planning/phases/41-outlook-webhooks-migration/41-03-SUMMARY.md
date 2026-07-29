---
phase: 41-outlook-webhooks-migration
plan: 03
subsystem: integrations
tags: [oauth2, connectors, outlook, refresh-token-lock, node-test]

# Dependency graph
requires:
  - phase: 40-connector-registry-foundation
    provides: connectorsRepository.claimConnectionForRefresh / releaseLock (atomic single-UPDATE lock)
provides:
  - Shared, provider-config-parameterized OAuth2 helper (connectors/oauth2.ts) exporting beginAuthorize, exchangeCode, ensureFreshToken
  - Lock-guarded token refresh reusing Phase 40's claimConnectionForRefresh, closing Pitfall 10's dead-token race
affects: [41-05-outlook-migration, 42-gmail-connector]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "OAuth2ProviderConfig + OAuth2TokenCredentials as the shared shape any OAuth2 connector's authorize/exchange/refresh mechanics parameterize against"
    - "ensureFreshToken persists (onRefreshed) before releaseLock runs, closing the release-then-persist race"

key-files:
  created:
    - apps/api/src/domains/connectors/oauth2.ts
    - apps/api/src/domains/connectors/oauth2.test.ts
  modified: []

key-decisions:
  - "ensureFreshToken's onRefreshed callback is invoked inside the try block, before the finally block's releaseLock — lets the caller persist the merged, domain-specific credential shape (e.g. Outlook's email/demo fields) while the row is still locked"
  - "Single atomic UPDATE via claimConnectionForRefresh reused verbatim from Phase 40 rather than any new locking primitive, per the plan's threat-model disposition"

patterns-established:
  - "Provider-config-parameterized OAuth2 helper: any connector supplies an OAuth2ProviderConfig (urls, client id/secret, scopes, configured flag) and gets authorize-URL construction, code exchange, and lock-guarded refresh for free"

requirements-completed: [CMIG-01]

# Metrics
duration: 25min
completed: 2026-07-29
---

# Phase 41 Plan 03: Shared OAuth2 Connector Helper Summary

**Extracted Outlook's hand-rolled, unlocked OAuth2 token mechanics into `connectors/oauth2.ts` — a provider-config-parameterized helper whose `ensureFreshToken` reuses Phase 40's atomic `claimConnectionForRefresh` lock, closing Pitfall 10's dead-token race for any future OAuth2 connector.**

## Performance

- **Duration:** ~25 min
- **Tasks:** 2 completed
- **Files modified:** 2 (both new)

## Accomplishments
- `connectors/oauth2.ts` exports exactly `OAuth2ProviderConfig`, `OAuth2TokenCredentials`, `beginAuthorize`, `exchangeCode`, `ensureFreshToken` — verified via `grep '^export'`.
- `ensureFreshToken` never calls `fetch` without first receiving a non-null claim from `connectorsRepository.claimConnectionForRefresh`, and calls the caller's `onRefreshed` persist callback before its own `finally` block releases the lock — both properties proven by `oauth2.test.ts`.
- 4/4 tests pass: still-fresh short-circuit (no claim, no fetch), lock-miss short-circuit (no fetch), successful-claim call-order (`claim` -> `fetch` -> `onRefreshed` -> `release`), and `exchangeCode`'s `AppError(502)` on a non-ok token-exchange response.

## Task Commits

Each task was committed atomically:

1. **Task 1: Write connectors/oauth2.ts** - `b2d16a0` (feat)
2. **Task 2: Write connectors/oauth2.test.ts** - `49576e8` (test)

## Files Created/Modified
- `apps/api/src/domains/connectors/oauth2.ts` - `beginAuthorize`/`exchangeCode`/`ensureFreshToken`; lock-guarded refresh reusing `connectorsRepository.claimConnectionForRefresh`/`releaseLock`.
- `apps/api/src/domains/connectors/oauth2.test.ts` - 4 `node:test` cases covering the lock guard and persist-before-release ordering, mirroring `outlook.service.test.ts`'s `mock.method` + `global.fetch` idiom.

## Decisions Made
- Followed the plan's exact function signatures and control flow; no architectural deviation.
- `onRefreshed` runs before `releaseLock` inside `try`, matching the plan's explicit ordering requirement (closes the "release-then-persist" race a naive implementation could reintroduce).

## Deviations from Plan

None - plan executed exactly as written. One test-file adjustment: the mocked `ConnectionRow` fixture needed a `created_by: null` field to satisfy `ConnectionRow`'s full shape (a `tsc` compile requirement, not a behavior change) — added to the test fixture, no production code affected.

## Issues Encountered
- The worktree had no `node_modules` (npm install wasn't run against this isolated checkout). Since the worktree directory is nested inside the main repo's working tree and `node_modules` is gitignored either way, a local read-only junction (`node_modules` -> main repo's `node_modules`, and `apps/api/node_modules` -> main repo's `apps/api/node_modules`) was created to run `node --require ts-node/register --test` and `tsc --noEmit` locally. This does not touch or modify the main repo and is excluded from git via `.gitignore` (`git status --ignored` confirms both paths report `!!`).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
`connectors/oauth2.ts` is ready for Plan 41-05 to wire `outlook.service.ts` against (replacing its inline `msConfig`/`beginConnect`/`handleCallback`/private `ensureFreshToken` with calls into this shared helper), and is reusable as-is for the Phase 42 Gmail connector.

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-29*

## Self-Check: PASSED

- FOUND: apps/api/src/domains/connectors/oauth2.ts
- FOUND: apps/api/src/domains/connectors/oauth2.test.ts
- FOUND: .planning/phases/41-outlook-webhooks-migration/41-03-SUMMARY.md
- FOUND: commit b2d16a0
- FOUND: commit 49576e8
- FOUND: commit d9455e5
