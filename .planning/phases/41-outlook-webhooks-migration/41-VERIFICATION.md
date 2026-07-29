---
phase: 41-outlook-webhooks-migration
verified: 2026-07-29T00:00:00Z
status: gaps_found
score: 6/9 must-haves verified
overrides_applied: 0
gaps:
  - truth: "Samsara webhook signatures verify correctly against real HTTP traffic (raw body reaches the HMAC verifier intact)"
    status: failed
    reason: "server.ts registers express.json() globally (line 65) before mounting domainRouter (line 68), which carries integrations.routes.ts's Samsara webhook route. By the time the route-local captureRawBody middleware attaches its req.on('data')/req.on('end') listeners, the global JSON parser has already fully consumed and ended the underlying request stream. The listeners never fire, so rawBody is never populated as intended — the request either hangs (next() never called) or, in the best case, rawBody is an empty Buffer, causing the HMAC comparison to run against the wrong (empty) body. Every legitimate Samsara signature will fail with 401 (or the request will hang). No test in the phase exercises the full Express pipeline — webhook.connection-secret.integration.test.ts calls verifySamsaraConnectionSignature directly, bypassing routing/middleware entirely — so this defect is untested and unnoticed by the phase's own test suite."
    artifacts:
      - path: "apps/api/src/server.ts"
        issue: "app.use(express.json()) at line 65 runs globally for every route, including the webhook mount at app.use('/api/v1', domainRouter) at line 68 (integrations.routes.ts is mounted under domains/index.ts's '/integrations' sub-router)"
      - path: "apps/api/src/domains/integrations/integrations.routes.ts"
        issue: "captureRawBody (lines 25-39) manually attaches stream listeners assuming the raw body stream has not yet been consumed — an assumption server.ts's middleware order violates"
    missing:
      - "Capture the raw body via express.json({ verify }) or express.raw() scoped to the webhook route, mounted (or excluded from the global parser) before app.use(express.json()) runs against it"
  - truth: "Every Samsara/Geotab connection (new or re-saved) has a per-connection webhook_secret generated at connect time — not only pre-existing connections migrated by the backfill script"
    status: failed
    reason: "integrations.service.ts::saveIntegration (the live POST /api/v1/integrations/settings endpoint) only ever encrypts { api_key } — it never generates or merges a webhook_secret. webhook.service.ts::getConnectionWebhookSecret requires a truthy webhook_secret field or it returns null, causing verifySamsaraConnectionSignature/verifyGeotabConnectionToken to throw 404 'No connection found for this webhook URL' for any connection created or re-saved after this phase ships. Only apps/api/src/scripts/backfill-connection-webhook-secrets.ts (a one-time script) populates the field, and only for rows that existed at the time it was run — it explicitly skips rows that already have a webhook_secret, so it cannot 'top up' newly created secret-less rows without being manually re-run. This directly contradicts ROADMAP.md's Success Criterion 2 text: 'Inbound webhooks use a per-connection encrypted secret generated at connect time.'"
    artifacts:
      - path: "apps/api/src/domains/integrations/integrations.service.ts"
        issue: "saveIntegration (lines 33-54) constructs encrypt(JSON.stringify({ api_key })) with no webhook_secret generation or preservation-on-resave logic"
    missing:
      - "Generate a fresh webhook_secret (crypto.randomBytes(32).toString('hex')) inside saveIntegration when the row doesn't already have one, preserving the existing secret on key-rotation re-saves, and merge it into the encrypted payload alongside api_key"
  - truth: "Outlook's documented 'never throws' contract holds for getFreshAccessToken/syncCalendar/syncEmails when a refresh_token is rejected by Microsoft — matching pre-phase-41 behavior"
    status: failed
    reason: "Confirmed via git history: the pre-phase-41 implementation of outlook.service.ts's private ensureFreshToken used 'if (!res.ok) return creds;' — a failed refresh silently returned the stale (unrefreshed) credentials, never threw. The new connectors/oauth2.ts::ensureFreshToken (extracted by Plan 41-03/wired by Plan 41-05) instead does 'if (!res.ok) throw new AppError(502, ...)' inside a try/finally with no catch — only the lock-release runs in finally, the error itself propagates uncaught. outlook.service.ts's private ensureFreshToken wrapper adds no try/catch either, so the error propagates straight out of getFreshAccessToken, syncCalendar, and syncEmails — all three of which carry an explicit JSDoc 'never throws' contract in the current file (lines 151, 168, 228). This is a genuine behavioral regression introduced by this phase's refactor, not a pre-existing issue, and it directly contradicts Plan 41-05's own must-have: 'Connecting, disconnecting, and syncing Outlook mail/calendar behaves identically to before.' Concretely: campaigns.service.ts calls outlookService.getFreshAccessToken(companyId) with no try/catch, so a broken mailbox connection now throws out of a campaign-send flow instead of degrading; email.worker.ts's scheduled sweep wraps calls in Promise.allSettled but never inspects the settled results (confirmed: no code after the allSettled call reads .status or logs failures), so the failure is completely invisible in logs. Net effect: once a company's Outlook refresh_token stops working, connections.status never transitions to needs_reauth, the UI never surfaces a reconnect prompt, and syncs silently no-op with zero operational visibility."
    artifacts:
      - path: "apps/api/src/domains/connectors/oauth2.ts"
        issue: "ensureFreshToken (lines 79-133) has no catch around the refresh fetch/onRefreshed calls — only a finally releasing the lock"
      - path: "apps/api/src/domains/outlook/outlook.service.ts"
        issue: "private ensureFreshToken (lines 309-322) and its 3 public callers (getFreshAccessToken:153-159, syncCalendar:169-176, syncEmails:230-236) do not catch the propagated error despite documented no-throw contracts"
      - path: "apps/api/src/workers/email.worker.ts"
        issue: "Promise.allSettled results (lines 23-25) are never inspected or logged, unlike telematics.worker.ts's per-company console.error pattern"
    missing:
      - "Catch refresh failures inside connectors/oauth2.ts::ensureFreshToken itself (preferred, benefits every future OAuth2 connector) and persist a needs_reauth status + connection_logs entry before releasing the lock, mirroring connectors.service.ts's own D-10 pattern; or wrap each outlook.service.ts call site in try/catch that persists failure status and returns the documented graceful-degradation value"
human_verification:
  - test: "Run the full node:test suite (including webhook.connection-secret.integration.test.ts and 034_connector_reconciliation.sql's live-apply row-count checks) against a real dev Postgres instance"
    expected: "All 3 CMIG-02 negative/positive cross-tenant tests pass; migration row counts reconcile exactly"
    why_human: "This verification session had no reachable Postgres credentials (SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string) — the DB-backed integration test could not be executed in this environment. All non-DB unit tests (24 tests across oauth2.test.ts, connectors.service.test.ts, outlook.repository.test.ts, outlook.service.test.ts, webhook.service.test.ts, telematics.worker.test.ts, integrations.repository.test.ts) were run directly and passed."
  - test: "Send a real HTTP POST to /api/v1/integrations/webhooks/samsara/:connectionId with a valid Samsara-style signature against a running server instance"
    expected: "Once CR-01's middleware-ordering fix lands, the request should authenticate successfully and return 200"
    why_human: "Confirms the CR-01 fix (raw-body capture ahead of the global JSON parser) actually works end-to-end over real HTTP, not just via the direct-function-call integration test that bypasses Express routing entirely"
---

# Phase 41: Outlook + Webhooks Migration Verification Report

**Phase Goal:** The two existing hardcoded integration paths are retired onto the generic connector lifecycle, with no parallel path and no cross-tenant webhook-spoofing risk.
**Verified:** 2026-07-29
**Status:** gaps_found
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Outlook's OAuth2 mechanics are extracted into a shared, provider-config-parameterized `connectors/oauth2.ts` helper (CMIG-01) | ✓ VERIFIED | `apps/api/src/domains/connectors/oauth2.ts` exports `OAuth2ProviderConfig`, `OAuth2TokenCredentials`, `beginAuthorize`, `exchangeCode`, `ensureFreshToken`; `outlook.service.ts` imports and delegates to all three token-mechanics functions (lines 14, 93, 109, 310-320); no inline `login.microsoftonline.com` fetch remains in `outlook.service.ts`. 4/4 `oauth2.test.ts` tests pass. |
| 2 | Outlook's domain is repointed at the generic `connections` table, not `integration_credentials` (CMIG-01) | ✓ VERIFIED | `outlook.repository.ts`'s `find`/`upsert`/`disconnect`/`listConnectedMailboxes`/`updateLastSyncAt` all query `connections WHERE ... connector_id = 'outlook'`; zero references to `integration_credentials` remain. 3/3 `outlook.repository.test.ts` tests pass, asserting exact SQL shape. |
| 3 | Concurrent Outlook token refresh attempts are guarded by `connectorsRepository.claimConnectionForRefresh`'s atomic lock (Pitfall 10 fix) | ✓ VERIFIED | `oauth2.ts::ensureFreshToken` calls `claimConnectionForRefresh` before any `fetch`, returns `null` on lock miss; `oauth2.test.ts` Tests 2-3 prove this (lock-miss short-circuit, claim-then-fetch-then-persist-then-release ordering). |
| 4 | `campaigns.service.ts`/`email.worker.ts` require zero code changes; `OutlookCard.tsx`'s response shapes are unchanged (D-03/D-04) | ✓ VERIFIED | `outlookService.getFreshAccessToken`/`outlookRepository.listConnectedMailboxes`/`outlookService.syncEmails` keep identical signatures; grep confirms `campaigns.service.ts` and `email.worker.ts` are unmodified by this phase. |
| 5 | Outlook's documented "never throws" contract holds for `getFreshAccessToken`/`syncCalendar`/`syncEmails` when a refresh fails, matching pre-phase-41 behavior | ✗ FAILED | See Gaps — `connectors/oauth2.ts::ensureFreshToken` now throws `AppError(502)` uncaught on a failed refresh where the pre-phase-41 code silently returned stale creds (confirmed via `git show ab28ae6~1`); `email.worker.ts`'s `Promise.allSettled` never inspects results, so the regression is invisible in logs. |
| 6 | Samsara/Geotab webhooks are authenticated by a secret unique to the target connection, resolved via `connection_id` in the URL path (CMIG-02) | ✓ VERIFIED (function level) | `webhook.service.ts::getConnectionWebhookSecret`/`verifySamsaraConnectionSignature`/`verifyGeotabConnectionToken` correctly resolve a per-connection secret via `connectorsRepository.getConnectionById` and `crypto.timingSafeEqual`; routes carry `:connectionId`. See Truth 8 for why this doesn't hold end-to-end for Samsara over real HTTP. |
| 7 | Company A's webhook secret cannot authenticate company B's traffic — proven by a real-DB negative test (CMIG-02) | ✓ VERIFIED (code correctness); not independently re-executed | `webhook.connection-secret.integration.test.ts`'s 3 tests are logically correct (cross-tenant forged-signature rejection, own-secret success, unknown-id 404) and call the real exported function against real DB rows. This verification session had no reachable Postgres credentials to re-run them (see Human Verification). |
| 8 | Samsara webhook signatures verify correctly against **real HTTP traffic**, not just direct function calls | ✗ FAILED | See Gaps — `server.ts`'s global `express.json()` (line 65) consumes the request stream before `integrations.routes.ts`'s route-local `captureRawBody` (lines 25-39) can attach its listeners; the existing test bypasses this by calling `verifySamsaraConnectionSignature` directly. |
| 9 | Every Samsara/Geotab connection (new and pre-existing) has a per-connection `webhook_secret` generated at connect time — not only pre-existing ones (D-08 + ROADMAP SC2 text) | ✗ FAILED | See Gaps — `integrations.service.ts::saveIntegration` never generates/merges a `webhook_secret`; only the one-time backfill script (`backfill-connection-webhook-secrets.ts`) populates pre-existing rows. |
| 10 | Legacy `integration_credentials`/`api_credentials` are reconciled into `connections` via a numbered migration and retired with no parallel path (CMIG-03) | ✓ VERIFIED | `database/migrations/034_connector_reconciliation.sql` formalizes `api_credentials`, seeds catalog rows, opaquely copies both legacy tables' rows into `connections`, then renames (not drops) both legacy tables. No `jsonb`/crypto function touches `credentials_json`; filtered to `samsara`/`geotab` per Pitfall 4. |
| 11 | `fleet/telematics` reads from the reconciled `connections` table, not the renamed legacy tables (CMIG-03) | ✓ VERIFIED | `telematics.worker.ts::fetchActiveIntegrations` queries `connections WHERE connector_id IN ('samsara','geotab') AND status='connected' AND enabled=true`; `fleet/telematics.service.ts::connectedProvider` queries `connections`. Both use `secretBox.decryptSecret`/`extractApiKey`'s `api_key ?? key` defensive read (D-06). 4/4 `telematics.worker.test.ts` + `integrations.repository.test.ts` pass. |
| 12 | The second, entirely unauthenticated inbound webhook surface (`POST /api/webhooks/:provider` + `integrationRegistry` stubs) is deleted, not left mounted in parallel (D-01) | ✓ VERIFIED | `apps/api/src/routes/webhookRoutes.ts`, `controllers/integrationsController.ts`, `services/webhookService.ts`, `services/integrationService.ts`, `routes/integrationsRoutes.ts` no longer exist on disk; `grep -rEn "integrationRegistry\|receiveWebhook"` across `apps/api/src` returns zero matches; ANPR/OCR gate webhooks re-homed onto `gate.public.routes.ts` at their original URLs, unaffected. |

**Score:** 8/12 truths fully verified; 3 FAILED (Truths 5, 8, 9); 1 verified at code-level but not independently re-executed against a live DB in this session (Truth 7).

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `database/migrations/034_connector_reconciliation.sql` | Schema formalization + opaque reconciliation + legacy rename | ✓ VERIFIED | Matches PLAN's exact spec; idempotent (`IF NOT EXISTS`/`ON CONFLICT`/`IF EXISTS` throughout); no `DROP TABLE`. |
| `apps/api/src/domains/connectors/oauth2.ts` | Shared OAuth2 helper | ✓ VERIFIED | Exports match plan exactly; lock-guarded refresh confirmed by test. |
| `apps/api/src/domains/connectors/connectors.repository.ts` (`getConnectionById`, `demo_only`-scoped claim) | No-tenant-filter lookup + demo_only guard | ✓ VERIFIED | `getConnectionById` at line 81 (`WHERE id = $1`, no `tenant_id`); `claimDueConnectionsForHealthCheck` joins `connector_definitions` and filters `demo_only = true` (line ~222). |
| `apps/api/src/domains/outlook/outlook.repository.ts` / `outlook.service.ts` | connections-backed CRUD + oauth2.ts delegation | ✓ VERIFIED (with Truth 5 regression) | Repointed correctly; refresh-failure handling regresses documented behavior. |
| `apps/api/src/domains/integrations/webhook.service.ts` / `webhook.controller.ts` / `integrations.routes.ts` | Per-connection secret resolution + `:connectionId` routing | ⚠️ HOLLOW (wired but real-traffic broken) | Logic is correct in isolation; wiring through `server.ts`'s Express pipeline is broken for Samsara (Truth 8) and no secret exists for new connections (Truth 9). |
| `apps/api/src/domains/yard/gate.public.routes.ts` | Public ANPR/OCR mount replacing deleted `webhookRoutes.ts` | ✓ VERIFIED | Exists, no `authenticateToken`, registers `/anpr` and `/ocr`, mounted at `/api/webhooks` in `server.ts`. |
| `apps/api/src/workers/telematics.worker.ts` | connections-backed sweep + secretBox (D-06) | ✓ VERIFIED | `decryptApiKey`/`EncryptedEnvelope` deleted; `extractApiKey` uses `secretBox.decryptSecret`. |
| `apps/api/src/scripts/backfill-connection-webhook-secrets.ts` | One-time idempotent D-08 backfill | ✓ VERIFIED (structurally; not live-executed this session) | Matches spec: selects samsara/geotab rows, skips rows with existing `webhook_secret`, never logs secret material. |
| `apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` | Real-DB CMIG-02 cross-tenant proof | ✓ VERIFIED (code-level); not independently re-executed | Correct fixture/assertion logic; blocked by unavailable DB credentials in this session. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `database/migrations/034_connector_reconciliation.sql` | `connections` | `INSERT INTO connections ... SELECT ... FROM integration_credentials / api_credentials` | ✓ WIRED | Both reconciliation INSERTs present, filtered/mapped correctly per Column Mapping tables. |
| `connectors/oauth2.ts` | `connectors.repository.ts` | `claimConnectionForRefresh` / `releaseLock` | ✓ WIRED | Confirmed by direct read + passing tests. |
| `outlook.service.ts` | `connectors/oauth2.ts` | delegated authorize/exchange/refresh calls | ✓ WIRED | `import { beginAuthorize, exchangeCode, ensureFreshToken as oauthEnsureFreshToken } from '../connectors/oauth2'` — all 3 used at the correct call sites. |
| `integrations.routes.ts` | `webhook.controller.ts` | `:connectionId` route param | ✓ WIRED (route shape) | Routes declared correctly; see Truth 8 for the runtime raw-body gap that breaks Samsara specifically. |
| `webhook.service.ts` | `connectors.repository.ts` | `getConnectionById`-based per-connection secret resolution | ✓ WIRED | `getConnectionWebhookSecret` calls `connectorsRepository.getConnectionById` and reads `webhook_secret` from decrypted `credentials_json`. |
| `server.ts` | `apps/api/src/domains/integrations/integrations.routes.ts` (via `domains/index.ts`) | `app.use('/api/v1', domainRouter)` → `router.use('/integrations', integrationsRouter)` | ✗ BROKEN (ordering) | `app.use(express.json())` (line 65) precedes `app.use('/api/v1', domainRouter)` (line 68) — every request under `/api/v1/integrations/webhooks/samsara/:connectionId` is body-parsed globally before `captureRawBody` can run. |
| `workers/telematics.worker.ts` | `connections` | `fetchActiveIntegrations` SELECT | ✓ WIRED | `connector_id IN ('samsara','geotab')`, `status='connected'`, `enabled=true`. |
| `domains/fleet/telematics.service.ts` | `connections` | `connectedProvider` SELECT | ✓ WIRED | Confirmed at line ~143. |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Non-DB unit test suite for all phase 41 files | `node --require ts-node/register --test src/domains/connectors/oauth2.test.ts src/domains/connectors/connectors.service.test.ts src/domains/outlook/outlook.repository.test.ts src/domains/outlook/outlook.service.test.ts src/domains/integrations/webhook.service.test.ts src/workers/telematics.worker.test.ts src/domains/integrations/integrations.repository.test.ts` | 24/24 pass | ✓ PASS |
| DB-backed CMIG-02 negative-test integration suite | `node --require ts-node/register --test src/domains/integrations/webhook.connection-secret.integration.test.ts` | `Error: SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string` (no reachable dev Postgres in this session) | ? SKIP — environment limitation, routed to Human Verification |
| Dead legacy files removed from disk | `ls apps/api/src/routes/`, `ls apps/api/src/services/`, `ls apps/api/src/controllers/` | `webhookRoutes.ts`, `integrationsRoutes.ts`, `integrationsController.ts`, `webhookService.ts`, `integrationService.ts` all absent | ✓ PASS |
| No dangling references to deleted symbols | `grep -rEn "integrationRegistry\|receiveWebhook" apps/api/src --include=*.ts` | 0 matches | ✓ PASS |
| Pre-phase-41 `ensureFreshToken` behavior (regression baseline) | `git show ab28ae6~1:apps/api/src/domains/outlook/outlook.service.ts` | Old code: `if (!res.ok) return creds;` (never throws) vs. new code: `throw new AppError(502, ...)` uncaught | ✗ FAIL — confirms Truth 5 regression |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| CMIG-01 | 41-03, 41-05 | Outlook migrated onto connector lifecycle, OAuth2 extracted, domain repointed | ⚠️ PARTIAL | Core migration verified; refresh-failure-handling regression (Truth 5) breaks a documented behavioral contract that predates this phase. |
| CMIG-02 | 41-04, 41-06, 41-07 (backfill) | Per-connection webhook secrets replace global secrets; negative cross-tenant test | ✗ BLOCKED | Per-connection secret *model* is correctly designed and unit-proven, but two defects (CR-01 raw-body wiring, CR-02 missing secret generation for new connections) mean the feature does not function for real traffic or for any connection created after this phase ships. |
| CMIG-03 | 41-01, 41-07 | Legacy tables reconciled + retired, fleet/telematics repointed | ✓ SATISFIED | Migration verified applied-correctly (structurally); all consumers (telematics.worker.ts, fleet/telematics.service.ts, integrations.repository.ts) repointed and tested. |

No orphaned requirements — REQUIREMENTS.md's 3 CMIG IDs all appear in at least one plan's `requirements` field, matching the 3 IDs the phase task specified.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `apps/api/src/server.ts` / `integrations.routes.ts` | 65 / 25-39 | Middleware-ordering defeats raw-body capture | 🛑 Blocker | Samsara webhook signature verification cannot succeed against real HTTP traffic (Truth 8) |
| `apps/api/src/domains/integrations/integrations.service.ts` | 33-54 | Missing webhook_secret generation on connect/re-save | 🛑 Blocker | Every new/re-saved Samsara/Geotab connection has non-functional webhooks (Truth 9) |
| `apps/api/src/domains/connectors/oauth2.ts` | 79-133 | Uncaught refresh failure breaks documented no-throw contract | 🛑 Blocker | Silent, invisible Outlook connection breakage; no reconnect prompt ever surfaces (Truth 5) |
| `apps/api/src/domains/integrations/webhook.service.ts` | 17-27 | `getConnectionWebhookSecret` doesn't verify `connection.connector_id` matches the route's expected provider | ⚠️ Warning | Latent cross-provider confusion risk (not currently exploitable — no other connector's shape happens to contain `webhook_secret`) — see review WR-01 |
| `apps/api/src/domains/outlook/outlook.repository.ts` / `integrations.repository.ts` | upsert methods | Reconnect/re-save upserts don't clear `locked_at`/`locked_by` and bypass the refresh lock | ⚠️ Warning | Possible stale-token overwrite race between an in-flight refresh and a concurrent reconnect — see review WR-02 |
| `apps/api/src/domains/integrations/integrations.routes.ts` | 25-39 | Manual raw-body stream reader has no error/size-limit handling | ⚠️ Warning | Once CR-01 is fixed, an aborted request could hang the middleware chain indefinitely — see review WR-03 |
| `apps/api/src/workers/email.worker.ts` | 23-25 | `Promise.allSettled` results never inspected/logged | ⚠️ Warning | Compounds Truth 5 — failures are completely invisible operationally — see review WR-04 |
| `apps/api/src/domains/integrations/webhook.service.ts` | 17-27, 36-93 | Disabling a connection doesn't stop its webhooks from being verified/processed | ⚠️ Warning | `connection.enabled` is never checked in the webhook-secret lookup — see review WR-05 |

No `TBD`/`FIXME`/`XXX` unresolved debt markers found in phase-41-modified files (the `// TODO: Replace stub with real...` comments in `integrations.service.ts`'s `fetchSamsaraLocation`/`fetchGeotabLocation` and `webhook.service.ts`'s `processSamsaraWebhook`/`processGeotabWebhook` predate this phase and are explicitly in-scope-as-stubs per D-05/CONTEXT.md — "real Samsara/Geotab connect UI or actual third-party API calls stay coming-soon/mocked").

### Human Verification Required

### 1. Full DB-backed test suite (including CMIG-02 negative-test integration suite)

**Test:** Run `node --require ts-node/register --test src/domains/integrations/webhook.connection-secret.integration.test.ts` (and ideally the full `npm test`) against a real dev Postgres instance with valid credentials, plus re-verify `034_connector_reconciliation.sql`'s row-count parity per Plan 41-01 Task 2's acceptance criteria.
**Expected:** All 3 cross-tenant tests pass (company B's secret rejected against company A's connection with 401; company A's own secret succeeds; unknown connection id returns 404); migration row counts reconcile exactly.
**Why human:** This verification session's Postgres connection failed with `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string` — no reachable dev database credentials were available in this sandboxed environment. The test's logic was read and assessed as correct, but it was not independently re-executed.

### 2. Real HTTP smoke test of the Samsara webhook route after the CR-01 fix

**Test:** Once the `express.json()`/`captureRawBody` ordering issue is fixed, send a real `POST /api/v1/integrations/webhooks/samsara/{connectionId}` request (with a body and a correctly-computed `X-Samsara-Signature` header) to a running server instance and confirm a 200 response.
**Expected:** The request authenticates successfully and returns 200 OK.
**Why human:** No test in the current suite exercises the full Express request pipeline for this route — `webhook.connection-secret.integration.test.ts` calls `verifySamsaraConnectionSignature` directly, which cannot detect a middleware-ordering defect. This must be confirmed with a live HTTP round-trip after the fix lands.

### Gaps Summary

Three CRITICAL defects (independently confirmed against the actual codebase, not merely trusted from `41-REVIEW.md`) undermine the phase's stated goal of closing "no cross-tenant webhook-spoofing risk":

1. **CR-01 (confirmed real):** `server.ts` mounts `express.json()` globally before the domain router that carries the Samsara webhook route. The route-local `captureRawBody` middleware can never see the raw body because the global parser has already consumed the stream. This means Samsara's HMAC signature verification — the mechanism CMIG-02 exists to build — cannot succeed against real HTTP traffic. The phase's own negative-test proof (`webhook.connection-secret.integration.test.ts`) calls the verification function directly and therefore never exercises this bug, so the gap was invisible to the phase's test suite.

2. **CR-02 (confirmed real):** `integrations.service.ts::saveIntegration` — the live, still-mounted "connect a provider" endpoint — never generates a `webhook_secret` for new or re-saved Samsara/Geotab connections. Only the one-time backfill script populates the field, and only for rows that existed when it was run once. This means the "per-connection encrypted secret generated at connect time" design (ROADMAP.md's literal Success Criterion 2 text) does not actually happen at connect time for any connection created after this phase ships — every such connection's webhooks 404 forever until someone manually re-runs the backfill script.

3. **CR-03 (confirmed real via git history comparison):** The pre-phase-41 `outlook.service.ts` genuinely never threw on a failed token refresh (`if (!res.ok) return creds;`). The new shared `connectors/oauth2.ts::ensureFreshToken` throws uncaught on the same failure, breaking three explicitly documented "never throws" contracts (`getFreshAccessToken`, `syncCalendar`, `syncEmails`) and silently breaking Outlook connections with zero operational visibility (`email.worker.ts`'s `Promise.allSettled` never inspects rejected results). This is a genuine regression this phase introduced, not a pre-existing issue, and it directly contradicts Plan 41-05's own must-have that Outlook "behaves identically to before."

Everything else in the phase is solid: the migration (`034_connector_reconciliation.sql`) is correct and idempotent, the dead legacy webhook catch-all is fully deleted with no parallel path, `fleet/telematics` is correctly repointed at `connections`, the lock-guarded OAuth2 refresh race (Pitfall 10) is genuinely fixed, and the per-connection webhook-secret *resolution* logic (as opposed to its generation and its wiring into the real HTTP pipeline) is correctly designed and unit-tested. All 24 runnable non-DB unit tests pass.

Given the decision tree (any FAILED truth → `gaps_found`), and that CR-01/CR-02 together mean the CMIG-02 webhook migration does not actually function end-to-end for real traffic or for any newly-created connection, this phase is **not ready to proceed to Phase 42** without addressing at least CR-01 and CR-02. CR-03 is a serious but slightly less phase-goal-critical regression (it affects Outlook reliability/observability, not cross-tenant spoofing risk directly) but should also be fixed before this phase is considered done, since it violates an explicit must-have in Plan 41-05.

---

_Verified: 2026-07-29_
_Verifier: Claude (gsd-verifier)_
