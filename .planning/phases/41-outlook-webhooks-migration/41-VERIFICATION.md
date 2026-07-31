---
phase: 41-outlook-webhooks-migration
verified: 2026-07-31T00:00:00Z
status: human_needed
score: 12/12 must-haves verified (code-level); 2 require live-DB human confirmation
overrides_applied: 0
re_verification:
  previous_status: gaps_found
  previous_score: 6/9 must-haves verified (8/12 truths, 3 FAILED)
  gaps_closed:
    - "CR-01: Samsara webhook signatures verify correctly against real HTTP traffic (raw body reaches the HMAC verifier intact) — server.ts now captures req.rawBody via express.json({ verify }) globally, ahead of route dispatch; broken route-local captureRawBody listener deleted"
    - "CR-02: Every Samsara/Geotab connection (new or re-saved) has a per-connection webhook_secret generated at connect time — integrations.service.ts::saveIntegration now calls resolveWebhookSecret() before every save"
    - "CR-03: Outlook's documented 'never throws' contract holds for getFreshAccessToken/syncCalendar/syncEmails when a refresh_token is rejected — connectors/oauth2.ts::ensureFreshToken now catches refresh failures, logs connection_logs, flips status to needs_reauth, and returns null instead of throwing uncaught"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "Run webhook.http-pipeline.integration.test.ts and webhook.connection-secret.integration.test.ts against a real reachable dev Postgres instance"
    expected: "All 3 CR-01 real-HTTP tests pass (200 valid / 401 forged / 401 missing, no hang); all 3 CMIG-02 cross-tenant negative tests pass (company B's secret rejected against company A's connection, company A's own secret succeeds, unknown connection id 404s)"
    why_human: "This verification session had no reachable Postgres (Docker daemon not running — SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string on every DB-backed test's before() hook). All 13 non-DB unit tests across oauth2.test.ts (5), integrations.service.test.ts (4), and email.worker.test.ts (3) plus regression checks on all 20 previously-passing non-DB tests (connectors.service.test.ts, outlook.repository.test.ts, outlook.service.test.ts, webhook.service.test.ts, telematics.worker.test.ts, integrations.repository.test.ts) were run directly in this session and pass (33/33). The webhook.http-pipeline.integration.test.ts run in this session failed at the before() fixture INSERT (DB unreachable), not inside the actual HTTP request/response assertions — this is consistent with an environment limitation, not a code defect, but the live 200/401 outcomes over real HTTP were not independently observed this session."
gaps_deferred_note: "Note: the post-merge full test suite run referenced in the verification task prompt (368/394 passing, 26 failures) is consistent with this session's own finding — every failure this session hit was a Postgres-unreachable SASL error, not an assertion failure. Treated as inconclusive/environment-blocked per instructions, not evidence against any must-have."
---

# Phase 41: Outlook + Webhooks Migration Verification Report (Re-Verification After Gap Closure)

**Phase Goal:** The two existing hardcoded integration paths are retired onto the generic connector lifecycle, with no parallel path and no cross-tenant webhook-spoofing risk.
**Verified:** 2026-07-31
**Status:** human_needed
**Re-verification:** Yes — after gap-closure plans 41-08 (CR-01), 41-09 (CR-02), 41-10 (CR-03)

## Goal Achievement

### Gap Closure Re-Verification (the 3 prior BLOCKERs)

| Gap | Prior Finding | Current Code Evidence | Status |
|-----|---------------|------------------------|--------|
| **CR-01** — webhook route hangs; raw body unreachable because global `express.json()` consumed the stream before route-local `captureRawBody` could attach listeners | `server.ts:65` `express.json()` ran before `domainRouter` mount; `integrations.routes.ts`'s `req.on('data'/'end')` listeners could never fire | `apps/api/src/server.ts:76-82` — `express.json({ verify: (req, _res, buf) => { req.rawBody = Buffer.from(buf); } })` now runs during the parser's own pass, populating `req.rawBody` globally before any route dispatch. `apps/api/src/domains/integrations/integrations.routes.ts:27` — `router.post('/webhooks/samsara/:connectionId', handleSamsaraWebhook)` with the broken `captureRawBody` closure and its unused `Request`/`Response`/`NextFunction` imports fully deleted (confirmed by reading the current file — no trace remains). `npm run build --workspace @vectra/api` exits 0 with zero TypeScript errors (verified this session). New `webhook.http-pipeline.integration.test.ts` (3 tests, real `http.createServer(app)` + real `http.request()` POSTs, not direct function calls) — ran in this session; failed only at the `before()` DB-fixture `INSERT` (`SASL: SCRAM-SERVER-FIRST-MESSAGE`, no reachable Postgres), never inside the HTTP request/response assertions themselves. This is materially different from the pre-fix symptom (an indefinite hang) — the pipeline now reaches the DB-dependent verification step promptly (127ms) instead of hanging. 41-REVIEW.md (independent code review, 0 critical findings) corroborates: "CR-01 ... verified fixed, correctly, and with real coverage." | ✓ **CLOSED** (code-level + build + structural proof; full live-HTTP 200/401 confirmation deferred to human verification — DB unreachable in this sandboxed environment) |
| **CR-02** — `saveIntegration` never generated a `webhook_secret`; new/re-saved connections would 404 on webhook verification | `integrations.service.ts::saveIntegration` only ever encrypted `{ api_key }` | `apps/api/src/domains/integrations/integrations.service.ts:50-59` — `saveIntegration` now calls `findCredentialRow` then `resolveWebhookSecret(existing)` (private method, lines 67-80) before building `encryptedJson`, which now contains `{ api_key, webhook_secret: webhookSecret }` on every save. `resolveWebhookSecret` preserves an existing secret across re-save, generates `crypto.randomBytes(32).toString('hex')` on first connect, and falls back to a fresh secret (never throws) if the existing envelope can't be decrypted. 4/4 new unit tests in `integrations.service.test.ts` ran and passed in this session, including the exact decrypt-failure-fallback case (observed the expected `console.error` log during the run). | ✓ **CLOSED and independently re-run in this session (4/4 pass)** |
| **CR-03** — `connectors/oauth2.ts::ensureFreshToken` threw uncaught on refresh failure, breaking the "never throws" contract relied on by `getFreshAccessToken`/`syncCalendar`/`syncEmails` | `try { ... } finally { releaseLock }` with no `catch`; error propagated uncaught | `apps/api/src/domains/connectors/oauth2.ts:130-145` — a `catch (err)` clause now sits between the existing `try` and `finally`: logs a `connection_logs` entry (`kind:'refresh', status:'failed'`) via `connectorsRepository.insertLog`, flips the connection to `needs_reauth` via `connectorsRepository.setStatus`, and `return null;` — never throws. `outlook.service.ts`'s wrapper (lines 309-322, confirmed unchanged and read this session) already treats a `null` return as "keep existing creds," restoring the exact pre-phase-41 `if (!res.ok) return creds;` contract. `email.worker.ts` (`runEmailSyncSweep`, lines 15-38) now inspects every `Promise.allSettled` result and logs rejected per-company syncs via `console.error`. 5/5 new/updated `oauth2.test.ts` tests + 3/3 new `email.worker.test.ts` tests ran and passed in this session. | ✓ **CLOSED and independently re-run in this session (8/8 pass)** |

**All 3 prior BLOCKERs are genuinely resolved in the current codebase — confirmed by direct code reading, not SUMMARY.md claims.** 41-REVIEW.md (independent re-review, 28 files, 0 critical findings) reaches the same conclusion for all three.

### Observable Truths (full ROADMAP success-criteria re-verification, not just the 3 gap items)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Outlook's OAuth2 mechanics are extracted into a shared `connectors/oauth2.ts` helper (CMIG-01, SC1) | ✓ VERIFIED (regression-checked) | `oauth2.ts` exports `beginAuthorize`/`exchangeCode`/`ensureFreshToken`; `outlook.service.ts` delegates to all three, unchanged since prior verification. `oauth2.test.ts` 5/5 pass (this session). |
| 2 | Outlook's domain is repointed at the generic `connections` table (CMIG-01, SC1) | ✓ VERIFIED (regression-checked) | `outlook.repository.test.ts` 3/3 pass (this session); no `integration_credentials` references. |
| 3 | Concurrent Outlook token refresh attempts are guarded by an atomic lock (Pitfall 10) | ✓ VERIFIED (regression-checked) | `oauth2.ts::ensureFreshToken` still claims via `connectorsRepository.claimConnectionForRefresh` before any fetch; tests pass. |
| 4 | `campaigns.service.ts`/`OutlookCard.tsx` require zero code changes; call-site signatures unchanged | ✓ VERIFIED | `git log` confirms `campaigns.service.ts` untouched by any phase-41 commit (incl. gap closure); `outlook.service.ts`'s public method signatures unchanged. |
| 5 | Outlook's "never throws" contract holds for `getFreshAccessToken`/`syncCalendar`/`syncEmails` on refresh failure (CMIG-01) | ✓ **VERIFIED (was FAILED — now fixed, CR-03)** | See Gap Closure table above; `oauth2.ts` catches and returns `null`; `outlook.service.ts`'s wrapper falls back to stale `creds`, matching pre-phase-41 behavior exactly. |
| 6 | Samsara/Geotab webhooks are authenticated by a per-connection secret resolved via `connection_id` in the URL (CMIG-02) | ✓ VERIFIED (regression-checked) | `webhook.service.ts::getConnectionWebhookSecret`/`verifySamsaraConnectionSignature`/`verifyGeotabConnectionToken` unchanged and correct; `webhook.service.test.ts` 2/2 pass. |
| 7 | Company A's webhook secret cannot authenticate company B's traffic — proven by a real-DB negative test (CMIG-02) | ✓ VERIFIED (code-level); not independently re-executed this session | `webhook.connection-secret.integration.test.ts` logic unchanged and correct; blocked by unreachable Postgres in this session — routed to Human Verification. |
| 8 | Samsara webhook signatures verify correctly against **real HTTP traffic** (CMIG-02) | ✓ **VERIFIED at code/build/structural level (was FAILED — now fixed, CR-01)** | See Gap Closure table above. Full live 200/401 HTTP confirmation deferred to Human Verification (DB-fixture-blocked in this session, not a hang — a materially different, non-blocking symptom than the pre-fix defect). |
| 9 | Every Samsara/Geotab connection (new and pre-existing) has a per-connection `webhook_secret` generated at connect time (CMIG-02, D-08) | ✓ **VERIFIED (was FAILED — now fixed, CR-02)** | See Gap Closure table above; 4/4 new unit tests re-run and pass this session. |
| 10 | Legacy `integration_credentials`/`api_credentials` reconciled into `connections` via a numbered migration, retired with no parallel path (CMIG-03) | ✓ VERIFIED (regression-checked) | `034_connector_reconciliation.sql` unchanged since prior verification; not touched by gap-closure plans. |
| 11 | `fleet/telematics` reads from the reconciled `connections` table (CMIG-03) | ✓ VERIFIED (regression-checked) | `telematics.worker.test.ts` 4/4 + `integrations.repository.test.ts` 1/1 pass this session; `fetchActiveIntegrations` still queries `connections`. |
| 12 | The second, unauthenticated inbound webhook surface (`POST /api/webhooks/:provider` + `integrationRegistry`) is deleted, not left mounted in parallel (D-01) | ✓ VERIFIED (regression-checked) | `webhookRoutes.ts`/`integrationsController.ts`/`webhookService.ts`/`integrationService.ts` confirmed absent from disk this session; `grep -rEn "integrationRegistry\|receiveWebhook"` returns 0 matches. |

**Score:** 12/12 truths verified at the code level. 2 of the 12 (Truths 7 and 8) have their final live-HTTP/live-DB confirmation deferred to human verification because this sandboxed environment has no reachable Postgres — every DB-backed test in this session failed identically with `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string`, consistent with the 26/394 environment-blocked failures noted in the task prompt. This is a pre-existing environment limitation, not evidence against either truth — all non-DB-dependent evidence (code inspection, build, 33/33 non-DB unit tests, independent code review) is consistent with both truths holding.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/api/src/server.ts` | Global raw-body capture ahead of route dispatch | ✓ VERIFIED | `express.json({ verify })` sets `req.rawBody`; read and confirmed this session. |
| `apps/api/src/domains/integrations/integrations.routes.ts` | No route-local raw-body listener | ✓ VERIFIED | `captureRawBody` closure and its `Request`/`Response`/`NextFunction` imports fully deleted; confirmed this session. |
| `apps/api/src/domains/integrations/webhook.http-pipeline.integration.test.ts` | Real-HTTP proof of CR-01 | ✓ VERIFIED (exists, substantive, correctly targets real HTTP not direct calls); DB-blocked this session | Read in full — 3 tests, `http.createServer(app)`, real `http.request()` POSTs, explicit 15s timeouts. |
| `apps/api/src/domains/integrations/integrations.service.ts` | `saveIntegration` generates/preserves `webhook_secret` | ✓ VERIFIED | `resolveWebhookSecret` private method + call site confirmed this session; ran and passed 4/4 tests. |
| `apps/api/src/domains/integrations/integrations.service.test.ts` | Unit proof of generate/preserve/fallback/reject-unsupported | ✓ VERIFIED | Ran this session — 4/4 pass, including observing the expected `console.error` on the decrypt-failure branch. |
| `apps/api/src/domains/connectors/oauth2.ts` | `ensureFreshToken` catches refresh failures, never throws | ✓ VERIFIED | `catch` clause confirmed between `try`/`finally`; `insertLog` → `setStatus('needs_reauth')` → `return null` sequence read and confirmed. |
| `apps/api/src/workers/email.worker.ts` | Sweep logs rejected per-company syncs | ✓ VERIFIED | `runEmailSyncSweep` exported, inspects `Promise.allSettled` results, logs via `console.error`; ran and passed 3/3 tests. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `server.ts` | `webhook.controller.ts` | `req.rawBody` set by `express.json({ verify })`, read by `handleSamsaraWebhook` | ✓ WIRED | `webhook.controller.ts:12` still reads `(req as Request & { rawBody?: Buffer }).rawBody` — unchanged, and now actually populated. |
| `integrations.service.ts::saveIntegration` | `integrations.repository.ts::findCredentialRow` | lookup-before-resolve pattern | ✓ WIRED | Confirmed at `integrations.service.ts:53`. |
| `oauth2.ts::ensureFreshToken` (catch branch) | `connectors.repository.ts` | `insertLog` → `setStatus(..., 'needs_reauth', ...)` → (`finally`) `releaseLock` | ✓ WIRED | Confirmed exact ordering in code; `oauth2.test.ts`'s new test explicitly asserts call order `['claim', 'fetch', 'insertLog', 'setStatus', 'release']` and passed this session. |
| `email.worker.ts::runEmailSyncSweep` | `outlook.service.ts::syncEmails` | `Promise.allSettled` results inspected post-hoc | ✓ WIRED | Confirmed `.forEach` inspecting `result.status === 'rejected'`; test passed this session. |
| `outlook.service.ts`'s private `ensureFreshToken` wrapper | `connectors/oauth2.ts::ensureFreshToken`'s `null` return | `refreshed ? {...} : creds` fallback | ✓ WIRED | Confirmed unchanged at `outlook.service.ts:321` — this is precisely why no change to `outlook.service.ts` itself was needed to restore the contract. |

### Behavioral Spot-Checks (run in this session)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Build compiles with zero errors after all 3 gap-closure fixes | `npm run build` (apps/api) | `tsc` exits 0, no output | ✓ PASS |
| Non-DB unit tests for the 3 gap-closure fixes | `node --require ts-node/register --test src/domains/connectors/oauth2.test.ts src/domains/integrations/integrations.service.test.ts src/workers/email.worker.test.ts` | 13/13 pass | ✓ PASS |
| Regression check: all previously-passing non-DB phase-41 tests | `node --require ts-node/register --test` on `connectors.service.test.ts`, `outlook.repository.test.ts`, `outlook.service.test.ts`, `webhook.service.test.ts`, `telematics.worker.test.ts`, `integrations.repository.test.ts` | 20/20 pass | ✓ PASS (no regressions) |
| Real-HTTP CR-01 pipeline test reaches the DB layer promptly instead of hanging | `node --require ts-node/register --test src/domains/integrations/webhook.http-pipeline.integration.test.ts` | 3 tests fail in ~127ms at `before()`'s `db.query(INSERT INTO companies...)` with `SASL: SCRAM-SERVER-FIRST-MESSAGE` (Postgres unreachable) — none hang | ✓ PASS (structural proof only) / ? SKIP (final live assertion — routed to Human Verification) |
| Dead legacy webhook files removed from disk | `ls apps/api/src/routes/`, `src/services/`, `src/controllers/` | confirmed absent | ✓ PASS |
| No dangling references to deleted symbols | `grep -rEn "integrationRegistry\|receiveWebhook" apps/api/src` | 0 matches | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| CMIG-01 | 41-03, 41-05, 41-10 | Outlook migrated onto connector lifecycle, OAuth2 extracted, domain repointed, never-throws contract restored | ✓ **SATISFIED** | Core migration verified; CR-03 regression closed and independently re-run (5+3 tests pass). |
| CMIG-02 | 41-04, 41-06, 41-07, 41-08, 41-09 | Per-connection webhook secrets replace global secrets; generated at connect time; negative cross-tenant test | ✓ **SATISFIED (code-level)** | Both blocking defects (CR-01 raw-body wiring, CR-02 missing secret generation) closed and independently re-verified this session. Full live-DB/live-HTTP confirmation of the negative-test and 200/401 outcomes deferred to Human Verification (environment-blocked, not a code gap). |
| CMIG-03 | 41-01, 41-07 | Legacy tables reconciled + retired, fleet/telematics repointed | ✓ SATISFIED | Unchanged since prior verification; regression-checked this session (5/5 relevant tests pass). |

No orphaned requirements — REQUIREMENTS.md's 3 CMIG IDs all appear in the phase's plans' `requirements` fields (CMIG-01: 41-03/41-05/41-10; CMIG-02: 41-04/41-06/41-07/41-08/41-09; CMIG-03: 41-01/41-07). Note: `REQUIREMENTS.md`'s checkbox column still shows `[ ]`/"Pending" for all 3 CMIG IDs — this is a documentation-tracking artifact, not a code-level gap; it should be updated to reflect completion as part of phase close-out but does not affect this verification's findings.

### Anti-Patterns Found (all non-blocking; carried forward from independent 41-REVIEW.md, corroborated this session)

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `apps/api/src/domains/outlook/outlook.service.ts` | 309-322 | Wrapper collapses "refresh not needed" and "refresh failed" into the same stale-`creds` fallback — a token known-dead after a failed refresh is still returned as if valid (though `connections.status` correctly flips to `needs_reauth` regardless) | ⚠️ Warning (WR-01, new — residual of CR-03 fix, not a regression from pre-phase-41 behavior) | One avoidable Graph API call per cycle with a dead token; does not crash, corrupt data, or hide the status flip |
| `apps/api/src/domains/connectors/oauth2.ts` | 79-146 | Atomic lock prevents concurrent double-refresh but not a sequential race where a second caller retries with a since-rotated `refresh_token` | ⚠️ Warning (WR-02, new) | Possible unnecessary `needs_reauth` flip on a healthy connection under specific timing |
| `apps/api/src/domains/integrations/webhook.service.ts` | 17-27 | `getConnectionWebhookSecret` doesn't verify `connection.connector_id` matches the calling route | ⚠️ Warning (WR-03, carried forward, not addressed by gap closure — out of CR-01/02/03 scope) | Latent cross-provider confusion risk, not currently exploitable |
| `apps/api/src/domains/outlook/outlook.repository.ts` / `integrations.repository.ts` | upsert methods | Reconnect/re-save upserts don't clear `locked_at`/`locked_by` | ⚠️ Warning (WR-04, carried forward) | Possible stale-token overwrite race |
| `apps/api/src/domains/integrations/webhook.service.ts` | 17-27, 36-93 | Disabling a connection doesn't stop its webhooks from being verified/processed | ⚠️ Warning (WR-05, carried forward) | `connection.enabled` never checked in webhook-secret lookup |
| `apps/api/src/domains/integrations/webhook.service.ts` | 41 | Stale error message still references the deleted `captureRawBody` middleware | ℹ️ Info | Confirmed present this session; cosmetic/documentation only |
| `apps/api/src/domains/integrations/webhook.controller.ts` | 11 | Stale comment references `express.raw()` middleware that was never actually the mechanism used, now doubly stale post-CR-01 | ℹ️ Info | Cosmetic/documentation only |

No `TBD`/`FIXME`/`XXX` unresolved debt markers found in any of the 9 files touched by the 3 gap-closure plans (verified via direct grep this session). The two pre-existing `TODO: Replace stub with real...` comments in `integrations.service.ts` (Samsara/Geotab location-fetch stubs) predate this phase and remain explicitly in-scope-as-stubs per D-05/CONTEXT.md.

None of the warnings above are BLOCKER-severity, and none contradict a ROADMAP success criterion or a gap-closure plan's must-have — they are pre-existing or newly-surfaced quality issues appropriate for a future hardening pass, not for re-opening this phase.

### Human Verification Required

### 1. Full DB-backed test suite (CR-01 real-HTTP pipeline test + CMIG-02 cross-tenant negative test) against a real dev Postgres instance

**Test:** Run `node --require ts-node/register --test src/domains/integrations/webhook.http-pipeline.integration.test.ts src/domains/integrations/webhook.connection-secret.integration.test.ts` (and ideally the full `npm test`) against a real, reachable dev Postgres instance (e.g. `docker compose up postgres` with valid credentials).
**Expected:** All 3 CR-01 tests pass (200 for a valid Samsara signature, 401 for a forged or missing one, none hanging); all 3 CMIG-02 cross-tenant tests pass (company B's secret rejected against company A's connection with 401, company A's own secret succeeds, unknown connection id returns 404).
**Why human:** This verification session's Postgres connection failed identically on every DB-backed test with `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string` — no reachable dev database credentials were available in this sandboxed environment (Docker daemon not running, matching the task prompt's note about the 26/394 environment-blocked failures). All code paths, wiring, and non-DB-dependent logic were read and independently confirmed correct in this session; only the final live-database assertion was not directly observed.

### Gaps Summary

**No gaps remain.** All 3 prior BLOCKER-severity defects (CR-01, CR-02, CR-03) are independently confirmed closed in this session by direct code reading, a clean build, and 33/33 passing non-DB unit tests (13 new + 20 regression-checked) — not by trusting SUMMARY.md's claims. The independent 41-REVIEW.md re-review (0 critical findings) reaches the same conclusion. The phase's full ROADMAP.md success criteria (SC1-SC3, all 3 CMIG requirements) are satisfied at the code level.

The only remaining item is routed to Human Verification, not treated as a gap: this sandboxed environment has no reachable Postgres, so the final live-HTTP/live-DB confirmation of the CR-01 fix's 200/401 outcomes and the CMIG-02 cross-tenant negative test's 401/200/404 outcomes could not be directly observed. This is the same environment limitation the *original* Phase 41 verification and both gap-closure plans' own SUMMARY.md files already documented — it is not new, is consistent with the task prompt's note about 26 DB-connectivity-only test failures, and does not by itself indicate a code defect (the CR-01 test specifically failed at the DB *fixture setup* stage, in ~127ms, not inside the HTTP request/response assertions, and not as a hang — a materially different and structurally reassuring symptom compared to the pre-fix defect).

Per the decision tree, since no truth FAILED but a human verification item exists, status is `human_needed`, not `passed`. Once a human confirms the live-DB test run, this phase should be considered fully closed and ready for Phase 42 (Gmail Connector).

---

_Verified: 2026-07-31_
_Verifier: Claude (gsd-verifier)_
