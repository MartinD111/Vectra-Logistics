---
phase: 41-outlook-webhooks-migration
reviewed: 2026-07-30T00:00:00Z
depth: standard
files_reviewed: 28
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
  - apps/api/src/domains/integrations/webhook.http-pipeline.integration.test.ts
  - apps/api/src/domains/integrations/webhook.service.test.ts
  - apps/api/src/domains/integrations/webhook.service.ts
  - apps/api/src/domains/outlook/outlook.repository.test.ts
  - apps/api/src/domains/outlook/outlook.repository.ts
  - apps/api/src/domains/outlook/outlook.service.ts
  - apps/api/src/domains/outlook/outlook.types.ts
  - apps/api/src/domains/yard/gate.controller.ts
  - apps/api/src/scripts/backfill-connection-webhook-secrets.ts
  - apps/api/src/server.ts
  - apps/api/src/workers/email.worker.test.ts
  - apps/api/src/workers/email.worker.ts
  - apps/api/src/workers/telematics.worker.test.ts
  - apps/api/src/workers/telematics.worker.ts
  - database/migrations/034_connector_reconciliation.sql
findings:
  critical: 0
  warning: 5
  info: 4
  total: 9
status: issues_found
---

# Phase 41: Code Review Report

**Reviewed:** 2026-07-30T00:00:00Z
**Depth:** standard
**Files Reviewed:** 28
**Status:** issues_found

## Summary

This is a re-review of Phase 41 after gap-closure plans 41-08/09/10, which targeted the three BLOCKER findings from the prior review round (`41-REVIEW.md`'s CR-01/CR-02/CR-03). All three are verified fixed, correctly, and with real coverage:

- **CR-01 (webhook raw-body hang):** `server.ts` now captures `req.rawBody` via `express.json()`'s own `verify` hook, registered once, globally, ahead of all route dispatch — the same parsing pass that produces `req.body`, so there is no second stream read. The old route-local `captureRawBody` middleware (which raced the global parser and could never see the stream) is gone. `webhook.http-pipeline.integration.test.ts` proves this over a real `http.createServer(app)` instance (valid signature → 200, forged signature → 401, missing signature → 401 — none of which hang), which is exactly the class of test that would have caught the original bug and didn't exist before.
- **CR-02 (missing webhook_secret on save):** `integrationsService.saveIntegration` now calls `resolveWebhookSecret()`, which preserves an existing connection's secret across re-save (key rotation) or generates a fresh 32-byte secret on first connect / when the existing envelope can't be decrypted. `integrations.service.test.ts` (found alongside `integrations.repository.test.ts`, not in the required-reading list but directly relevant) covers all three branches.
- **CR-03 ("never throws" contract):** `connectors/oauth2.ts::ensureFreshToken` now catches refresh failures, logs a `connection_logs` entry, calls `setStatus(..., 'needs_reauth', message)`, releases the lock in `finally`, and resolves `null` instead of throwing — mirroring `connectors.service.ts`'s own D-10 pattern. `oauth2.test.ts` explicitly asserts the failure path resolves `null`, never invokes `onRefreshed`, and preserves lock-release ordering. `email.worker.ts`'s sweep also now inspects every `Promise.allSettled` result and logs rejections per company (this closes the former WR-04 as a side effect, even though it wasn't part of the three named fixes).

No new BLOCKER-severity defects were introduced by the fixes. However, two of the fixes have a residual gap worth flagging (see WR-04/WR-05 below), and three WARNINGs from the prior review round (webhook-secret provider confusion, lock-bypassing upserts, disabled connections still accepting webhooks) were **not** addressed by this gap-closure round and remain open — they're carried forward here since this review covers the same file set.

## Warnings

### WR-01: `ensureFreshToken`'s wrapper in `outlook.service.ts` returns a known-stale access token instead of signaling failure when refresh fails

**File:** `apps/api/src/domains/outlook/outlook.service.ts:309-322` (private `ensureFreshToken`), consumed by `getFreshAccessToken:153-159`, `syncCalendar:169-179`, `syncEmails:230-237`

**Issue:** CR-03 fixed `connectors/oauth2.ts::ensureFreshToken` so a failed refresh resolves `null` instead of throwing. But `outlook.service.ts`'s private wrapper collapses "refresh not needed" and "refresh failed" into the same fallback:
```ts
private async ensureFreshToken(companyId, connectionId, creds): Promise<OutlookCredentials> {
  const refreshed = await oauthEnsureFreshToken(..., creds, ...);
  return refreshed ? { ...creds, ...refreshed } : creds;   // <- creds is the ORIGINAL, still-expired object on failure
}
```
When `oauthEnsureFreshToken` resolves `null` because the refresh *failed* (Microsoft rejected the refresh_token — the single most common real-world OAuth failure per the original CR-03 write-up), this wrapper returns the original `creds` unchanged. Since `creds.access_token` was already a truthy string (just expired), `getFreshAccessToken`'s `if (!creds.access_token) return null;` guard does **not** catch this — it returns the stale/known-dead token as if it were valid, contradicting its own JSDoc ("Returns null … when no token can be obtained").

In practice the blast radius is limited: `oauth2.ts`'s catch block already flips `connections.status` to `needs_reauth` in the DB *before* returning, so the connection correctly surfaces as needing reconnect on the next `getStatus()` call, and every downstream Graph call already checks `res.ok` and degrades gracefully (`syncEmails`/`syncCalendar` return a `skipped` result; `campaigns.service.ts::createAndSend` marks a per-recipient `send_error`). So this doesn't crash, corrupt data, or hide the status flip — but it does mean one avoidable Graph API call is made per cycle with a token already known to be dead, and `outlook.service.test.ts` has no test covering "expired token + failed refresh" at all (all fixtures use a token expiring an hour in the future), so this path is unverified.

**Fix:** Have the wrapper distinguish the two `null` cases, e.g. re-check `creds.expires_at` after the call and drop `access_token` if still expired:
```ts
private async ensureFreshToken(companyId, connectionId, creds): Promise<OutlookCredentials> {
  const refreshed = await oauthEnsureFreshToken(..., creds, ...);
  if (refreshed) return { ...creds, ...refreshed };
  if (creds.expires_at && creds.expires_at <= Date.now()) return { ...creds, access_token: undefined };
  return creds;
}
```
and add a test exercising an expired token whose refresh fails, asserting `getFreshAccessToken`/`syncEmails`/`syncCalendar` all degrade to their documented "no token" result rather than attempting a Graph call.

### WR-02: The atomic refresh lock prevents concurrent double-refresh but not a stale-creds refresh *after* a completed one

**File:** `apps/api/src/domains/connectors/oauth2.ts:79-146` (also present in `connectors.service.ts`'s private `ensureFreshToken`, same pattern)

**Issue:** `claimConnectionForRefresh`'s single atomic `UPDATE` correctly prevents two *concurrent* callers from both refreshing at once (documented and tested). It does **not** protect against a *sequential* race: caller A reads expired `creds` from `outlookRepository.find()`, starts a refresh, completes it, and releases the lock — all before caller B (which read the *same, now-stale* `creds` moments earlier, e.g. an overlapping `syncCalendar`/`syncEmails`/`getFreshAccessToken` call for the same company) reaches its own `claimConnectionForRefresh` call. B's claim succeeds (the lock is free again), and B then POSTs a refresh request using the `refresh_token` value it read *before* A's refresh rotated it. If the provider single-uses/rotates refresh tokens (Microsoft Entra ID does this for some app/flow configurations), B's request is rejected even though a perfectly good, newly-refreshed token already exists in the DB — and B's failure then flips a *healthy* connection to `needs_reauth`, forcing an unnecessary user reconnect.

**Fix:** Re-read the connection's current `credentials_json` immediately *after* winning the claim (inside the lock), and use that as the source of `refresh_token` for the outbound request instead of the value captured before the claim — so a caller that lost the sequential race picks up the already-refreshed token instead of retrying with a dead one.

## Carried forward from the prior review round (not addressed by this gap-closure)

The following three WARNINGs from the previous `41-REVIEW.md` were not in scope for plans 41-08/09/10 (which targeted only CR-01/02/03) and remain unresolved in the current code:

### WR-03: Webhook secret lookup still doesn't verify the connection's provider matches the route

**File:** `apps/api/src/domains/integrations/webhook.service.ts:17-27`

`getConnectionWebhookSecret(connectionId)` still resolves any connection's `webhook_secret` by id alone, with no assertion that `connection.connector_id === 'samsara'`/`'geotab'` matching the calling route. Not currently exploitable (no other connector's credential shape has a `webhook_secret` key yet), but latent cross-provider confusion risk once Outlook/Gmail credentials also carry a `webhook_secret`-shaped field in the future.

**Fix:** unchanged from prior review — assert the expected provider inside `getConnectionWebhookSecret` and treat a mismatch as "not found" (404).

### WR-04: Reconnect/re-save upserts still bypass the refresh lock and never clear stale locks

**File:** `apps/api/src/domains/outlook/outlook.repository.ts:47-59` (`upsert`), `apps/api/src/domains/integrations/integrations.repository.ts:72-99` (`upsertCredential`)

Both upserts remain unconditional `INSERT … ON CONFLICT DO UPDATE`s that ignore `locked_at`/`locked_by` entirely and never clear them — unlike `connectorsRepository.disconnectConnection`, which was specifically fixed (see its own WR-03 code comment) to force-clear `locked_at`/`locked_by` so a user action always wins over a stale in-flight lock. A reconnect/re-save that lands while a background refresh holds the lock can still be silently clobbered once that refresh's `onRefreshed` callback (itself just another unconditional upsert) completes afterward.

**Fix:** unchanged from prior review — clear `locked_at = NULL, locked_by = NULL` in both upserts, matching `disconnectConnection`'s precedent.

### WR-05: Disabling a connection still doesn't stop its inbound webhooks from being verified/processed

**File:** `apps/api/src/domains/integrations/webhook.service.ts:17-27, 36-93`

`getConnectionWebhookSecret`/`verifySamsaraConnectionSignature`/`verifyGeotabConnectionToken` still never check `connection.enabled`. Per `connectors.service.ts`'s own D-09 doc comment, disabling a connection is supposed to structurally pause all background activity; today a disabled-but-still-credentialed Samsara/Geotab connection continues to authenticate and process inbound webhook payloads.

**Fix:** unchanged from prior review — add an `enabled` check in `getConnectionWebhookSecret`, treating disabled the same as "no secret" (404).

## Info

### IN-01: Stale error message still references the removed `captureRawBody` middleware

**File:** `apps/api/src/domains/integrations/webhook.service.ts:41`

**Issue:** `if (!rawBody) throw new AppError(400, 'Raw request body is missing — captureRawBody middleware must precede this route');` — `captureRawBody` no longer exists anywhere in the codebase (removed as part of the CR-01 fix; raw-body capture now happens via `express.json()`'s `verify` hook in `server.ts`). A future engineer debugging a missing `rawBody` in production would be pointed at a middleware that doesn't exist.

**Fix:** Update the message to reference the actual mechanism, e.g. `'Raw request body is missing — express.json()'s verify hook in server.ts must run before this route'`.

### IN-02: `verifyTrustedPublicRequest`'s `| null` return type is dead — every branch either returns a value or throws

**File:** `apps/api/src/domains/integrations/webhook.service.ts:134-152`, called with a non-null assertion at `apps/api/src/domains/yard/gate.controller.ts:30-33, 56-59`

**Issue:** `verifyTrustedPublicRequest`'s signature is `Promise<TrustedGateIdentity | null>`, but tracing all four `switch` branches shows every path either returns a `TrustedGateIdentity` object or throws an `AppError` — none return `null`. Both call sites in `gate.controller.ts` compensate with a non-null assertion (`(await verifyTrustedPublicRequest({...}))!`), which silently suppresses type-checking if a future edge case is added that *does* legitimately return `null`.

**Fix:** Narrow the return type to `Promise<TrustedGateIdentity>` (drop `| null`) and remove the `!` assertions at both call sites, or if `null` is meant to be a real future possibility, handle it explicitly at the call sites instead of asserting it away.

### IN-03: `server.ts`'s CR-01 comment overstates the scope of the global JSON parser

**File:** `apps/api/src/server.ts:65-82`

**Issue:** The comment says the `express.json({ verify })` middleware "runs globally, ahead of route dispatch, for every request under `/api/v1`" — but it's registered with no path prefix (`app.use(express.json({...}))`), so it actually runs for *every* request to the app (legacy `/api/auth`, `/api/documents`, `/api/webhooks`, `/api/pod`, etc.), not just `/api/v1`. This isn't a functional problem (non-JSON content types are unaffected), just a documentation accuracy issue for future readers reasoning about middleware scope.

**Fix:** Reword to "runs globally, ahead of route dispatch, for every request" (drop the `/api/v1`-specific framing).

### IN-04: `telematics.worker.ts`'s worker/scheduler are still never started

**File:** `apps/api/src/workers/telematics.worker.ts:223, 274`; `apps/api/src/server.ts`

**Issue:** `startTelematicsWorker` and `scheduleTelematicsSync` are exported but never imported or invoked from `server.ts`'s `bootstrap()` (which does start `startEmailWorker`, `startEventOutboxWorker`, and `startConnectorHealthCheckWorker`). This predates Phase 41 (confirmed via `git log`/`git diff` against the pre-phase base — the file was never wired up), so it isn't a regression introduced by this phase, but Plan 41-07 touched this same file (repointing it to `connections` + shared `secretBox`) without wiring it up, and `telematics.worker.test.ts` in this same file set only unit-tests the exported helpers, not that the worker actually runs. Until it's started, `connections` rows for `samsara`/`geotab` never get a real (simulated) location sweep — `telematics.service.ts`'s demo-fallback path is what dispatchers actually see today regardless of connection status.

**Fix:** Either wire `startTelematicsWorker()`/`scheduleTelematicsSync()` into `server.ts`'s `bootstrap()` alongside the other workers, or, if this is intentionally deferred to a later phase, leave a `// TODO(phase-NN):` marker in `server.ts` near the other `start*Worker()` calls so the gap is discoverable instead of silent.

---

_Reviewed: 2026-07-30T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
