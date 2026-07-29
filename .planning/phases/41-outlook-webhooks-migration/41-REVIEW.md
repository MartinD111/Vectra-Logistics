---
phase: 41-outlook-webhooks-migration
reviewed: 2026-07-29T00:00:00Z
depth: standard
files_reviewed: 26
files_reviewed_list:
  - apps/api/src/domains/connectors/connectors.repository.ts
  - apps/api/src/domains/connectors/connectors.service.test.ts
  - apps/api/src/domains/connectors/connectors.service.ts
  - apps/api/src/domains/connectors/connectors.types.ts
  - apps/api/src/domains/connectors/oauth2.test.ts
  - apps/api/src/domains/connectors/oauth2.ts
  - apps/api/src/domains/fleet/telematics.service.ts
  - apps/api/src/domains/integrations/integrations.repository.test.ts
  - apps/api/src/domains/integrations/integrations.repository.ts
  - apps/api/src/domains/integrations/integrations.routes.ts
  - apps/api/src/domains/integrations/integrations.service.ts
  - apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts
  - apps/api/src/domains/integrations/webhook.controller.ts
  - apps/api/src/domains/integrations/webhook.service.test.ts
  - apps/api/src/domains/integrations/webhook.service.ts
  - apps/api/src/domains/outlook/outlook.repository.test.ts
  - apps/api/src/domains/outlook/outlook.repository.ts
  - apps/api/src/domains/outlook/outlook.service.ts
  - apps/api/src/domains/outlook/outlook.types.ts
  - apps/api/src/domains/yard/gate.controller.ts
  - apps/api/src/domains/yard/gate.public.routes.ts
  - apps/api/src/scripts/backfill-connection-webhook-secrets.ts
  - apps/api/src/server.ts
  - apps/api/src/workers/telematics.worker.test.ts
  - apps/api/src/workers/telematics.worker.ts
  - database/migrations/034_connector_reconciliation.sql
findings:
  critical: 3
  warning: 5
  info: 0
  total: 8
status: issues_found
---

# Phase 41: Code Review Report

**Reviewed:** 2026-07-29T00:00:00Z
**Depth:** standard
**Files Reviewed:** 26
**Status:** issues_found

## Summary

The connector-registry formalization (migration 034), the shared lock-guarded OAuth2 helper (`connectors/oauth2.ts`), and the deletion of the legacy unauthenticated webhook mount are all solid — the row-level-lock CTE/UPDATE patterns are correctly atomic, the migration is idempotent and non-destructive, and the cross-tenant webhook-secret isolation is genuinely proven at the DB level by `webhook.connection-secret.integration.test.ts`.

However, three defects undermine the phase's core promises and would ship broken or silently-degraded behavior:

1. The Samsara webhook route's raw-body capture is defeated by Express middleware ordering — `express.json()` is registered globally in `server.ts` *before* the domain router, so by the time the route-local `captureRawBody` middleware runs, the request stream has already been fully consumed by the global JSON parser. Samsara HMAC verification will never succeed.
2. `integrations.service.ts::saveIntegration` (the standard "connect a provider" endpoint) never generates a `webhook_secret` for new or re-saved Samsara/Geotab connections — only the one-time backfill script populates it for pre-existing rows. Every connection created after this ships has no secret, so its inbound webhooks 404 forever.
3. The new shared `connectors/oauth2.ts::ensureFreshToken` lets refresh failures propagate uncaught and never persists a `needs_reauth` status, which breaks the explicit "never throws" contract documented on `outlook.service.ts`'s `getFreshAccessToken`/`syncCalendar`/`syncEmails`, and — combined with `email.worker.ts`'s un-inspected `Promise.allSettled` — makes broken Outlook connections fail completely silently.

See Critical Issues below for details and fixes; Warnings cover secondary lock/isolation gaps in the same areas.

## Critical Issues

### CR-01: Samsara webhook raw-body capture never runs — global `express.json()` already drained the stream

**File:** `apps/api/src/server.ts:65` (global `app.use(express.json())`) and `apps/api/src/domains/integrations/integrations.routes.ts:25-41` (`captureRawBody`)

**Issue:** `server.ts` registers `express.json()` globally *before* mounting `domainRouter` (`app.use(express.json())` at line 65, `app.use("/api/v1", domainRouter)` at line 68). Every request — including `POST /api/v1/integrations/webhooks/samsara/:connectionId` — is fully parsed by the global JSON body-parser first, which consumes the entire underlying request stream and emits `'end'`.

`integrations.routes.ts`'s route-local `captureRawBody` middleware then attaches its own `req.on('data', …)` / `req.on('end', …)` listeners, assuming the stream hasn't been read yet:
```ts
const captureRawBody = (req: Request, _res: Response, next: NextFunction): void => {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => { ... next(); });
};
```
Because the underlying Node stream already emitted `'end'` inside the global JSON parser, these listeners are attached *after* the stream is in its ended state — `'data'` will never fire again and `'end'` will never re-fire for a newly-attached listener. `next()` is therefore never called and the request hangs until the client or a proxy times it out. Even in the best case (some proxy/framework quirk causes `chunks` to stay empty instead of hanging), `rawBody` would be `Buffer.alloc(0)` — an empty but truthy Buffer, so the `if (!rawBody) throw …` guard in `verifySamsaraConnectionSignature` doesn't catch it — and the HMAC would be computed over the wrong (empty) body, so every legitimate Samsara signature fails with 401.

This single-handedly defeats CMIG-02's whole point for Samsara: the per-connection webhook signature check documented as "closing a cross-tenant webhook-spoofing gap" cannot pass for real traffic. No test in this phase exercises the full Express pipeline (`webhook.connection-secret.integration.test.ts` calls `verifySamsaraConnectionSignature` directly, bypassing the routing/middleware layer entirely), so this was never caught.

**Fix:** Capture the raw body via `express.json()`'s own `verify` option (scoped to the webhook route only, mounted *before* the global JSON parser touches it), e.g.:
```ts
// integrations.routes.ts
const rawBodySaver = (req: Request, _res: Response, buf: Buffer) => {
  (req as Request & { rawBody?: Buffer }).rawBody = buf;
};
router.post(
  '/webhooks/samsara/:connectionId',
  express.json({ verify: rawBodySaver }),
  handleSamsaraWebhook,
);
```
and ensure this route (or an `express.raw()`-based variant) is registered **before** `app.use(express.json())` runs for it — either by excluding `/api/*/integrations/webhooks/*` from the global JSON parser, or by mounting the webhook router ahead of the global parser in `server.ts`.

### CR-02: New/updated Samsara & Geotab connections never get a `webhook_secret` — webhook verification 404s forever

**File:** `apps/api/src/domains/integrations/integrations.service.ts:33-54` (`saveIntegration`), `apps/api/src/domains/integrations/integrations.repository.ts:72-99` (`upsertCredential`)

**Issue:** `saveIntegration` only ever encrypts `{ api_key }`:
```ts
const encryptedJson = encrypt(JSON.stringify({ api_key }));
return integrationsRepository.upsertCredential(companyId, provider, encryptedJson);
```
No `webhook_secret` is ever generated or merged in. `webhook.service.ts::getConnectionWebhookSecret` requires `creds.webhook_secret` to be truthy or it returns `null`, which makes `verifySamsaraConnectionSignature`/`verifyGeotabConnectionToken` throw `404 No connection found for this webhook URL` for that connection's webhooks — permanently, until someone manually re-runs `backfill-connection-webhook-secrets.ts` (which explicitly skips rows that already have *any* `webhook_secret`, so it can't "top up" newly created secret-less rows created after its one-time run without being re-run again, and it still won't run automatically going forward).

In other words: the "closes the cross-tenant webhook-spoofing gap" fix only covers connections that existed at migration time. Every company that connects Samsara/Geotab for the first time (or re-saves their key) from this point forward gets a connection with no working webhooks at all.

**Fix:** Generate a per-connection `webhook_secret` the same way the backfill script does, inside `saveIntegration`, and merge it into the encrypted payload — generating a fresh one only when the row doesn't already have one (preserve on key-rotation re-save):
```ts
const existing = await integrationsRepository.findCredentialRow(companyId, provider);
let webhookSecret = existing ? safeExtractWebhookSecret(existing.credentials_json) : null;
if (!webhookSecret) webhookSecret = crypto.randomBytes(32).toString('hex');
const encryptedJson = encrypt(JSON.stringify({ api_key, webhook_secret: webhookSecret }));
```

### CR-03: OAuth2 refresh failures propagate uncaught, breaking Outlook's documented "never throws" contract and hiding broken connections forever

**File:** `apps/api/src/domains/connectors/oauth2.ts:79-133` (`ensureFreshToken`), `apps/api/src/domains/outlook/outlook.service.ts:153-159, 169-219, 230-301, 309-322`, `apps/api/src/workers/email.worker.ts:23-25`

**Issue:** `connectors/oauth2.ts::ensureFreshToken` throws `AppError(502, 'Token refresh failed')` (or any other error from the `fetch`/`onRefreshed` calls) straight through — the only error handling is a `finally` block that releases the lock:
```ts
try {
  ... // fetch, may throw
  await onRefreshed(refreshed);
  return refreshed;
} finally {
  await connectorsRepository.releaseLock(tenantId, connectionId);
}
```
Unlike `connectors.service.ts`'s own `ensureFreshToken` (the demo-connector implementation, D-10), there is no `catch` here that records a `connection_logs` entry or calls `setStatus(..., 'needs_reauth', message)`. The lock is released cleanly, but the connection's `status` and `last_error` are never updated on a real refresh failure.

`outlook.service.ts`'s private `ensureFreshToken` wrapper (line 309) calls the shared helper with no `try`/`catch` either, and its three public callers all document a no-throw contract explicitly in their JSDoc:
- `getFreshAccessToken` (line 151): "**never throws**, so callers can degrade gracefully instead of failing a whole flow."
- `syncCalendar` (line 168): "**never throws** into a scheduled/best-effort caller's happy path."
- `syncEmails` (line 228): "**never throws** into a scheduled/best-effort caller's happy path."

All three violate their own contract the moment a refresh_token is rejected by Microsoft (expired/revoked consent, the single most common real-world OAuth failure mode). Concretely:
- `campaigns.service.ts` calls `outlookService.getFreshAccessToken(companyId)` directly (not wrapped in try/catch there either) — a broken mailbox connection will throw out of a campaign-send flow instead of degrading.
- `email.worker.ts`'s scheduled sweep wraps calls in `Promise.allSettled` (line 23-25) but never inspects the settled results, so the rejection is silently swallowed with **no log line at all** — contrast with `telematics.worker.ts`'s `sweepCompany`, which explicitly catches and `console.error`s per-company failures.

Net effect: once a company's Outlook refresh_token stops working, `connections.status` stays `'connected'` forever (nothing ever transitions it to `needs_reauth`), the UI never surfaces a reconnect prompt, and the scheduled sync silently no-ops every 15 minutes with zero operational visibility.

**Fix:** Either (a) have `connectors/oauth2.ts::ensureFreshToken` catch refresh failures itself and call `connectorsRepository.setStatus(tenantId, connectionId, 'needs_reauth', message)` + an `insertLog` entry before releasing the lock (mirroring `connectors.service.ts`'s D-10 pattern), so every caller — Outlook now, Gmail in Phase 42 — gets this for free; or (b) wrap each call site in `outlook.service.ts` in a `try/catch` that persists the failure status and returns the documented graceful-degradation value. Option (a) is preferable since it's the one shared helper meant to serve every future OAuth2 connector.

## Warnings

### WR-01: Webhook secret lookup doesn't verify the connection's provider matches the route

**File:** `apps/api/src/domains/integrations/webhook.service.ts:17-27`

**Issue:** `getConnectionWebhookSecret(connectionId)` looks up the connection by id alone and returns its `webhook_secret` field if present, with no check that `connection.connector_id` is actually `'samsara'` (for `verifySamsaraConnectionSignature`) or `'geotab'` (for `verifyGeotabConnectionToken`). Today no other connector's credential shape happens to contain a `webhook_secret` key, so this is not currently exploitable, but it's a latent cross-provider confusion gap: a future connector (or a bug that copies fields between credential shapes) could let a Samsara webhook URL authenticate against a Geotab (or any other) connection's secret.

**Fix:** Assert `connection.connector_id === 'samsara'` / `'geotab'` inside `getConnectionWebhookSecret` (or pass the expected provider in and check it there), returning `null` (→ 404) on mismatch just like a missing connection.

### WR-02: Reconnect/re-save upserts bypass the refresh lock and never clear stale locks

**File:** `apps/api/src/domains/outlook/outlook.repository.ts:47-59` (`upsert`), `apps/api/src/domains/integrations/integrations.repository.ts:72-99` (`upsertCredential`)

**Issue:** `connectors/oauth2.ts::ensureFreshToken` (CONN-05/Pitfall 10) guards refreshes with `claimConnectionForRefresh`'s atomic lock, but the write paths outside of the refresh flow — `outlookRepository.upsert()` (new OAuth handshake completing) and `integrationsRepository.upsertCredential()` (saving a new API key) — perform an unconditional `INSERT ... ON CONFLICT DO UPDATE` that ignores `locked_at` entirely. If a user reconnects while a background refresh holds the lock, the refresh's `onRefreshed` callback (which itself just calls the same unconditional `upsert`) can complete afterward and overwrite the fresh reconnect credentials with a token derived from the *old* refresh_token. Additionally, neither upsert clears `locked_at`/`locked_by` on write, unlike `connectorsRepository.disconnectConnection`'s WR-03 fix, which was specifically added so a disconnect always "wins" over a stale lock from an in-flight sweep.

**Fix:** Have both upserts also clear `locked_at = NULL, locked_by = NULL` on write (matching `disconnectConnection`'s precedent), and consider having the OAuth callback path (`handleCallback`) explicitly call `releaseLock`/short-circuit any in-flight refresh for that connection id before writing new credentials.

### WR-03: Manual raw-body stream reader has no error handling or size limit

**File:** `apps/api/src/domains/integrations/integrations.routes.ts:25-39`

**Issue:** `captureRawBody` attaches `req.on('data', …)` / `req.on('end', …)` but no `req.on('error', …)` or `req.on('aborted', …)` handler, and buffers the entire body into memory with no size cap. If a client aborts mid-request, `next()` is never called and the middleware chain hangs indefinitely (compounds CR-01: once CR-01 is fixed and the stream is actually live here, this becomes reachable). There's also no protection against an oversized payload being fully buffered before any validation runs.

**Fix:** Replace the manual stream-reading with `express.json({ verify })` or `express.raw({ limit: '256kb', type: 'application/json' })` scoped to this route (see CR-01 fix), which gives size-limiting and error handling for free instead of hand-rolling it.

### WR-04: Scheduled worker discards `Promise.allSettled` failures with zero logging

**File:** `apps/api/src/workers/email.worker.ts:23-25`

**Issue:**
```ts
await Promise.allSettled(
  mailboxes.map((mb) => outlookService.syncEmails(mb.company_id, null)),
);
```
The settled results (including any `status: 'rejected'` entries — see CR-03) are never inspected or logged. Contrast with `telematics.worker.ts`'s `sweepCompany`, which explicitly `console.error`s failures per company before returning. This means any exception thrown out of `syncEmails` for one company is completely invisible in the logs, making CR-03 even harder to notice operationally.

**Fix:** Iterate the settled results and `console.error` any `rejected` entries with the associated `company_id`, mirroring `telematics.worker.ts`'s per-company error logging.

### WR-05: Disabling a connection doesn't stop its inbound webhooks from being verified/processed

**File:** `apps/api/src/domains/integrations/webhook.service.ts:17-27, 36-93`

**Issue:** `getConnectionWebhookSecret` / `verifySamsaraConnectionSignature` / `verifyGeotabConnectionToken` only check `credentials_json`/`webhook_secret` presence — they never check `connection.enabled`. Per `connectors.service.ts`'s own D-09 doc comment, "enable/disable is a lightweight toggle" that's supposed to structurally pause background activity (the health-check sweep explicitly filters `WHERE enabled = true`). A user who disables a Samsara/Geotab connection from the UI would reasonably expect inbound webhooks to also stop being accepted/processed, but today a disabled-but-still-credentialed connection continues to authenticate and process incoming webhook payloads.

**Fix:** Add an `connection.enabled` check in `getConnectionWebhookSecret` (treat disabled the same as "no secret" → 404, or a more specific "connection disabled" response) so pausing a connection also pauses its webhook intake.

---

_Reviewed: 2026-07-29T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
