---
phase: 41-outlook-webhooks-migration
plan: 06
subsystem: api
tags: [webhooks, samsara, geotab, secretBox, multi-tenancy, connectors]

# Dependency graph
requires:
  - phase: 41-01
    provides: "connector_definitions rows for id='samsara'/'geotab' (auth_type='api_key', demo_only=FALSE)"
  - phase: 41-02
    provides: "connectorsRepository.getConnectionById(id) — untenanted single-connection lookup by id"
  - phase: 41-04
    provides: "legacy webhook/integration mount cleanup that this plan's routes build on top of"
provides:
  - "Per-connection Samsara/Geotab webhook authentication (verifySamsaraConnectionSignature/verifyGeotabConnectionToken) resolving the HMAC/token secret via connection_id in the URL path instead of a single shared process.env secret"
  - "Real-DB negative integration test proving company A's connection cannot be authenticated by company B's webhook secret (CMIG-02)"
  - "webhook.connection-secret.integration.test.ts as a reusable real-DB fixture pattern for future per-connection secret tests"
affects: [connectors, integrations, yard-gate-webhooks]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Per-connection secret resolution: decrypt connections.credentials_json via secretBox, extract webhook_secret, compare with crypto.timingSafeEqual"
    - "verifyTrustedPublicRequest as an async multi-edge dispatcher (samsara/geotab/gate-anpr/gate-ocr) — samsara/geotab branches resolve DB-backed secrets, gate-* branches stay synchronous-decode-wrapped-in-async"

key-files:
  created:
    - apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts
  modified:
    - apps/api/src/domains/integrations/webhook.service.ts
    - apps/api/src/domains/integrations/webhook.controller.ts
    - apps/api/src/domains/integrations/integrations.routes.ts
    - apps/api/src/domains/yard/gate.controller.ts
    - apps/api/src/domains/integrations/webhook.service.test.ts

key-decisions:
  - "Deleted the dev-mode skip-verification fallback entirely (not gated behind NODE_ENV) — a per-connection secret resolving to null now unambiguously means an unknown/misconfigured connection, which must always 404/401"
  - "gate-anpr/gate-ocr case branches in verifyTrustedPublicRequest left byte-for-byte unchanged (D-02) — only the enclosing function became async, confirmed via the two existing gate.controller.ts call sites needing only an added await + parens around the '!' assertion"

patterns-established:
  - "Real-DB integration test fixture (before/after with throwaway companies + explicit cleanup) reused from plugins.marketplace.integration.test.ts for webhook.connection-secret.integration.test.ts"

requirements-completed: [CMIG-02]

# Metrics
duration: ~25min
completed: 2026-07-29
---

# Phase 41 Plan 06: Per-Connection Webhook Secrets Summary

**Samsara/Geotab webhook authentication moved from a single shared `process.env` secret to a per-connection encrypted secret resolved via the `connection_id` embedded in the webhook URL path, closing the cross-tenant webhook-spoofing gap (CMIG-02), proven by a real-DB negative test.**

## Performance

- **Duration:** ~25 min
- **Tasks:** 3/3 completed
- **Files modified:** 5 (4 modified, 1 created)

## Accomplishments
- `webhook.service.ts` resolves the HMAC (Samsara) / bearer token (Geotab) secret per-connection via `connectorsRepository.getConnectionById` + `secretBox.decryptSecret`, replacing the global `SAMSARA_WEBHOOK_SECRET`/`GEOTAB_WEBHOOK_SECRET` env vars
- Both webhook routes now require a `:connectionId` path segment (`/webhooks/samsara/:connectionId`, `/webhooks/geotab/:connectionId`)
- `verifyTrustedPublicRequest` is now `async`; its only other caller (`yard/gate.controller.ts`'s `anprWebhook`/`ocrWebhook`, an unrelated D-02 edge) updated to `await` with no behavior change
- New real-DB integration test (`webhook.connection-secret.integration.test.ts`) proves: (1) company B's secret is rejected 401 against company A's connection id, (2) company A's own secret authenticates successfully, (3) an unknown connection id returns 404 not 401

## Task Commits

Each task was committed atomically:

1. **Task 1: Generalize webhook.service.ts to per-connection secrets** - `6b8d805` (feat)
2. **Task 2: Update controller/routes/gate.controller.ts callers for the async signature + connectionId routing** - `3c461c1` (feat)
3. **Task 3: Update webhook.service.test.ts for async + write the CMIG-02 negative cross-tenant test** - `25df716` (test)

**Plan metadata:** committed with this SUMMARY.md

## Files Created/Modified
- `apps/api/src/domains/integrations/webhook.service.ts` - `verifySamsaraSignature`/`verifyGeotabSignature` replaced by `verifySamsaraConnectionSignature`/`verifyGeotabConnectionToken`; new private `getConnectionWebhookSecret`; `verifyTrustedPublicRequest` now async
- `apps/api/src/domains/integrations/webhook.controller.ts` - extracts `req.params.connectionId`, awaits `verifyTrustedPublicRequest`
- `apps/api/src/domains/integrations/integrations.routes.ts` - both webhook routes require `:connectionId`
- `apps/api/src/domains/yard/gate.controller.ts` - awaits `verifyTrustedPublicRequest` in `anprWebhook`/`ocrWebhook` (syntax-only change, D-02)
- `apps/api/src/domains/integrations/webhook.service.test.ts` - both existing tests updated to `await`/`assert.rejects`
- `apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` - new real-DB CMIG-02 proof (3 tests)

## Decisions Made
- Removed the dev-mode signature-verification skip fallback entirely rather than keeping it behind `NODE_ENV` — with per-connection secrets, a `null` resolution is always an unknown/misconfigured connection and must 404/401 in every environment (matches plan's explicit instruction).
- Kept `gate-anpr`/`gate-ocr` case branches unmodified in content, only adjusting caller syntax (`await ... !`) — confirmed via diff that no logic changed in `gate.controller.ts` beyond the two verify call sites.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Materialized missing `node_modules` for this worktree**
- **Found during:** Task 2 (`npm run build` verification)
- **Issue:** This worktree checkout had no `node_modules` installed at all (0 packages), causing `tsc` to fail on an unrelated pre-existing file (`redis.ts`, missing `redis` types) before it could even reach this plan's changed files.
- **Fix:** Ran `npm install --no-audit --no-fund` from the worktree root using the existing, already-committed `package-lock.json` (no new/unpinned packages introduced — purely materializing already-locked dependencies).
- **Files modified:** none tracked (node_modules is gitignored)
- **Verification:** `npm run build` (apps/api) then exited 0 with zero TypeScript errors.
- **Committed in:** n/a (node_modules is not committed)

**2. [Rule 3 - Blocking] Ran pending DB migrations + supplied test env vars to execute the real-DB integration test**
- **Found during:** Task 3 (running `webhook.connection-secret.integration.test.ts`)
- **Issue:** The reachable dev Postgres (`localhost:5433`, matching `docker-compose.yml`'s port mapping) did not yet have the `connections`/`connector_definitions` tables — migrations `033_connector_registry.sql` and `034_connector_reconciliation.sql` (from Wave 1 plans 41-01/41-02) had not been applied to this specific DB instance. No `ENCRYPTION_KEY`/`JWT_SECRET`/`DATABASE_URL` env vars were present in the shell either.
- **Fix:** Ran `src/scripts/migrate.ts` against `DATABASE_URL=postgres://vectra_user:vectra_password@localhost:5433/vectra_db` to apply the two pending migrations (idempotent, tracked in `schema_migrations`), and supplied `ENCRYPTION_KEY`/`JWT_SECRET`/`DATABASE_URL` as inline env vars for the test run only (not persisted to any file).
- **Files modified:** none (DB schema state only; test files already correct per Task 3's plan)
- **Verification:** All 5 tests (2 updated + 3 new) pass; post-test cleanup query confirms zero residual `CMIG-02 Test Co *` rows in `companies`/`connections`.
- **Committed in:** n/a (environment/DB state, not source)

---

**Total deviations:** 2 auto-fixed (both Rule 3 - blocking, both environment/infra gaps unrelated to this plan's code changes)
**Impact on plan:** No scope creep — both fixes were prerequisites to exercise the plan's own verification steps (`npm run build`, the real-DB integration test) exactly as specified, not changes to application behavior.

## Issues Encountered
None beyond the two environment-setup blockers documented above.

## User Setup Required
None - no external service configuration required. Note: any deployed/other dev environment needs its `connections`/`connector_definitions` tables migrated (`npm run migrate`) before Samsara/Geotab webhooks will resolve real per-connection secrets — this is standard Wave 1 migration rollout, not new setup introduced by this plan.

## Next Phase Readiness
- CMIG-02's core per-connection webhook secret model is complete and proven with a real-DB negative test.
- `gate-anpr`/`gate-ocr` (yard domain) confirmed unaffected in behavior by the `verifyTrustedPublicRequest` signature change.
- No blockers for sibling Wave 2 plans (41-05, 41-07) — no file overlap was touched.

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-29*

## Self-Check: PASSED

- FOUND: apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts
- FOUND: .planning/phases/41-outlook-webhooks-migration/41-06-SUMMARY.md
- FOUND commit: 6b8d805
- FOUND commit: 3c461c1
- FOUND commit: 25df716
- FOUND commit: 0b244cf
