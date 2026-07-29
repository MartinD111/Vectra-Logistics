---
phase: 41-outlook-webhooks-migration
plan: 05
subsystem: integrations
tags: [outlook, oauth2, connections, connectors, tdd, node-test]

# Dependency graph
requires:
  - phase: 41 (plan 01)
    provides: connections table migration (connector_definitions row for 'outlook', connections.last_sync_at, backfilled connections rows for every pre-existing integration_credentials row)
  - phase: 41 (plan 03)
    provides: connectors/oauth2.ts shared beginAuthorize/exchangeCode/ensureFreshToken helpers with lock-guarded refresh via connectorsRepository.claimConnectionForRefresh
provides:
  - outlook.repository.ts reads/writes connections (tenant_id + connector_id='outlook') instead of integration_credentials
  - outlook.service.ts delegates OAuth2 authorize/exchange/refresh to connectors/oauth2.ts instead of its own unlocked inline implementation
  - outlook.repository.test.ts proving the repository's SQL targets connections, not integration_credentials
affects: [41-06 (webhooks migration), 41-07, phase-42 (Gmail connector reuses connectors/oauth2.ts)]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "OAuth2 provider config mapping: toOAuth2Config() adapts a provider's own env-derived config shape onto connectors/oauth2.ts's generic OAuth2ProviderConfig, letting authorize/exchange/refresh mechanics be shared across connectors (Outlook now, Gmail in Phase 42)"

key-files:
  created:
    - apps/api/src/domains/outlook/outlook.repository.test.ts
  modified:
    - apps/api/src/domains/outlook/outlook.repository.ts
    - apps/api/src/domains/outlook/outlook.service.ts
    - apps/api/src/domains/outlook/outlook.types.ts

key-decisions:
  - "disconnect() now nulls credentials_json and forces enabled=FALSE (matching connectors.repository.ts::disconnectConnection's precedent) instead of the legacy, non-decryptable '{}' placeholder the integration_credentials-era code used"
  - "outlookRepository.find() gains an id field so outlook.service.ts can pass connectionId through to the lock-guarded refresh; this is safe under D-04 because find() is only called from within outlook.service.ts, never externally"

requirements-completed: [CMIG-01]

# Metrics
duration: 15min
completed: 2026-07-29
---

# Phase 41 Plan 05: Outlook Data-Layer & OAuth2 Migration Summary

**outlook.repository.ts repointed at the generic `connections` table and outlook.service.ts's OAuth2 mechanics delegated to the shared, lock-guarded `connectors/oauth2.ts` helper, closing the Pitfall 10 unlocked-refresh race with zero observable behavior change to any external caller.**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-07-29T05:46Z (approx, first commit a515411)
- **Completed:** 2026-07-29T05:50Z
- **Tasks:** 2 completed (Task 1 was TDD: RED + GREEN commits)
- **Files modified:** 4 (1 created, 3 modified)

## Accomplishments
- `outlook.repository.ts`'s 5 methods (`find`, `listConnectedMailboxes`, `updateLastSyncAt`, `upsert`, `disconnect`) now query `connections` filtered by `tenant_id`/`connector_id='outlook'`, with zero remaining references to `integration_credentials`
- `outlook.service.ts`'s `beginConnect`/`handleCallback`/private `ensureFreshToken` now delegate to `connectors/oauth2.ts`'s `beginAuthorize`/`exchangeCode`/`ensureFreshToken` — the previously unlocked inline refresh (Pitfall 10 / T-41-05) no longer exists in this file
- `campaigns.service.ts` and `apps/api/src/workers/email.worker.ts` are byte-for-byte untouched (verified via `git diff --stat`), confirming D-04's stable-interface guarantee
- All 6 pre-existing `outlook.service.test.ts` regression tests pass unmodified; 3 new `outlook.repository.test.ts` tests added and pass

## Task Commits

Each task was committed atomically (Task 1 followed the TDD RED/GREEN cycle):

1. **Task 1 (RED): add failing test for outlook.repository connections migration** - `a515411` (test)
2. **Task 1 (GREEN): repoint outlook.repository.ts at connections table** - `6e0f72c` (feat)
3. **Task 2: delegate outlook.service.ts token mechanics to connectors/oauth2.ts** - `ab28ae6` (feat)

_TDD Gate Compliance: RED commit (`a515411`, type `test`) precedes the GREEN commit (`6e0f72c`, type `feat`) in git log — gate sequence verified. No REFACTOR commit was needed._

## Files Created/Modified
- `apps/api/src/domains/outlook/outlook.repository.test.ts` - 3 new tests: `find` targets `connections`/`connector_id = $2`; `upsert` targets `connections` with `ON CONFLICT (tenant_id, connector_id)`; `disconnect` sets `credentials_json = NULL` (not the legacy `'{}'` placeholder)
- `apps/api/src/domains/outlook/outlook.repository.ts` - all 5 methods repointed at `connections`; `PROVIDER` renamed to `CONNECTOR_ID`; `find()` gains `id`; `credentials_json` decrypt guarded against `null`
- `apps/api/src/domains/outlook/outlook.service.ts` - added `toOAuth2Config()` mapper; `beginConnect`/`handleCallback` call `beginAuthorize`/`exchangeCode`; private `ensureFreshToken` delegates to `connectors/oauth2.ts`'s lock-guarded `ensureFreshToken`, signature gains `connectionId`; 3 call sites (`getFreshAccessToken`, `syncCalendar`, `syncEmails`) pass `conn.id` through
- `apps/api/src/domains/outlook/outlook.types.ts` - doc comments updated to reference `connections`/`connector_id = 'outlook'` instead of `integration_credentials`/`provider_id`

## Decisions Made
- Followed the plan's `disconnect()` semantics exactly: `credentials_json = NULL` plus `enabled = FALSE`, matching `connectors.repository.ts::disconnectConnection`'s precedent rather than the old, invalid `'{}'` string placeholder.
- Ran RED before GREEN for Task 1 per the plan's `tdd="true"` flag: reverted the repository implementation to its pre-plan state after drafting it, wrote the 3 new tests, confirmed all 3 failed against the old `integration_credentials`-backed code for the expected reasons (SQL text mismatch, and — for `upsert` — the mocked `db.query` call reaching `encryptSecret`), then reapplied the implementation and confirmed all 3 passed.

## Deviations from Plan

None - plan executed exactly as written. `outlook.repository.ts`, `outlook.service.ts`, and `outlook.types.ts` match the plan's `<action>` blocks method-for-method; the 3 repository tests match the plan's `<behavior>` block assertion-for-assertion.

## Issues Encountered
- This worktree has no `node_modules` of its own (worktrees under `.claude/worktrees/` don't get a fresh `npm install`), so `node --require ts-node/register --test` failed with `MODULE_NOT_FOUND` until `NODE_PATH` was pointed at the main repo's `apps/api/node_modules` and root `node_modules`. Also needed a throwaway `ENCRYPTION_KEY` env var (64-char hex, generated via `node -e "require('crypto').randomBytes(32).toString('hex')"`) for `secretBox.ts`'s `encryptSecret`/`decryptSecret` calls exercised by the `upsert` test — this is a local test-run-only value, never committed.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- `outlookService`/`outlookRepository`'s stable public interface (per D-04) means Plan 41-06 (webhooks migration) and Plan 41-07 can proceed independently without any coordination on Outlook internals.
- `connectors/oauth2.ts`'s `beginAuthorize`/`exchangeCode`/`ensureFreshToken` now has a second real-world caller (Outlook) beyond the Test Connector, de-risking its reuse for Phase 42's Gmail connector.
- No blockers.

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-29*
