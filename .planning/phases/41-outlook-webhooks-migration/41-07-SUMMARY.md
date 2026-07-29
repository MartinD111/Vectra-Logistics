---
phase: 41-outlook-webhooks-migration
plan: 07
subsystem: integrations
tags: [postgres, connectors, telematics, secretBox, encryption, bullmq]

# Dependency graph
requires:
  - phase: 41-01
    provides: "connections/connector_definitions schema (migration 034), samsara/geotab catalog rows, legacy api_credentials/integration_credentials rename target"
provides:
  - "telematics.worker.ts's BullMQ sweep reads connections instead of api_credentials, decrypting via the shared secretBox implementation (D-06 consolidation, no more hand-rolled AES-256-GCM copy)"
  - "integrations.repository.ts/integrations.service.ts's /settings save/read endpoints read and write Samsara/Geotab API-key credentials through connections"
  - "fleet/telematics.service.ts's live My Fleet dispatcher dashboard reads connections, no longer 500s after migration 034 renames integration_credentials away"
  - "D-08 one-time idempotent backfill script populating webhook_secret on every pre-existing Samsara/Geotab connections row"
affects: [connectors, fleet, integrations, telematics-worker]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "api_key ?? key defensive read fallback for credentials_json decrypted objects, covering both legacy-migrated rows ({key}) and newly-saved rows ({api_key})"
    - "mapConnectionStatus() translates connections.status ('connected'/'disconnected'/'error'/'needs_reauth') into the legacy ApiCredential status vocabulary ('active'/'inactive'/'error') at the repository boundary"

key-files:
  created:
    - apps/api/src/workers/telematics.worker.test.ts
    - apps/api/src/scripts/backfill-connection-webhook-secrets.ts
  modified:
    - apps/api/src/workers/telematics.worker.ts
    - apps/api/src/domains/integrations/integrations.repository.ts
    - apps/api/src/domains/integrations/integrations.repository.test.ts
    - apps/api/src/domains/integrations/integrations.service.ts
    - apps/api/src/domains/fleet/telematics.service.ts

key-decisions:
  - "New writes to connections.credentials_json use the canonical {api_key} field name; reads everywhere fall back to the legacy {key} shape so already-migrated rows keep decrypting correctly without a second backfill pass"
  - "saveIntegration rejects providers outside samsara/geotab with AppError(400) rather than letting the connections<->connector_definitions FK constraint fail with an opaque 500"

requirements-completed: [CMIG-03]

duration: 15min
completed: 2026-07-29
---

# Phase 41 Plan 07: Legacy Table Repointing + D-08 Webhook Backfill Summary

**Repointed telematics.worker.ts, integrations.repository.ts/service.ts, and fleet/telematics.service.ts from the legacy api_credentials/integration_credentials tables onto connections, consolidated telematics.worker.ts's duplicate AES-256-GCM decrypt onto the shared secretBox implementation, and shipped the D-08 idempotent webhook_secret backfill script.**

## Performance

- **Duration:** ~15 min
- **Tasks:** 3
- **Files modified:** 7 (5 modified, 2 created)

## Accomplishments
- `telematics.worker.ts`'s `fetchActiveIntegrations()` now reads `connections` (`connector_id IN ('samsara','geotab')`, `status='connected'`, `enabled=true`) instead of `api_credentials`, and decrypts via the shared `secretBox.decryptSecret` (new exported `extractApiKey`) instead of a hand-rolled local AES-256-GCM implementation — closing the D-06 duplicate-crypto gap.
- `integrations.repository.ts`'s three credential methods (`findCredentialsByCompany`, `findCredentialRow`, `upsertCredential`) now read/write `connections` scoped by `tenant_id`/`connector_id`, with a new `mapConnectionStatus()` helper translating the generic connector-lifecycle status vocabulary into the legacy `ApiCredential` status shape the rest of the domain still expects.
- `integrations.service.ts::saveIntegration` now rejects any provider outside `samsara`/`geotab` with a clean `AppError(400, ...)` (only those two have `connector_definitions` catalog rows — D-05) instead of an opaque FK-violation 500, and new writes persist the canonical `{api_key}` field name.
- `fleet/telematics.service.ts::connectedProvider` — backing the LIVE, actively-mounted "My Fleet" dispatcher dashboard (`dispatcher.controller.ts` → `telematicsService.getSnapshot`) — now reads `connections` instead of `integration_credentials`, preventing a customer-facing 500 on every dashboard load once migration 034 renames the legacy table away.
- Shipped `backfill-connection-webhook-secrets.ts`: a one-time, idempotent, re-runnable script that merges a fresh `crypto.randomBytes(32)` hex `webhook_secret` into every pre-existing Samsara/Geotab `connections` row's decrypted `credentials_json`, satisfying D-08. Logging is scoped to row ids and short status words only — never secret material.

## Task Commits

Each task was committed atomically:

1. **Task 1: Repoint telematics.worker.ts to connections + secretBox (D-06) + test** - `d9c7f2a` (feat, tdd)
2. **Task 2: Repoint integrations.repository.ts + integrations.service.ts + fleet/telematics.service.ts to connections** - `e81d64e` (feat)
3. **Task 3: D-08 webhook-secret backfill script** - `101a7f2` (feat)

_Note: SUMMARY.md commit follows separately per worktree execution protocol._

## Files Created/Modified
- `apps/api/src/workers/telematics.worker.ts` - `fetchActiveIntegrations()` repointed to `connections`; local `decryptApiKey`/`EncryptedEnvelope` removed and replaced by exported `extractApiKey()` built on `secretBox.decryptSecret`
- `apps/api/src/workers/telematics.worker.test.ts` - new: SQL-shape assertion for `fetchActiveIntegrations` + 3 `extractApiKey` behavior tests (legacy shape, canonical shape, missing-field throw)
- `apps/api/src/domains/integrations/integrations.repository.ts` - `findCredentialsByCompany`/`findCredentialRow`/`upsertCredential` repointed to `connections`; added `mapConnectionStatus()`
- `apps/api/src/domains/integrations/integrations.repository.test.ts` - updated SQL-shape assertion (`tenant_id = $1 AND connector_id = $2`)
- `apps/api/src/domains/integrations/integrations.service.ts` - `saveIntegration` adds provider allow-list guard + canonical `{api_key}` write shape; `getVehicleLocation` adds defensive `api_key ?? key` read
- `apps/api/src/domains/fleet/telematics.service.ts` - `connectedProvider()` repointed to `connections`; top-of-file comment updated
- `apps/api/src/scripts/backfill-connection-webhook-secrets.ts` - new: D-08 idempotent webhook-secret backfill script

## Decisions Made
- Kept the `api_key ?? key` defensive read fallback in three separate call sites (`telematics.worker.ts::extractApiKey`, `integrations.service.ts::getVehicleLocation`) rather than a shared cross-file helper, matching the plan's explicit per-file instructions and avoiding a new shared module for a two-line fallback.
- `integrations.repository.ts`'s `mapConnectionStatus()` defaults any unrecognized `connections.status` value to `'error'` (defensive fallback per plan instruction), so a future addition to `ConnectionStatus` doesn't silently leak an unmapped string through the typed `IntegrationStatus` API surface.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

**Test/build verification required `node_modules`, which are not present in this git worktree (worktrees only carry tracked files; `node_modules` is gitignored).** Resolved locally and non-destructively: created OS-level symlinks from the worktree's `node_modules` and `apps/api/node_modules` paths to the main repo's already-installed `node_modules` (gitignored, untracked, never staged — confirmed via `git status --short` showing zero effect). This allowed `node --require ts-node/register --test` and `npm run build` to run for real against this plan's changes rather than relying on static-only review. All 5 relevant tests pass (4 new in `telematics.worker.test.ts`, 1 updated in `integrations.repository.test.ts`) and `npm run build` (from `apps/api/`) exits 0 with zero TypeScript errors.

**Task 3's live-run acceptance criterion (run the backfill script twice against real data, confirm `backfilled=0` on the second run) could not be executed — no reachable Postgres instance in this environment**, consistent with Plan 41-01's same documented limitation for its migration-application task. The script was instead verified statically: it type-checks cleanly as part of the full `npm run build`, and its logging surface was directly inspected (`grep -n "console\."`) to confirm only `row.id` and short status words are ever logged — no generated secret, decrypted credentials object, or raw envelope value appears in any log call.

## User Setup Required

None - no external service configuration required. However, before this plan's D-08 guarantee is proven end-to-end, `backfill-connection-webhook-secrets.ts` must actually be run once against a real Postgres instance with pre-existing Samsara/Geotab `connections` rows (from `apps/api/`: `node --require ts-node/register src/scripts/backfill-connection-webhook-secrets.ts`), and a second immediate re-run should be confirmed to report `backfilled=0`.

## Next Phase Readiness
- All three legacy-table consumers named in this plan (`telematics.worker.ts`, `integrations.repository.ts`/`integrations.service.ts`, `fleet/telematics.service.ts`) are fully repointed at `connections`; zero references to `api_credentials`/`integration_credentials` remain in any of them.
- The live "My Fleet" dispatcher dashboard is protected against the migration-034 table rename.
- **Blocker carried forward (environment-only, not code):** the backfill script's live idempotency run and this plan's test/build verification both depended on infrastructure (Postgres / `node_modules`) not present by default in this worktree. Test/build verification was unblocked locally via a non-destructive symlink workaround (see Issues Encountered) and passed. The backfill script's live-data run remains outstanding and should be executed once in an environment with a reachable Postgres, mirroring Plan 41-01's carried-forward migration-application blocker.

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-29*
