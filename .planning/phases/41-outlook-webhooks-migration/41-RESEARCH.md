# Phase 41: Outlook + Webhooks Migration - Research

**Researched:** 2026-07-28
**Domain:** Migrating two hardcoded integration paths (Outlook OAuth2, Samsara/Geotab inbound webhooks + API-key credentials) onto the generic connector lifecycle built in Phase 40, with a legacy-table reconciliation migration and a per-connection webhook-secret model.
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** Research surfaced a *second*, entirely unauthenticated inbound webhook surface beyond the one CMIG-02 names: `POST /api/webhooks/:provider` (`routes/webhookRoutes.ts` → `integrationsController.receiveWebhook` → `services/webhookService.ts`'s `WebhookService` class → `integrationRegistry` stub adapters for `FLEET_TELEMATICS`/`TMS`/etc., all TODO stubs, zero signature/secret verification). **Delete this entire dead path** — route, controller handler, `WebhookService` class, and `integrationRegistry` stub adapters — rather than leaving it mounted in parallel or folding it into the new lifecycle. Nothing real depends on it, and leaving an even-less-guarded open endpoint standing while closing the Samsara/Geotab spoofing gap would undermine CMIG-02's own goal and violate the project's "no parallel path" rule.
- **D-02:** This is distinct from `verifyTrustedPublicRequest` in `domains/integrations/webhook.service.ts` (JWT-based, used by `yard/gate.controller.ts` for ANPR/OCR gate webhooks) — that one is NOT part of this deletion, it's an unrelated concern sharing a file name.
- **D-03:** `OutlookCard.tsx` **keeps its bespoke look** — do not replace it with the generic `ConnectorCard.tsx` (built in Phase 40 for the Test Connector). Outlook has Outlook-specific UI needs (mailbox email display, calendar-sync button, Graph-specific status) that the generic card doesn't model. Repoint its data fetching at the new `connections`-backed API; keep the component. Mirrors Phase 40's D-06 precedent of not touching working, feature-specific UI without a concrete reason.
- **D-04:** `outlookService`/`outlookRepository` **stays as the stable interface** for `campaigns.service.ts` (`getFreshAccessToken`) and `email.worker.ts` (`listConnectedMailboxes`, `syncEmails`) — those callers do not change. Internally, `outlookService` delegates token storage/refresh to the `connectors` domain (`connections` table + the new `connectors/oauth2.ts` helper) instead of `integration_credentials`. No caller-side changes needed outside the `outlook` domain itself.
- **D-05:** Samsara/Geotab are currently "coming-soon" static placeholders in the Integrations Hub with no real connect UI — only `api_credentials` rows (if any) feed `telematics.worker.ts`'s mocked position sweep. Phase 41 **adds real `connector_definitions` catalog rows** for both (`auth_type='api_key'`) so migrated `api_credentials` rows land on a valid `connector_id` foreign key. **No UI change** — the Hub keeps showing them as "coming-soon"; this is the minimum needed to make the reconciliation migration referentially correct, not a scope-creep into a real Samsara/Geotab integration.
- **D-06:** `telematics.worker.ts`'s hand-rolled `decryptApiKey()` (a second, independent copy of AES-256-GCM logic distinct from `secretBox.ts`) is **consolidated onto `secretBox.decryptSecret()`** as part of repointing the worker at `connections` — one encryption implementation for the whole platform, avoiding crypto-path drift (e.g. `key_id`/`key_version` awareness landing in only one of two copies).
- **D-07:** The reconciliation migration **auto-copies existing rows** — every `integration_credentials` row (Outlook, including demo-mode ones) becomes a `connections` row; no company needs to reconnect Outlook post-migration. Consistent with the project's pattern of fixing forward without needless breakage (mirrors the v6.0 folder-move fix applied inline rather than deferred).
- **D-08:** Every existing Samsara/Geotab connection **gets a freshly-generated per-connection encrypted webhook secret at migration time** (not only new connections going forward) — this closes the cross-tenant webhook-spoofing gap for all companies immediately, matching `PITFALLS.md`'s explicit instruction to "fix at migration time, not deferred," rather than leaving already-connected companies on the old global env-var secret until they happen to reconnect.

### Claude's Discretion

- Exact shape/name of the negative cross-tenant webhook test (CMIG-02) — follow existing test conventions in the repo for the `connectors`/`integrations` domains.
- Exact column mapping from `integration_credentials`/`api_credentials` rows into `connections` (status value mapping, `connected_at` vs `created_at`, etc.) — infer from both tables' actual columns since `api_credentials` has no authoritative `CREATE TABLE` to diff against; the migration must define its schema from the code-inferred shape (`company_id, provider, credentials_json, status, id, updated_at` per `integrations.types.ts`'s `ApiCredentialRow`).
- Whether the migration also drops `integration_credentials`/`api_credentials` in the same migration file or a follow-up one — as long as both are fully retired with no parallel read/write path by the end of this phase (CMIG-03's explicit requirement).
- Exact `connectors/oauth2.ts` helper API surface extracted from `outlook.service.ts`'s `beginConnect`/`handleCallback`/`ensureFreshToken` — must add the row-level locking `ensureFreshToken()` currently lacks (Pitfall 10: no locking today, "loser of the race can end up with a dead token"), mirroring the Test Connector's `claimConnectionForRefresh` atomic-UPDATE pattern already built in Phase 40's `connectors.repository.ts`.
- Whether Samsara/Geotab's newly-created `connections` rows (D-05) get `enabled=true` matching their inferred prior state, or default to whatever `api_credentials.status` maps to.

### Deferred Ideas (OUT OF SCOPE)

- Real Samsara/Geotab connect UI and actual third-party API calls — stays "coming-soon"/mocked; only the catalog-row + data-reconciliation groundwork lands this phase, per D-05.
- Replacing `OutlookCard.tsx` with a fully generic `ConnectorCard.tsx` — explicitly rejected (D-03), not merely deferred.
- Folding the legacy webhook catch-all's category-handler dispatch into the new lifecycle — explicitly rejected in favor of deletion (D-01), not deferred.
- Gmail connector (CMIG-04), full OIDC (DEF-07), `ENCRYPTION_KEY` rotation tooling (DEF-06) — already scoped to later phases/v2 per REQUIREMENTS.md, confirmed still out of scope here.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| CMIG-01 | Outlook is migrated onto the connector lifecycle, with its OAuth2 mechanics extracted into a shared `connectors/oauth2.ts` helper and the domain repointed at the generic `connections` table. | Pattern 1 (provider-config-parameterized OAuth2 helper, with concrete function signatures extracted from `outlook.service.ts:53-145,311-342`); Column Mapping table (`integration_credentials` → `connections`); Pitfall 10 fix (row-level lock via `connectorsRepository.claimConnectionForRefresh`, reused verbatim from Phase 40) |
| CMIG-02 | Inbound webhooks are migrated onto the lifecycle with per-connection encrypted secrets generated at connect time, retiring the global per-provider-type secrets; a negative test proves company A's webhook secret cannot authenticate company B's traffic. | Pattern 2 (per-connection webhook secret resolved from `connection_id` embedded in the URL path — the concrete answer to "how does the webhook handler know which connection this is"); Pitfall 6 (D-08 backfill must be a separate Node script, not SQL); Validation Architecture section (CMIG-02 negative test, modeled on `plugins.marketplace.integration.test.ts`'s real-DB fixture pattern) |
| CMIG-03 | The two legacy, mutually-unaware credential tables (`integration_credentials`, `api_credentials`) are reconciled into the generic `connections` table via a numbered migration, the legacy table(s) retired with no parallel path, and `fleet/telematics` repointed at the reconciled table. | Full column-mapping tables (both source tables); `034_...sql` skeleton (Code Examples); Pitfalls 1/2/4/5 (opaque-copy constraint, legacy envelope shape, FK-filter requirement, `api_credentials` schema-truth gap); Runtime State Inventory (rename-not-drop decision, orphaned non-samsara/geotab provider rows) |

</phase_requirements>

## Summary

This phase has no external-library or architecture-discovery risk — every piece being generalized already exists in the codebase as a fully-specified reference implementation (`outlook.service.ts`'s OAuth2 flow, `connectors.repository.ts`'s claim-with-lock pattern from Phase 40, `secretBox.ts`'s encryption envelope, `webhook.service.ts`'s HMAC verification). The real work is precise refactor-and-reconcile engineering across five call sites, plus one genuinely new design decision the codebase has no precedent for: **how an inbound webhook request maps to a specific `connection_id`** when today's model has no per-connection routing information in the request at all (Samsara/Geotab currently POST to a single global URL per provider, secured by a single global env-var secret).

Direct code reading resolved every item on CONTEXT.md's "Claude's Discretion" list with a concrete, task-sized answer:

1. **`connectors/oauth2.ts` shape** — extract `beginConnect`/`handleCallback`/`ensureFreshToken` as free functions parameterized by a small `OAuth2ProviderConfig` object (client id/secret/redirect/tenant/scopes/token+authorize URLs), with `ensureFreshToken` taking a `(tenantId, connectionId, workerId)` triple and using `connectorsRepository.claimConnectionForRefresh` exactly like Phase 40's `connectors.service.ts::ensureFreshToken` already does — Outlook's version currently has **zero locking** (Pitfall 10 confirmed present at `outlook.service.ts:311-342`, unconditional `await outlookRepository.upsert(...)` with no claim/lock step).
2. **Column mapping** — full table below. The critical finding: `credentials_json` **cannot be transformed inside a pure SQL migration** (AES-256-GCM decrypt requires Node's `crypto` + `ENCRYPTION_KEY`, which SQL has no access to, and Postgres's `pgcrypto` extension does not support GCM mode) — it must be copied as an **opaque ciphertext blob**, unchanged. This has a concrete downstream consequence documented below (legacy `{key: string}` envelope shape vs. the new `ConnectionCredentials.api_key` shape).
3. **Drop legacy tables now vs. later** — recommend **rename, not drop**, in the same `034_...sql` migration (see Decision section). This project's migration history has **zero precedent for `DROP TABLE`** (verified: no `DROP TABLE` or `RENAME TO` anywhere in `database/migrations/`), and a rename satisfies CMIG-03's "no parallel path" literally (the old name no longer resolves) while keeping data as a rollback safety net, consistent with D-07/D-08's "fix forward without needless breakage" pattern.
4. **Webhook routing crux (CMIG-02)** — today's `/api/v1/integrations/webhooks/samsara` and `/webhooks/geotab` routes are **global, provider-scoped, with zero tenant/connection identifier in the request**. The concrete fix: embed the `connection_id` in the webhook URL path itself (`/webhooks/samsara/:connectionId`), generated at connect time and given to the company to paste into their Samsara/Geotab dashboard. The connection id is a lookup key (not a secret); the actual authentication is still the per-connection HMAC/token secret. This is the same pattern Stripe Connect, Plaid, and most multi-tenant webhook systems use when the provider's webhook config is per-account rather than per-request-signed with tenant info.
5. **Dead webhook catch-all deletion scope** — confirmed via `Grep`: `routes/webhookRoutes.ts` → `controllers/integrationsController.ts::receiveWebhook` → `services/webhookService.ts`'s `WebhookService` class → `services/integrationService.ts`'s `integrationRegistry` are the **only** consumers of this chain; nothing else references `receiveWebhook`, and `domains/integrations/webhook.service.ts`'s `verifyTrustedPublicRequest` (used by `yard/gate.controller.ts` for `gate-anpr`/`gate-ocr` edges) is a completely separate module — confirmed untouched, D-02 is safe.
6. **Test convention (CMIG-02 negative test)** — this codebase uses `node:test` + `node:assert/strict` exclusively (`"test": "node --require ts-node/register --test src/**/*.test.ts"` in `apps/api/package.json`). Two existing patterns apply directly: `webhook.service.test.ts` (mocked, function-level assertion on `verifyTrustedPublicRequest`) and `plugins.marketplace.integration.test.ts` (real-DB integration test with `before`/`after` fixture cleanup scoped to throwaway `company_id`s, proving a cross-tenant security boundary at the database/HTTP level, not just in a mock). The CMIG-02 negative test should follow the **second** pattern — a mocked unit test cannot prove an actual per-connection secret lookup behaves correctly end-to-end.

**Primary recommendation:** Extract `connectors/oauth2.ts` as provider-config-parameterized free functions reusing `connectorsRepository`'s claim-with-lock methods verbatim; do the `integration_credentials`/`api_credentials` → `connections` migration as a pure-SQL, opaque-credentials-copy `034_...sql` file that renames (does not drop) the legacy tables; handle the D-08 webhook-secret backfill as a **separate, one-time Node script** (not part of the SQL migration, since it requires `ENCRYPTION_KEY`-backed encryption); and solve the CMIG-02 webhook-routing gap by embedding `connection_id` in the webhook URL path.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| OAuth2 authorize/callback/refresh mechanics | API / Backend (`connectors/oauth2.ts`, new) | — | Pure server-side token exchange; no client involvement beyond the redirect |
| Outlook mailbox-specific sync (email/calendar) | API / Backend (`outlook` domain, unchanged) | — | Domain-specific Graph API calls layered on top of the generic OAuth2 helper |
| Connection credential storage | Database (`connections.credentials_json`, `secretBox`-encrypted) | API / Backend (encrypt/decrypt call sites) | Existing CONN-01 pattern from Phase 40; Phase 41 repoints two more writers at it |
| Inbound webhook authentication | API / Backend (`webhook.service.ts`/`webhook.controller.ts`) | Database (per-connection secret lookup) | Must resolve `connection_id` → secret before HMAC/token comparison; no client tier involved (external provider → API only) |
| Telematics position sync | API / Backend (`telematics.worker.ts`, BullMQ worker) | Database (`connections`, `vehicle_locations`) | Background job, no request/response cycle |
| Outlook card UI | Browser / Client (`OutlookCard.tsx`, unchanged per D-03) | Frontend Server (Next.js data fetching via `outlook.api.ts`) | Kept as bespoke UI per D-03; only its data source moves |
| Legacy webhook catch-all | **Deleted** (was API/Backend) | — | D-01: dead code removed, not migrated |

## Standard Stack

No new dependencies. This phase generalizes existing in-house code:

| Component | Location | Purpose | Status |
|-----------|----------|---------|--------|
| `secretBox` (AES-256-GCM) | `apps/api/src/core/crypto/secretBox.ts` | Credential/secret encryption at rest | Reused as-is (already has `key_id`/`key_version` reserved from Phase 40) |
| `connectorsRepository` claim-with-lock | `apps/api/src/domains/connectors/connectors.repository.ts` | Refresh-race guard (Pitfall 10 fix) | Reused verbatim by the new `oauth2.ts` helper |
| `jsonwebtoken` | already a dependency | OAuth2 `state` param signing (existing Outlook pattern) | Reused as-is |
| `node:crypto` | Node built-in | HMAC verification (Samsara), random secret generation (webhook secrets) | Reused as-is |
| `node:test` / `node:assert/strict` | Node built-in | Test framework | Reused as-is — no Jest/Mocha in this codebase |

**No package legitimacy audit required** — this phase installs no new npm packages.

## Package Legitimacy Audit

Not applicable. This phase is a pure refactor/migration of existing code; no new external packages are introduced. `pip`/`npm`/`cargo` registry checks were not run since there is nothing to check.

## Architecture Patterns

### System Architecture Diagram

```
                          ┌─────────────────────────────┐
                          │   Microsoft OAuth2 (Graph)   │
                          └──────────────┬───────────────┘
                                          │ authorize/token/refresh
                                          ▼
  Browser ──POST /outlook/connect──▶ outlook.controller.ts ──▶ outlook.service.ts
     │                                                              │
     │◀──GET /outlook/callback (redirect)──────────────────────────┤
     │                                                              ▼
     │                                              connectors/oauth2.ts (NEW, shared)
     │                                                 - beginConnect(cfg, tenantId)
     │                                                 - handleCallback(cfg, code, state)
     │                                                 - ensureFreshToken(cfg, tenantId,
     │                                                     connectionId, workerId)
     │                                                              │
     │                                                              ▼
     │                                              connectorsRepository (Phase 40, reused)
     │                                                 - claimConnectionForRefresh (LOCK)
     │                                                 - updateCredentials / upsertConnection
     │                                                              │
     │                                                              ▼
     │                                                     connections table (generic)
     │
  Samsara/Geotab ──POST /webhooks/:provider/:connectionId──▶ webhook.controller.ts
                                                                    │
                                                                    ▼
                                            webhook.service.ts (generalized)
                                               1. look up connection by id (no tenant
                                                  filter needed — id is the lookup key)
                                               2. decrypt connection.credentials_json
                                               3. read webhook_secret field
                                               4. HMAC/token-compare against THIS
                                                  connection's secret only
                                                    │
                                          fail ──────┴────── succeed
                                          401                  │
                                                                ▼
                                                  processSamsaraWebhook / processGeotabWebhook
                                                  (unchanged business logic — still stubbed)

  telematics.worker.ts (BullMQ, scheduled) ──▶ connectorsRepository / connections
                                                 (reads connector_id IN ('samsara','geotab'),
                                                  status='connected', decrypts via
                                                  secretBox.decryptSecret — replaces the
                                                  local decryptApiKey() duplicate, D-06)
```

### Recommended Project Structure

```
apps/api/src/domains/
├── connectors/
│   ├── oauth2.ts                    # NEW — extracted shared OAuth2 helper
│   ├── connectors.repository.ts     # unchanged (Phase 40) — oauth2.ts calls into it
│   └── connectors.types.ts          # unchanged — ConnectionCredentials gains legacy-shape note
├── outlook/
│   ├── outlook.service.ts           # MODIFIED — delegates to connectors/oauth2.ts
│   ├── outlook.repository.ts        # MODIFIED — reads/writes `connections` not `integration_credentials`
│   └── outlook.types.ts             # unchanged (OutlookCredentials stays the domain-facing shape)
├── integrations/
│   ├── webhook.service.ts           # MODIFIED — verifySamsaraSignature/verifyGeotabSignature
│   │                                 #   take a resolved per-connection secret, not env var
│   ├── webhook.controller.ts        # MODIFIED — resolves :connectionId from route, looks up secret
│   ├── integrations.routes.ts       # MODIFIED — /webhooks/samsara/:connectionId, /webhooks/geotab/:connectionId
│   └── integrations.repository.ts   # MODIFIED or retired — api_credentials reads removed once
│                                     #   telematics.worker.ts is repointed
apps/api/src/workers/
└── telematics.worker.ts             # MODIFIED — fetchActiveIntegrations() reads `connections`;
                                      #   decryptApiKey() deleted, secretBox.decryptSecret used (D-06)
apps/api/src/scripts/
└── backfill-connection-webhook-secrets.ts  # NEW — one-time, idempotent, D-08 backfill
                                             #   (NOT an auto-applied SQL migration — see below)
database/migrations/
└── 034_connector_reconciliation.sql # NEW — schema + opaque-credential-copy reconciliation
```

### Pattern 1: Provider-config-parameterized OAuth2 helper

**What:** Instead of a class or singleton, `connectors/oauth2.ts` exports free functions that take an explicit config object — this avoids inventing a second "which provider am I" branching layer on top of the one `connector_definitions` already provides, and lets `outlook.service.ts` remain the thing that owns *what Outlook-specific config looks like*.

**When to use:** Any future OAuth2 connector (Gmail, Phase 42) config-parameterizes the same helper instead of copy-pasting `outlook.service.ts`.

**Example (proposed, extracted from `outlook.service.ts:53-145,311-342` and mirroring `connectors.service.ts:134-191`'s lock pattern):**
```typescript
// apps/api/src/domains/connectors/oauth2.ts
export interface OAuth2ProviderConfig {
  configured: boolean;
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  authorizeUrl: string;   // e.g. `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`
  tokenUrl: string;       // e.g. `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`
  scopes: string;
}

export interface OAuth2TokenCredentials {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number; // epoch ms
  scope?: string;
}

export async function beginAuthorize(
  cfg: OAuth2ProviderConfig,
  state: string, // caller signs the JWT state itself — oauth2.ts stays state-shape-agnostic
): Promise<string> {
  const params = new URLSearchParams({
    client_id: cfg.clientId!, response_type: 'code', redirect_uri: cfg.redirectUri!,
    response_mode: 'query', scope: cfg.scopes, state,
  });
  return `${cfg.authorizeUrl}?${params}`;
}

export async function exchangeCode(
  cfg: OAuth2ProviderConfig, code: string,
): Promise<OAuth2TokenCredentials> {
  const body = new URLSearchParams({
    client_id: cfg.clientId!, client_secret: cfg.clientSecret!, redirect_uri: cfg.redirectUri!,
    grant_type: 'authorization_code', code, scope: cfg.scopes,
  });
  const res = await fetch(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!res.ok) throw new AppError(502, 'Token exchange failed');
  const tok = await res.json() as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
  return {
    access_token: tok.access_token, refresh_token: tok.refresh_token,
    expires_at: tok.expires_in ? Date.now() + tok.expires_in * 1000 : undefined, scope: tok.scope,
  };
}

// The Pitfall-10 fix: mirrors connectors.service.ts::ensureFreshToken exactly —
// single atomic UPDATE claim (connectorsRepository.claimConnectionForRefresh),
// never a SELECT-then-UPDATE pair. Returns null when refresh is skipped
// (still fresh, or another refresh already in flight).
export async function ensureFreshToken(
  cfg: OAuth2ProviderConfig,
  tenantId: string,
  connectionId: string,
  creds: OAuth2TokenCredentials,
  workerId: string,
): Promise<OAuth2TokenCredentials | null> {
  if (!creds.expires_at || creds.expires_at > Date.now() + 60_000) return null; // still fresh
  if (!creds.refresh_token || !cfg.configured) return null;

  const locked = await connectorsRepository.claimConnectionForRefresh(tenantId, connectionId, workerId);
  if (locked === null) return null; // another refresh already in flight

  try {
    const body = new URLSearchParams({
      client_id: cfg.clientId!, client_secret: cfg.clientSecret!, redirect_uri: cfg.redirectUri!,
      grant_type: 'refresh_token', refresh_token: creds.refresh_token, scope: cfg.scopes,
    });
    const res = await fetch(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    if (!res.ok) throw new Error(`Token refresh failed: ${res.status}`);
    const tok = await res.json() as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
    return {
      access_token: tok.access_token, refresh_token: tok.refresh_token ?? creds.refresh_token,
      expires_at: tok.expires_in ? Date.now() + tok.expires_in * 1000 : undefined, scope: tok.scope ?? creds.scope,
    };
  } finally {
    await connectorsRepository.releaseLock(tenantId, connectionId);
  }
}
```
`outlook.service.ts` keeps its own `msConfig()` → `OAuth2ProviderConfig` adapter, its own `OAuthState` JWT shape, and its own Graph-specific calls (`/me`, `/me/calendarview`, `/me/mailfolders/sentitems/messages`) — none of that moves into `oauth2.ts`. This matches D-04's "outlookService stays the stable interface" requirement: only the token-mechanics internals move.

### Pattern 2: Per-connection webhook secret resolved from the URL path

**What:** The webhook URL itself carries the `connection_id`; the request body/headers carry the signature computed with that connection's own secret.

**When to use:** Any inbound-webhook-style connector (Samsara, Geotab, and any future webhook-based connector).

**Example (proposed, generalizing `webhook.service.ts:16-79` and `webhook.controller.ts`):**
```typescript
// apps/api/src/domains/integrations/webhook.service.ts (generalized)
async function getConnectionWebhookSecret(connectionId: string): Promise<{ tenantId: string; secret: string } | null> {
  // No tenant filter here by design — the connection_id in the URL path IS
  // the lookup key; there is no separate tenant context on an unauthenticated
  // inbound webhook request. This mirrors connector_definitions' "global,
  // no tenant scope" catalog reads in connectors.repository.ts, but applied
  // to a single-row-by-id lookup instead of a catalog listing.
  const connection = await connectorsRepository.getConnectionById(connectionId); // NEW repo method, no tenant arg
  if (!connection || connection.credentials_json === null) return null;
  const creds = JSON.parse(decryptSecret(connection.credentials_json)) as { webhook_secret?: string };
  if (!creds.webhook_secret) return null;
  return { tenantId: connection.tenant_id, secret: creds.webhook_secret };
}

export async function verifyConnectionWebhookSignature(
  connectionId: string, rawBody: Buffer | undefined, signatureHeader: string | undefined,
): Promise<string /* tenantId */> {
  if (!rawBody) throw new AppError(400, 'Raw request body is missing');
  const resolved = await getConnectionWebhookSecret(connectionId);
  if (!resolved) throw new AppError(404, 'No connection found for this webhook URL');

  const expected = 'sha256=' + crypto.createHmac('sha256', resolved.secret).update(rawBody).digest('hex');
  const sigBuffer = Buffer.from(signatureHeader ?? '');
  const expectedBuffer = Buffer.from(expected);
  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    throw new AppError(401, 'Invalid webhook signature');
  }
  return resolved.tenantId;
}
```
`verifyTrustedPublicRequest`'s existing `gate-anpr`/`gate-ocr` branches (JWT-based, `decodeTrustedGateToken`) are untouched — only the `samsara`/`geotab` branches change internally to accept a `connectionId` and look up a per-connection secret instead of reading `process.env.SAMSARA_WEBHOOK_SECRET`.

**Route change:**
```typescript
// integrations.routes.ts
router.post('/webhooks/samsara/:connectionId', captureRawBody, handleSamsaraWebhook);
router.post('/webhooks/geotab/:connectionId', handleGeotabWebhook);
```
Each company registers `https://<api-host>/api/v1/integrations/webhooks/samsara/{their-connection-id}` in their own Samsara dashboard. This is a manual per-company registration step (Samsara/Geotab webhook config lives in the provider's own dashboard, not something Vectra's API can push to programmatically) — document this as an operational note, not a blocker, since D-05 already establishes Samsara/Geotab stay "coming-soon" with no real connect UI this phase.

### Anti-Patterns to Avoid
- **Keeping a global `/webhooks/:provider` catch-all "just in case":** D-01 already mandates deletion. Leaving it mounted (even disabled/commented) while adding the new per-connection routes recreates exactly the "worse-guarded second surface" problem the phase exists to close.
- **Re-encrypting credentials inside the SQL migration:** Not possible (see Summary point 2) — do not attempt a `pgcrypto`-based decrypt/re-encrypt inside `034_...sql`. Copy `credentials_json` as an opaque `TEXT` column value only.
- **Silently defaulting `enabled=true` for every migrated `api_credentials` row:** Loses the company's actual prior on/off intent (see Column Mapping below) and would immediately resume health-check/telematics activity for connections the company had deliberately paused.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|--------------|-----|
| Refresh-race guard | A new locking column/scheme for Outlook | `connectorsRepository.claimConnectionForRefresh` (Phase 40, already built, already tested by construction against the exact same race) | Two implementations of the same lock idiom is exactly the crypto-duplication problem D-06 is fixing elsewhere in this same phase — don't reintroduce the pattern for locking |
| Encrypted secret storage | A second envelope format for webhook secrets | `secretBox.encryptSecret`/`decryptSecret` (same envelope, same `key_id`/`key_version` reservation) | One encryption implementation platform-wide is the explicit v7.0 milestone goal (D-06's rationale generalized) |
| Cross-tenant webhook isolation | A new per-provider secret-rotation/lookup table | `connections.credentials_json`'s per-row secret, addressed by `connection_id` in the URL | The generic `connections` table already IS the per-tenant, per-connector credential store; a parallel table would be a second, redundant "connections" concept |
| Idempotent, re-runnable migration | Manual DB state tracking / custom "have I run this" flag | The existing `schema_migrations` table + `NNN_description.sql` convention (`migrate.ts`) | Already solved, already wired into deploy |

**Key insight:** Every piece of infrastructure this phase needs (locking, encryption, migration tracking, capability model) was already built in Phases 35-40. The only genuinely new artifact is the webhook-routing-by-connection-id pattern (Pattern 2 above), because no prior phase had a request that needed to resolve "which tenant/connection is this" from an unauthenticated inbound request with no session.

## Runtime State Inventory

This phase is a rename/reconciliation migration (`integration_credentials`/`api_credentials` → `connections`), so this section is required.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| **Stored data** | `integration_credentials` rows (one per company that ever connected Outlook, including demo-mode rows) and `api_credentials` rows (Samsara/Geotab API keys, if any exist — provider column also allows `webfleet`/`wialon`/`transporeon`/`alpega` which have **no** corresponding `connector_definitions` catalog row planned this phase) | Data migration: `INSERT ... SELECT` copy into `connections`, opaque `credentials_json` copy (see Column Mapping). Rows for providers other than `samsara`/`geotab`/`outlook` are **not** migrated — they were never read by any live code path (`telematics.worker.ts` only ever queries `provider IN ('samsara','geotab')`) and are left behind in the renamed legacy table, documented as intentionally orphaned. |
| **Live service config** | **None found.** Neither Outlook nor Samsara/Geotab webhook registration lives in an external UI/dashboard that Vectra's own database tracks — Samsara/Geotab webhook URLs are configured directly in each provider's own dashboard by the company (external to this platform, not exportable/importable by Vectra). This is a **new** operational dependency introduced by Pattern 2 (each company must re-register their webhook URL with the new per-connection path) — document as a deploy/rollout note, not a data-migration item. |
| **OS-registered state** | None found. No Windows Task Scheduler, pm2, launchd, or systemd units reference `integration_credentials`/`api_credentials`/`SAMSARA_WEBHOOK_SECRET`/`GEOTAB_WEBHOOK_SECRET` — verified via `Grep` across `apps/api/src`; these are pure application-layer/env-var concerns, no OS-level registration exists for them. |
| **Secrets/env vars** | `SAMSARA_WEBHOOK_SECRET`, `GEOTAB_WEBHOOK_SECRET` (global env vars, retired per CMIG-02 — replaced by per-connection secrets in `credentials_json`), `MS_CLIENT_ID`/`MS_CLIENT_SECRET`/`MS_REDIRECT_URI`/`MS_TENANT` (unchanged — still read by `outlook.service.ts`'s `msConfig()`, now indirectly via the `connectors/oauth2.ts` config adapter), `ENCRYPTION_KEY` (unchanged, code-edit only — no key rotation in this phase per DEF-06). |
| **Build artifacts / installed packages** | None found. No compiled binaries, egg-info, or global installs reference these table/env names. |

**The canonical question, answered:** After every file in the repo is updated, the only runtime state that still needs external action is (1) the renamed-not-dropped legacy tables (rollback safety net, cleaned up in a later phase), and (2) each company's own Samsara/Geotab dashboard webhook URL, which must be updated by the company (or an ops runbook on their behalf) to the new per-connection path — this is outside Vectra's own deploy process and should be flagged as a manual follow-up, not something the migration itself can automate.

## Common Pitfalls

### Pitfall 1: Attempting to re-shape `credentials_json` inside the SQL migration
**What goes wrong:** A developer writes `UPDATE connections SET credentials_json = jsonb_set(...)` or similar, assuming the JSON is readable/writable in SQL.
**Why it happens:** `credentials_json` looks like ordinary JSON in the column, but it is actually a `TEXT` column holding a JSON-**stringified encryption envelope** (`{iv, tag, ciphertext, key_id, key_version}`) — the real payload (`{access_token, ...}` or `{key: "..."}`) is the GCM-decrypted `ciphertext`, invisible to SQL.
**How to avoid:** Copy the column value verbatim (opaque `TEXT` copy) in the SQL migration. Any actual re-shaping of the decrypted contents (e.g., normalizing legacy `{key: string}` to `{api_key: string}`) must happen in application code that has `ENCRYPTION_KEY`, either at read-time (parse both shapes defensively — recommended, see Code Examples) or via a one-time Node script.
**Warning signs:** Any `jsonb`/`json` SQL function applied to `credentials_json` in a `.sql` migration file.

### Pitfall 2: Legacy api-key envelope shape mismatch (`{key}` vs `{api_key}`)
**What goes wrong:** `integrations.service.ts::saveIntegration` encrypts `{ key: api_key }` (confirmed at `integrations.service.ts:40`). `connectors.types.ts::ConnectionCredentials` (Phase 40) defines the field as `api_key?: string`. A straight opaque copy of `credentials_json` for migrated Samsara/Geotab rows will therefore decrypt to `{key: "..."}`, not `{api_key: "..."}` — code that blindly reads `creds.api_key` on a migrated row gets `undefined`.
**Why it happens:** Two independently-evolved credential shapes for what is conceptually the same "one secret string" data, and the migration cannot silently reconcile them (Pitfall 1).
**How to avoid:** The repointed `telematics.worker.ts` (and any future reader of API-key `connections` rows) must parse defensively: `const apiKey = parsed.api_key ?? parsed.key;`. Document this explicitly in the migration's own SQL comment header so a future reader isn't surprised.
**Warning signs:** `telematics.worker.ts`'s repointed sweep silently skipping every migrated company ("Failed to decrypt key" is the wrong error — it will decrypt fine, just to a shape lacking `api_key`).

### Pitfall 3: `enabled=true` blindly applied to all migrated `api_credentials` rows
**What goes wrong:** Migrating every row with `enabled=true` regardless of the source `status` column silently resumes background activity (health checks, once wired) for connections a company had deliberately set `status='inactive'`.
**Why it happens:** `connections.enabled` defaults `TRUE` in the schema (Phase 40's `upsertConnection` always forces `enabled=TRUE` on reconnect) — it's easy to reuse that same default for the bulk migration INSERT without considering that `api_credentials.status='inactive'` *is* the pre-existing "this company turned it off" signal.
**How to avoid:** Map `enabled = (api_credentials.status = 'active')` — inactive rows come in disabled (paused), matching the company's last known intent; `error` rows come in `enabled=true` (still trying, just currently failing) so any future health-check sweep can pick them back up. This directly answers the D-05 discretion question.
**Warning signs:** A migrated company suddenly seeing telematics activity resume for a provider they had turned off (once real Samsara/Geotab calls are wired in a later phase).

### Pitfall 4: Provider rows with no `connector_definitions` catalog entry violate the FK
**What goes wrong:** `connections.connector_id REFERENCES connector_definitions(id) ON DELETE RESTRICT` — if `api_credentials` contains any row with `provider IN ('webfleet','wialon','transporeon','alpega')` (all legal per `IntegrationProvider` in `integrations.types.ts`) and the migration's `INSERT ... SELECT` doesn't filter them out, the insert fails outright (FK violation) since D-05 only creates catalog rows for `samsara`/`geotab`.
**Why it happens:** The type union suggests six live providers; only two (`samsara`, `geotab`) are actually read anywhere in the codebase (`telematics.worker.ts:117-124`).
**How to avoid:** Explicitly filter the reconciliation `INSERT ... SELECT` to `WHERE provider IN ('samsara', 'geotab')`, and document in the migration's comment header that rows for the other four providers (if any exist) are intentionally left behind in the renamed legacy table.
**Warning signs:** Migration fails with a foreign-key-violation error on first run against a database that happens to have a stray `webfleet`/`transporeon` row.

### Pitfall 5: Forgetting that `api_credentials` has no verified `CREATE TABLE`
**What goes wrong:** `034_...sql` assumes the table already exists with exactly the shape inferred from `ApiCredentialRow`/`integrations.repository.ts`, and the reconciliation `INSERT ... SELECT ... FROM api_credentials` fails on a fresh/dev database where the table was never created (flagged as an open schema-truth gap since Phase 27 — `docs/architecture/current-state-truth-matrix.md:100,180`).
**Why it happens:** No numbered migration or `extensions.sql` entry creates `api_credentials` anywhere in this repo's history — it exists only because some environment's live database has it (or code silently no-ops via the `try/catch "table may not exist yet"` pattern visible in `controllers/integrationsController.ts`).
**How to avoid:** `034_...sql` must start with `CREATE TABLE IF NOT EXISTS api_credentials (...)` matching the inferred shape (`id UUID PK, company_id, provider, credentials_json, status DEFAULT 'active', created_at, updated_at, UNIQUE(company_id, provider)`) **before** the reconciliation `INSERT ... SELECT`, closing the Phase 27 schema-truth gap as a side effect (as SUMMARY.md's Phase 40 delivery list already anticipated for `integration_credentials`, this phase does the same for `api_credentials`).
**Warning signs:** `relation "api_credentials" does not exist` on a fresh database running the full migration chain from scratch.

### Pitfall 6: Treating the D-08 webhook-secret backfill as part of the SQL migration
**What goes wrong:** Trying to generate and encrypt a fresh per-connection webhook secret for every existing Samsara/Geotab row inside `034_...sql` itself.
**Why it happens:** It looks like "just another column to fill in during the same migration," but `secretBox`'s AES-256-GCM envelope requires Node's `crypto` module and the `ENCRYPTION_KEY` env var — genuinely impossible to produce from pure SQL (Postgres's `pgcrypto` extension has no GCM mode, and even if it did, matching secretBox's exact envelope format is out of scope for SQL).
**How to avoid:** Ship `034_...sql` for schema + opaque data copy only. Ship a **separate**, idempotent Node script (`apps/api/src/scripts/backfill-connection-webhook-secrets.ts`) that: selects `connections` rows where `connector_id IN ('samsara','geotab')` and the decrypted envelope has no `webhook_secret` field yet, generates `crypto.randomBytes(32).toString('hex')`, merges it into the existing decrypted credential object, re-encrypts via `secretBox.encryptSecret`, and `UPDATE`s the row. Idempotency check (skip rows that already have `webhook_secret`) makes it safe to re-run, matching the spirit (if not the literal mechanism) of the migration-file idempotency convention.
**Warning signs:** A `034_...sql` file that imports/references TypeScript, or that calls a Postgres crypto function claiming to produce a `secretBox`-compatible envelope.

## Code Examples

### Column Mapping: `integration_credentials` (Outlook) → `connections`

| Source column (`integration_credentials`) | Target column (`connections`) | Mapping / notes |
|---|---|---|
| `id` | `id` | Direct reuse — both `UUID`, no conflict on a fresh `connections` table |
| `company_id` | `tenant_id` | Direct copy |
| `provider_id` (always `'outlook'`) | `connector_id` | `'outlook'` — requires a new `connector_definitions` row: `auth_type='oauth2'`, `demo_only=false` (real credentials are supported via `MS_CLIENT_ID` etc.), `declared_action_kinds='{}'` (Outlook does not implement `action.connector.invoke`; it keeps its own bespoke controller/routes per D-04) |
| `credentials_json` | `credentials_json` | **Opaque copy, unchanged.** Same `secretBox` envelope format both tables already use — no decrypt/re-encrypt needed or possible in SQL |
| `status` (`'connected'\|'disconnected'\|'error'\|'pending'`) | `status` (`'connected'\|'disconnected'\|'error'\|'needs_reauth'`) | `connected→connected`, `disconnected→disconnected`, `error→error`, `pending→disconnected` (a `pending` row never completed a connect handshake — no working credential to call "connected") |
| `connected_at` | `connected_at` | Direct copy |
| `last_sync_at` | **`last_sync_at`** (NEW column on `connections`) | No existing equivalent on `connections` (only `last_health_check_at`, which is health-check semantics, not sync-watermark semantics). Add `ALTER TABLE connections ADD COLUMN IF NOT EXISTS last_sync_at TIMESTAMPTZ;` in `034_...sql` — generically useful for any future incremental-sync connector (e.g. Gmail, Phase 42), not Outlook-specific |
| `sync_error` | `last_error` | Best-effort merge — `connections.last_error` already exists and serves the same "last thing that went wrong" role; Outlook has no separate health-check error channel today |
| `created_at` | `created_at` | Direct copy |
| `updated_at` | `updated_at` | Direct copy |
| — | `enabled` | `TRUE` for all migrated Outlook rows (Outlook has no independent "paused" concept today — every row is either connected or disconnected) |
| — | `granted_action_kinds` | `'{}'` (empty — matches the `outlook` connector_definitions row's `declared_action_kinds`) |

### Column Mapping: `api_credentials` (Samsara/Geotab) → `connections`

| Source column (`api_credentials`, inferred shape) | Target column (`connections`) | Mapping / notes |
|---|---|---|
| `id` | `id` | Direct reuse |
| `company_id` | `tenant_id` | Direct copy |
| `provider` (`'samsara'\|'geotab'` — filter WHERE clause excludes the other 4 union members, see Pitfall 4) | `connector_id` | `'samsara'`/`'geotab'` — new `connector_definitions` rows this phase, `auth_type='api_key'`, `demo_only=false`, `declared_action_kinds='{}'` (matches D-05: catalog-row-only, no real connect UI or action wiring) |
| `credentials_json` | `credentials_json` | **Opaque copy.** Decrypts to legacy `{key: string}` shape — see Pitfall 2 for the required defensive read at consumption time |
| `status` (`'active'\|'inactive'\|'error'`) | `status` | `active→connected`, `inactive→disconnected`, `error→error` |
| — (no source column) | `connected_at` | `updated_at` value as best-effort proxy when `status='active'`, else `NULL` — `api_credentials` never tracked a distinct "connected" timestamp |
| — | `enabled` | `(status = 'active')` — see Pitfall 3 for why this must NOT default to `TRUE` unconditionally |
| `updated_at` (assumed present, not in `ApiCredentialRow` but a reasonable default with `DEFAULT NOW()` in the `CREATE TABLE IF NOT EXISTS`) | `updated_at` | Direct copy |
| — (no source column) | `created_at` | `updated_at` value as best-effort proxy (or `NOW()` if genuinely absent) |
| — | `granted_action_kinds` | `'{}'` |
| — (fresh, D-08) | webhook secret inside `credentials_json` | **NOT part of the SQL migration** — populated by the separate backfill script (Pitfall 6) |

### `034_...sql` shape (illustrative skeleton, not full SQL)

```sql
-- Migration 034: Connector reconciliation. Apply after 033. Idempotent.
-- Reconciles integration_credentials (Outlook) and api_credentials
-- (Samsara/Geotab) into the generic `connections` table (Phase 40).
-- credentials_json is copied OPAQUE (unchanged ciphertext) — AES-256-GCM
-- decrypt/re-encrypt requires Node's crypto + ENCRYPTION_KEY and cannot be
-- done in SQL. Renames (does not drop) both legacy tables — no DROP TABLE
-- precedent exists anywhere in this migration history, and a rename keeps
-- data as a rollback safety net while making the old name structurally
-- unreachable (satisfies CMIG-03's "no parallel path" literally).

-- 1. Formalize api_credentials' inferred shape (Phase 27 schema-truth gap, closed here)
CREATE TABLE IF NOT EXISTS api_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  credentials_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, provider)
);

-- 2. New generic-table column Outlook's incremental sync needs
ALTER TABLE connections ADD COLUMN IF NOT EXISTS last_sync_at TIMESTAMPTZ;

-- 3. Seed catalog rows so the FK on connections.connector_id resolves
INSERT INTO connector_definitions (id, name, description, auth_type, declared_action_kinds, demo_only)
VALUES
  ('outlook', 'Outlook / Microsoft 365', 'Mailbox + calendar sync via Microsoft Graph.', 'oauth2', '{}', FALSE),
  ('samsara', 'Samsara', 'Fleet telematics — coming soon.', 'api_key', '{}', FALSE),
  ('geotab', 'Geotab', 'Fleet telematics — coming soon.', 'api_key', '{}', FALSE)
ON CONFLICT (id) DO NOTHING;

-- 4. Reconcile Outlook rows (opaque credentials_json copy)
INSERT INTO connections (id, tenant_id, connector_id, status, enabled, credentials_json,
                          connected_at, last_sync_at, last_error, created_at, updated_at)
SELECT id, company_id, 'outlook',
       CASE status WHEN 'connected' THEN 'connected' WHEN 'error' THEN 'error' ELSE 'disconnected' END,
       TRUE, credentials_json, connected_at, last_sync_at, sync_error, created_at, updated_at
FROM integration_credentials
ON CONFLICT (tenant_id, connector_id) DO NOTHING;

-- 5. Reconcile Samsara/Geotab rows — filtered to the only two providers
--    with a catalog row (see Pitfall 4); credentials_json decrypts to a
--    legacy {key: string} shape, not {api_key: string} — see Pitfall 2,
--    consumers must read `.api_key ?? .key`.
INSERT INTO connections (id, tenant_id, connector_id, status, enabled, credentials_json,
                          connected_at, created_at, updated_at)
SELECT id, company_id, provider,
       CASE status WHEN 'active' THEN 'connected' WHEN 'error' THEN 'error' ELSE 'disconnected' END,
       (status = 'active'), credentials_json,
       CASE WHEN status = 'active' THEN updated_at ELSE NULL END,
       COALESCE(created_at, updated_at), updated_at
FROM api_credentials
WHERE provider IN ('samsara', 'geotab')
ON CONFLICT (tenant_id, connector_id) DO NOTHING;

-- 6. Retire legacy tables — rename, not drop (no DROP TABLE precedent in
--    this migration history; IF EXISTS keeps this idempotent on re-run).
ALTER TABLE IF EXISTS integration_credentials RENAME TO integration_credentials_retired_034;
ALTER TABLE IF EXISTS api_credentials RENAME TO api_credentials_retired_034;
```

### Defensive credential read (telematics.worker.ts repointed, D-06)

```typescript
// Replaces the local decryptApiKey() duplicate — uses secretBox directly.
import { decryptSecret } from '../core/crypto/secretBox';

function extractApiKey(credentialsJson: string): string {
  const parsed = JSON.parse(decryptSecret(credentialsJson)) as { api_key?: string; key?: string };
  const apiKey = parsed.api_key ?? parsed.key;
  if (!apiKey) throw new Error('No api_key/key field in decrypted credentials');
  return apiKey;
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|---|---|---|---|
| Global env-var webhook secret per provider type (`SAMSARA_WEBHOOK_SECRET`) | Per-connection encrypted secret, resolved via `connection_id` in the webhook URL path | This phase (CMIG-02) | Closes the cross-tenant webhook-spoofing gap (Pitfall 9, PITFALLS.md) |
| `outlook.repository.ts` reading/writing `integration_credentials` directly | `outlook.repository.ts` reading/writing the generic `connections` table | This phase (CMIG-01) | Outlook becomes the reference/first connector fully on the generic lifecycle, matching SUMMARY.md's stated framing |
| Two independent AES-256-GCM decrypt implementations (`secretBox.ts` and `telematics.worker.ts`'s local `decryptApiKey`) | One implementation (`secretBox.decryptSecret`) | This phase (D-06) | Removes crypto-path drift risk flagged in Pitfall 8/SUMMARY.md |
| Unlocked `ensureFreshToken` (`outlook.service.ts:311-342`) | Row-level-locked refresh via `connectorsRepository.claimConnectionForRefresh`, shared with the generic connector lifecycle | This phase (Pitfall 10 fix) | Eliminates the "loser of the race gets a dead token" failure mode once Outlook refresh is exercised at scale |

**Deprecated/outdated:**
- `routes/webhookRoutes.ts` → `controllers/integrationsController.ts::receiveWebhook` → `services/webhookService.ts`'s `WebhookService` + `services/integrationService.ts`'s `integrationRegistry` stub adapters — entire chain deleted (D-01), zero real functionality depended on it (every handler was a `TODO`/console.log stub).
- `integration_credentials`, `api_credentials` as live-read/write tables — renamed to `*_retired_034`, no code path reads or writes them after this phase.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `api_credentials` genuinely has no `CREATE TABLE` anywhere in migration history and its shape is fully and correctly inferred from `ApiCredentialRow`/`integrations.repository.ts` (no undocumented extra columns in the live production DB) | Column Mapping / Pitfall 5 | If a live DB has additional columns not inferred here (e.g., a `webhook_secret` column already added ad hoc outside migration history), the `CREATE TABLE IF NOT EXISTS` in `034_...sql` will no-op against the real table and the inferred-shape assumptions in the `INSERT ... SELECT` could reference nonexistent or mismatched columns. Verify against a real staging/prod DB schema dump before finalizing the migration SQL, not just against the code. |
| A2 | No live company currently has an `api_credentials` row for `webfleet`/`wialon`/`transporeon`/`alpega` that anyone actually depends on | Pitfall 4 | If such rows exist and someone assumed they were "live," excluding them from the migration silently orphans that company's credentials in the renamed table with no read path. Low risk given `telematics.worker.ts` never reads those providers, but not verified against production data in this research pass. |
| A3 | Each company can/will re-register their Samsara/Geotab webhook URL with the new `:connectionId`-suffixed path without platform-side automation | Pattern 2 / Runtime State Inventory | If any company currently has a live, actively-used Samsara/Geotab webhook integration in production (uncertain given Samsara/Geotab are "coming-soon" placeholders per D-05), their inbound webhook traffic breaks silently until they update the URL in their own provider dashboard. Since D-05 confirms no real connect UI/business logic exists yet, this risk is likely theoretical, but should be confirmed before treating it as zero-impact. |

## Open Questions (RESOLVED)

1. **Does any production/staging database actually have live `api_credentials` rows today?** (RESOLVED — the plan does not gate on a pre-known answer: 41-01-PLAN.md Task 2 runs the read-only baseline count query live, immediately before applying migration 034, and asserts the post-migration `connections` row counts match whatever that live count turns out to be. No assumption about the answer was baked into any plan.)
   - What we know: The code path exists (`integrations.service.ts::saveIntegration`) and is reachable via `POST /integrations/settings`.
   - What's unclear: Whether any real company has ever used it, given Samsara/Geotab are UI-placeholder "coming soon" entries.
   - Recommendation: Run a read-only `SELECT count(*), provider FROM api_credentials GROUP BY provider` against the target environment before finalizing migration row-count expectations in the plan's verification step.

2. **Should the `outlook` connector_definitions row's `declared_action_kinds` stay empty, or should Outlook eventually expose `action.connector.invoke` for mini-program/plugin use?** (RESOLVED — 41-01-PLAN.md Task 1 implements the Recommendation below verbatim: the `outlook` catalog row is seeded with `declared_action_kinds='{}'`, deferring `action.connector.invoke` wiring to a future phase, not this migration.)
   - What we know: CONN-06's capability model exists and Outlook could theoretically be invoked as an action target (e.g., "send email via Outlook" as a durable action) in a future phase.
   - What's unclear: Whether this phase should reserve that hook now (empty array is safe and additive-later) or if it's explicitly out of scope.
   - Recommendation: Leave `declared_action_kinds='{}'` this phase — Outlook's own bespoke controller/routes (D-04) are the only invocation path today; wiring `action.connector.invoke` for Outlook would be new scope, not a migration concern. Flag for a future phase if desired.

## Environment Availability

Not applicable — this phase has no new external tool/service dependencies. `ENCRYPTION_KEY`, `MS_CLIENT_ID`/`MS_CLIENT_SECRET`/`MS_REDIRECT_URI` are pre-existing env vars this phase continues to depend on (unchanged), already covered by the existing demo-mode fallback (`msConfig().configured` gate) when absent.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Node built-in `node:test` + `node:assert/strict` |
| Config file | none — invoked via `package.json`'s `"test"` script glob |
| Quick run command | `node --require ts-node/register --test apps/api/src/domains/integrations/webhook.service.test.ts` (single file) |
| Full suite command | `npm test` (from `apps/api/`) — runs `node --require ts-node/register --test src/**/*.test.ts` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| CMIG-01 | `ensureFreshToken` refresh race is guarded by row-level lock | unit (mocked repository) | `node --require ts-node/register --test apps/api/src/domains/connectors/oauth2.test.ts` | ❌ Wave 0 |
| CMIG-01 | `outlookRepository` reads/writes `connections` not `integration_credentials` | unit (mocked `db.query`, asserting SQL text) | same pattern as `integrations.repository.test.ts` | ❌ Wave 0 |
| CMIG-02 | Company A's webhook secret cannot authenticate company B's traffic | integration (real DB, mirrors `plugins.marketplace.integration.test.ts`) | `node --require ts-node/register --test apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` | ❌ Wave 0 |
| CMIG-03 | Migration `034_...sql` copies `integration_credentials`/`api_credentials` rows into `connections` with correct status/enabled mapping | integration (real DB, run migration against a throwaway schema or use `db.query` fixtures matching the mapping table above) | manual/scripted verification during the migration's own plan-verification step | ❌ Wave 0 |
| CMIG-03 | `telematics.worker.ts` reads `connections`, not `api_credentials`, and decrypts via `secretBox` | unit (mocked `db.query`) | `node --require ts-node/register --test apps/api/src/workers/telematics.worker.test.ts` | ❌ Wave 0 (no existing test file for this worker) |

### Sampling Rate
- **Per task commit:** run the single new/modified test file directly (`node --require ts-node/register --test <file>`).
- **Per wave merge:** `npm test` (from `apps/api/`) — full suite, ~40 existing test files.
- **Phase gate:** Full suite green before `/gsd:verify-work`, plus a manual/scripted check that `034_...sql` applies cleanly against a copy of the current schema.

### Wave 0 Gaps
- [ ] `apps/api/src/domains/connectors/oauth2.test.ts` — covers CMIG-01's lock-guarded refresh (mock `connectorsRepository.claimConnectionForRefresh` returning `null` to prove no double-refresh, mirroring the concurrency-guard style already used in `core/testUtils/concurrentRace.test.ts` if that helper is reusable)
- [ ] `apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` — covers CMIG-02's negative cross-tenant test, following `plugins.marketplace.integration.test.ts`'s real-DB fixture pattern: insert two companies + two `connections` rows with distinct webhook secrets, compute a valid HMAC signature using company B's secret, POST it against company A's `connection_id`-scoped webhook URL, assert 401
- [ ] `apps/api/src/workers/telematics.worker.test.ts` — no existing test file for this worker at all; at minimum cover `fetchActiveIntegrations` reading `connections` and the defensive `api_key ?? key` credential parse (Pitfall 2)
- [ ] Framework install: none — `node:test` already configured

## Project Constraints (from CLAUDE.md)

| Directive | How this phase complies |
|---|---|
| No ORM — all schema changes via `NNN_description.sql` | `034_connector_reconciliation.sql`, idempotent (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, `RENAME ... IF EXISTS`) |
| SQL migrations follow existing numbered convention | Confirmed next number is `034` (last is `033_connector_registry.sql`) |
| DDD backend layering (`controller → service → repository → types → routes`) | `connectors/oauth2.ts` is a peer helper module (not a domain), following the same pattern Phase 40's `connectors.service.ts` already established for calling `connectorsRepository` directly; `outlook`/`integrations` domains keep their existing controller/service/repository split, only repointing repository internals |
| Reuse over rebuild (explicit project constraint) | Every recommendation above reuses Phase 40's lock/encryption/migration-tracking infrastructure rather than introducing parallel mechanisms |
| Existing 403 behavior (backend already blocks over-limit assignments) | Not applicable to this phase — CRM credit-risk semaphore is a different subsystem; no overlap with connector/webhook migration |

## Sources

### Primary (HIGH confidence — direct codebase inspection)
- `apps/api/src/domains/connectors/{connectors.repository.ts,connectors.service.ts,connectors.types.ts,connectors.controller.ts,connectors.routes.ts,dto/connectors.dto.ts}` — Phase 40's full lifecycle, the claim-with-lock pattern, the `ConnectionRow`/`ConnectionCredentials` shapes
- `database/migrations/033_connector_registry.sql` — `connections`/`connector_definitions`/`connection_logs` schema
- `apps/api/src/domains/outlook/{outlook.service.ts,outlook.repository.ts,outlook.controller.ts,outlook.routes.ts,outlook.types.ts,outlook.service.test.ts}` — the full OAuth2 flow to extract from, and the existing `node:test` conventions for this domain
- `apps/api/src/domains/integrations/{webhook.service.ts,webhook.controller.ts,webhook.service.test.ts,integrations.service.ts,integrations.repository.ts,integrations.types.ts,integrations.routes.ts}` — the real HMAC/token verification logic, `api_credentials`' inferred shape, and the existing route mounting for Samsara/Geotab webhooks
- `apps/api/src/workers/telematics.worker.ts` — the duplicate crypto implementation (D-06 target) and current `api_credentials` read
- `apps/api/src/routes/webhookRoutes.ts`, `apps/api/src/controllers/integrationsController.ts`, `apps/api/src/services/webhookService.ts`, `apps/api/src/services/integrationService.ts` — the dead legacy catch-all path (D-01), confirmed via `Grep` to have no other consumers
- `apps/api/src/domains/yard/gate.controller.ts` — confirmed `verifyTrustedPublicRequest` usage for `gate-anpr`/`gate-ocr`, untouched per D-02
- `apps/api/src/core/crypto/secretBox.ts` — encryption envelope, confirmed GCM-only, no SQL-side equivalent
- `apps/api/src/core/auth/request-context.ts` — `RequestContext`/`requireCompanyId`/`buildServiceRequestContext` shapes referenced in the oauth2.ts design
- `database/extensions.sql` (lines 68-80) — `integration_credentials` authoritative `CREATE TABLE`
- `docs/architecture/current-state-truth-matrix.md` (lines 100, 180) — confirms `api_credentials` has no migration-tracked `CREATE TABLE` (Phase 27 schema-truth gap)
- `apps/api/src/scripts/{migrate.ts,install.ts,install.test.ts}` — confirms only `.sql` files matching `^\d+_[\w-]+\.sql$` are auto-applied; any Node-based backfill must be a separate, manually-invoked script
- `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` — the real-DB, throwaway-fixture, cross-tenant-isolation test pattern to follow for the CMIG-02 negative test
- `apps/api/src/domains/integrations/integrations.repository.test.ts` — the mocked-`db.query`, SQL-text-assertion unit test pattern
- `apps/api/package.json` — confirms `node:test` is the only test runner configured (`"test": "node --require ts-node/register --test src/**/*.test.ts"`)
- `apps/workspaces/src/components/integrations/OutlookCard.tsx` — confirms the frontend consumes `OutlookStatus` only, no changes needed beyond backend data-source repointing

### Secondary (MEDIUM confidence)
- `.planning/research/SUMMARY.md`, `.planning/research/PITFALLS.md` — cross-referenced for Pitfall 8/9/10 framing and the Phase 41 delivery list, both grounded in the same direct code inspection this research repeated independently

### Tertiary (LOW confidence)
- None — every claim in this research is grounded in direct source reading of this specific codebase, not general industry knowledge.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new dependencies, everything reused verbatim from Phase 40/existing code
- Architecture: HIGH — every pattern is either a direct extraction of existing, working code or a minimal, precedented extension (URL-embedded lookup key, a common pattern for multi-tenant webhook routing)
- Pitfalls: HIGH — every pitfall is anchored to a specific line/file read in this session, not generic advice (per the SQL-cannot-decrypt finding, the legacy envelope shape mismatch, and the FK-filter requirement — all discovered by direct code reading, not assumed)

**Research date:** 2026-07-28
**Valid until:** 30 days (stable internal refactor, no external API/library surface to go stale)
