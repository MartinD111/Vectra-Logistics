# Phase 41: Outlook + Webhooks Migration - Pattern Map

**Mapped:** 2026-07-28
**Files analyzed:** 17 (6 new, 8 modified, 3 deleted whole-file + 1 route-mount edit)
**Analogs found:** 15 / 17 (2 have no analog — genuinely new patterns per RESEARCH.md)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `apps/api/src/domains/connectors/oauth2.ts` (NEW) | service (helper module) | request-response (OAuth2 token exchange) | `apps/api/src/domains/outlook/outlook.service.ts` (flow to extract) + `apps/api/src/domains/connectors/connectors.service.ts` (`ensureFreshToken` lock pattern to copy) | exact (extraction, not fresh design) |
| `apps/api/src/domains/connectors/oauth2.test.ts` (NEW) | test (unit, mocked repo) | request-response | `apps/api/src/domains/integrations/integrations.repository.test.ts` (mocked-`db.query`/mocked-method style) | role-match |
| `apps/api/src/domains/outlook/outlook.service.ts` (MODIFIED) | service | request-response + CRUD (token store) | itself (before/after diff) — delegates OAuth2 mechanics to `connectors/oauth2.ts` | exact |
| `apps/api/src/domains/outlook/outlook.repository.ts` (MODIFIED) | repository | CRUD | `apps/api/src/domains/connectors/connectors.repository.ts` (target table's CRUD shape: `upsertConnection`, `updateCredentials`, `disconnectConnection`) | role-match (same target table) |
| `apps/api/src/domains/integrations/webhook.service.ts` (MODIFIED) | service | request-response (HMAC verify) | itself (before/after) — `verifySamsaraSignature`/`verifyGeotabSignature` generalized to per-connection secret lookup | exact |
| `apps/api/src/domains/integrations/webhook.controller.ts` (MODIFIED) | controller | request-response | itself (before/after) — adds `:connectionId` param extraction | exact |
| `apps/api/src/domains/integrations/integrations.routes.ts` (MODIFIED) | route | request-response | itself (before/after) — route path gains `:connectionId` segment | exact |
| `apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` (NEW) | test (integration, real DB, cross-tenant) | request-response | `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` (real-DB throwaway-fixture cross-tenant isolation pattern) | exact (explicitly named in RESEARCH.md as the pattern to follow) |
| `apps/api/src/workers/telematics.worker.ts` (MODIFIED) | service (BullMQ worker) | batch / event-driven | itself (before/after) — `fetchActiveIntegrations`/`decryptApiKey` repointed | exact |
| `apps/api/src/workers/telematics.worker.test.ts` (NEW, no prior test file for this worker) | test (unit, mocked `db.query`) | batch | `apps/api/src/domains/integrations/integrations.repository.test.ts` (mocked `db.query`, SQL-text assertion style) | role-match |
| `apps/api/src/scripts/backfill-connection-webhook-secrets.ts` (NEW) | utility (one-time Node script) | batch / transform | `apps/api/src/scripts/migrate.ts` (script shape: top-level `main()`, `db.query`, `process.exit`, `.message`-only error logging) | role-match |
| `database/migrations/034_connector_reconciliation.sql` (NEW) | migration | batch (data reconciliation) | `database/migrations/033_connector_registry.sql` (idempotency idioms: `CREATE TABLE IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, header comment style) | exact |
| `apps/api/src/domains/integrations/integrations.repository.ts` (MODIFIED/retired reads) | repository | CRUD | itself — `findCredentialRow`/`upsertCredential` become dead once `telematics.worker.ts` is repointed | exact |
| `apps/api/src/routes/webhookRoutes.ts` (DELETE, whole file) | route | request-response | n/a — deletion target, not a pattern source | n/a |
| `apps/api/src/controllers/integrationsController.ts` (MODIFY: delete `receiveWebhook` export only — see Discovery note below) | controller | request-response | n/a — deletion target | n/a |
| `apps/api/src/services/webhookService.ts` (DELETE, whole file) | service | event-driven | n/a — deletion target | n/a |
| `apps/api/src/services/integrationService.ts` (MODIFY: delete `integrationRegistry`/adapter classes — see Discovery note below) | service | n/a | n/a — deletion target | n/a |

**No frontend files in scope.** `OutlookCard.tsx` (D-03) and `apps/workspaces/src/lib/api/outlook.api.ts` need zero changes — the `/api/v1/outlook/*` controller surface (`outlook.controller.ts`) and `OutlookStatus`/`ConnectResult` response shapes are preserved verbatim per D-04; only `outlook.repository.ts`'s internals move to a different backing table.

## Pattern Assignments

### `apps/api/src/domains/connectors/oauth2.ts` (NEW — service helper, request-response)

**Analogs:** `apps/api/src/domains/outlook/outlook.service.ts` (flow to extract) + `apps/api/src/domains/connectors/connectors.repository.ts`/`connectors.service.ts` (lock pattern to reuse)

**Imports pattern** — mirror `connectors.service.ts` lines 1-14:
```typescript
import { AppError } from '../../core/errors/AppError';
import { decryptSecret, encryptSecret } from '../../core/crypto/secretBox';
import { connectorsRepository } from './connectors.repository';
```

**Config-adapter pattern to preserve** — `outlook.service.ts` lines 21-30 (`msConfig()`), the shape `oauth2.ts`'s `OAuth2ProviderConfig` must accept from each caller:
```typescript
function msConfig() {
  const clientId = process.env.MS_CLIENT_ID;
  const clientSecret = process.env.MS_CLIENT_SECRET;
  const redirectUri = process.env.MS_REDIRECT_URI;
  const tenant = process.env.MS_TENANT || 'common';
  return {
    clientId, clientSecret, redirectUri, tenant,
    configured: Boolean(clientId && clientSecret && redirectUri),
  };
}
```
`outlook.service.ts` keeps this function and its own `OAuthState` JWT shape (lines 32, 76) — only the generic authorize/exchange/refresh mechanics move into `oauth2.ts`.

**Token-exchange pattern to extract** — `outlook.service.ts` lines 90-145 (`handleCallback`'s `URLSearchParams` body + `fetch(tokenUrl, {...})` + Graph `/me` best-effort lookup stays Outlook-specific, but the raw token-exchange POST is generic):
```typescript
const body = new URLSearchParams({
  client_id: cfg.clientId!,
  client_secret: cfg.clientSecret!,
  redirect_uri: cfg.redirectUri!,
  grant_type: 'authorization_code',
  code,
  scope: SCOPES,
});
const tokenRes = await fetch(`https://login.microsoftonline.com/${cfg.tenant}/oauth2/v2.0/token`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body,
});
if (!tokenRes.ok) throw new AppError(502, 'Token exchange with Microsoft failed');
```

**Pitfall 10 fix — row-level lock pattern to copy verbatim** — `connectors.repository.ts` lines 221-250 (`claimConnectionForRefresh`, single atomic UPDATE, no SELECT-then-UPDATE), and `connectors.service.ts` lines 134-191 (`ensureFreshToken`'s claim/refresh/release-lock control flow):
```typescript
async claimConnectionForRefresh(tenantId: string, id: string, workerId: string): Promise<ConnectionRow | null> {
  const { rows } = await db.query<ConnectionRow>(
    `UPDATE connections
     SET locked_at = NOW(), locked_by = $3, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2
       AND (locked_at IS NULL OR locked_at < NOW() - INTERVAL '5 minutes')
     RETURNING *`,
    [id, tenantId, workerId],
  );
  if (rows.length === 0) return null;
  return rows[0];
}
```
`outlook.service.ts`'s current `ensureFreshToken` (lines 311-342) has **no lock at all** — it directly reads `creds.expires_at` and calls `outlookRepository.upsert(companyId, refreshed)` unconditionally. The new `connectors/oauth2.ts::ensureFreshToken` must call `connectorsRepository.claimConnectionForRefresh` before refreshing and `connectorsRepository.releaseLock` (lines 278-285) in a `finally`/catch branch, exactly like `connectors.service.ts`'s `try { ... } finally { await connectorsRepository.releaseLock(...) }` shape (lines 168-190).

**Error handling pattern** — `AppError(502, ...)` for upstream token-exchange failures (matches `outlook.service.ts:114`); non-throwing `return creds` for "nothing to refresh yet" cases (matches `outlook.service.ts:313-316`); `connectors.service.ts`'s `needs_reauth` status flip on refresh failure (lines 179-186) is the model for "refresh itself failed" handling — `oauth2.ts` should surface a similar failure signal rather than throwing all the way through the caller's request handler.

---

### `apps/api/src/domains/outlook/outlook.repository.ts` (MODIFIED — repository, CRUD)

**Analog:** `apps/api/src/domains/connectors/connectors.repository.ts` (target table's CRUD shape)

**Current state (being replaced), full file already read — `apps/api/src/domains/outlook/outlook.repository.ts`:**
- `find(companyId)` reads `SELECT status, credentials_json, connected_at, last_sync_at FROM integration_credentials WHERE company_id = $1 AND provider_id = $2` (lines 15-25)
- `upsert(companyId, creds)` does `INSERT ... ON CONFLICT (company_id, provider_id) DO UPDATE ...` against `integration_credentials` (lines 44-56)
- `disconnect(companyId)` sets `status='disconnected', credentials_json='{}'` (lines 58-65)

**Target pattern to copy** — `connectors.repository.ts`'s `upsertConnection`/`updateCredentials`/`disconnectConnection`/`getConnection` methods (lines 59-183), scoped by `tenant_id + connector_id = 'outlook'` instead of `company_id + provider_id = 'outlook'`:
```typescript
async upsertConnection(
  tenantId: string,
  connectorId: string,
  patch: { status: ConnectionStatus; credentialsJson: string | null; connectedAt: Date | null; grantedActionKinds: string[] },
): Promise<ConnectionRow> {
  const { rows } = await db.query<ConnectionRow>(
    `INSERT INTO connections
       (tenant_id, connector_id, status, enabled, credentials_json, granted_action_kinds, connected_at, updated_at)
     VALUES ($1, $2, $3, TRUE, $4, $5, $6, NOW())
     ON CONFLICT (tenant_id, connector_id)
     DO UPDATE SET status = EXCLUDED.status, enabled = TRUE, credentials_json = EXCLUDED.credentials_json,
                   granted_action_kinds = EXCLUDED.granted_action_kinds, connected_at = EXCLUDED.connected_at,
                   last_error = NULL, updated_at = NOW()
     RETURNING *`,
    [tenantId, connectorId, patch.status, patch.credentialsJson, patch.grantedActionKinds, patch.connectedAt],
  );
  return rows[0];
}
```
`last_sync_at` has no equivalent on `connections` today — the migration adds `ALTER TABLE connections ADD COLUMN IF NOT EXISTS last_sync_at TIMESTAMPTZ;` (see migration section below), and `outlookRepository.updateLastSyncAt` (current file, lines 36-42) becomes a direct `UPDATE connections SET last_sync_at = $1 ... WHERE id = $2 AND tenant_id = $3` (no `connectorsRepository` method exists for this yet — add one, or write it inline in `outlook.repository.ts` against `connections` directly, matching `connectors.repository.ts`'s query style).

**Important constraint:** `outlookRepository`'s public method signatures (`find`, `upsert`, `disconnect`, `listConnectedMailboxes`, `updateLastSyncAt`) must **not change** — `outlook.service.ts`, `campaigns.service.ts` (line 5, 47), and `email.worker.ts` (lines 16, 24) all call these by name (D-04). Only the SQL inside each method changes (table `connections` instead of `integration_credentials`, filtered by `connector_id = 'outlook'` instead of `provider_id = 'outlook'`).

---

### `apps/api/src/domains/integrations/webhook.service.ts` (MODIFIED — service, request-response)

**Analog:** itself, before/after — full current file already read (189 lines)

**Current signature verification pattern (to generalize)** — lines 16-48 (`verifySamsaraSignature`), reads `process.env.SAMSARA_WEBHOOK_SECRET` directly:
```typescript
export function verifySamsaraSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
): void {
  if (!rawBody) throw new AppError(400, 'Raw request body is missing — captureRawBody middleware must precede this route');
  const secret = process.env.SAMSARA_WEBHOOK_SECRET;
  ...
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const sigBuffer = Buffer.from(signatureHeader);
  const expectedBuffer = Buffer.from(expected);
  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    throw new AppError(401, 'Invalid Samsara webhook signature');
  }
}
```
This exact HMAC/`timingSafeEqual` shape is preserved — only the secret source changes: instead of `process.env.SAMSARA_WEBHOOK_SECRET`, resolve `connection.credentials_json` for the `connectionId` passed in from the route, decrypt via `secretBox.decryptSecret`, and read `.webhook_secret` (RESEARCH.md Pattern 2, lines 269-300, already gives the target function bodies for `getConnectionWebhookSecret`/`verifyConnectionWebhookSignature` — copy verbatim, adjusting only to call a new `connectorsRepository.getConnectionById(connectionId)` method (does not exist yet on `connectorsRepository` — must be added, no-tenant-filter, single-row-by-id, following the exact style of `getConnection(tenantId, id)` at `connectors.repository.ts:59-65` minus the `tenant_id` predicate).

**`verifyTrustedPublicRequest` dispatcher (lines 119-133) stays structurally the same** — only the `case 'samsara'`/`case 'geotab'` branches change their argument shape (add `connectionId: string` param) and return type (`Promise<string /* tenantId */>` instead of `void`, since the caller now needs the resolved tenant for the DTO-parsing side, per RESEARCH.md's `verifyConnectionWebhookSignature` return signature). `case 'gate-anpr'`/`case 'gate-ocr'` (untouched per D-02) stay exactly as-is including `decodeTrustedGateToken` (lines 96-117).

**Error handling pattern:** `AppError(400/401/404/500)` — `400` missing raw body, `401` invalid/missing signature, `404` no connection found for the URL's `connectionId` (new — was previously impossible since there was no per-request lookup key at all), `500` misconfiguration. Keep this exact status-code vocabulary; do not introduce new codes.

---

### `apps/api/src/domains/integrations/webhook.controller.ts` (MODIFIED — controller, request-response)

**Analog:** itself, before/after — full current file already read (36 lines)

**Current pattern to extend** — lines 9-24 (`handleSamsaraWebhook`):
```typescript
export const handleSamsaraWebhook = asyncHandler(async (req: Request, res: Response) => {
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  verifyTrustedPublicRequest({
    edge: 'samsara',
    rawBody,
    signatureHeader: req.headers['x-samsara-signature'] as string | undefined,
  });
  await webhookService.processSamsaraWebhook(req.body);
  res.status(200).send('OK');
});
```
Change: pull `req.params.connectionId` and pass it through to the signature-verification call; keep the `asyncHandler` wrap, the raw-body middleware dependency comment, and the `res.status(200).send('OK')` "always 200, provider retries on non-2xx" convention exactly as today.

---

### `apps/api/src/domains/integrations/integrations.routes.ts` (MODIFIED — route, request-response)

**Analog:** itself, before/after — full current file already read (45 lines)

**Current mount pattern (lines 20-42)** — the `captureRawBody` middleware (raw-buffer capture + manual JSON re-parse) is reused unchanged; only the route path template changes:
```typescript
router.post('/webhooks/samsara', captureRawBody, handleSamsaraWebhook);
router.post('/webhooks/geotab',  handleGeotabWebhook);
```
becomes (per RESEARCH.md Pattern 2, line 306-307):
```typescript
router.post('/webhooks/samsara/:connectionId', captureRawBody, handleSamsaraWebhook);
router.post('/webhooks/geotab/:connectionId', handleGeotabWebhook);
```
The `captureRawBody` closure itself (lines 25-39) needs zero changes — Express still populates `req.params.connectionId` from the URL segment independent of the raw-body capture logic.

---

### `apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` (NEW — integration test, real DB, cross-tenant)

**Analog:** `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` (full file already read, 98 lines) — this is the explicit pattern RESEARCH.md names for the CMIG-02 negative test.

**Fixture scaffolding pattern to copy** (lines 1-59):
```typescript
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { db } from '../../core/db';

const companyAId = randomUUID();
const companyBId = randomUUID();
const testCompanyIds = [companyAId, companyBId];

before(async () => {
  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'Test Co A'), ($2, 'Test Co B')`,
    [companyAId, companyBId],
  );
  // insert one connections row per company, each with a distinct
  // encrypted webhook_secret inside credentials_json (via secretBox.encryptSecret)
});

after(async () => {
  await db.query(`DELETE FROM connections WHERE tenant_id = ANY($1::uuid[])`, [testCompanyIds]);
  await db.query(`DELETE FROM companies WHERE id = ANY($1::uuid[])`, [testCompanyIds]);
});
```

**Negative-assertion pattern to copy** (lines 69-75, the "NOT visible" test is the direct template for "cannot authenticate"):
```typescript
test('a draft version from another company is NOT visible cross-tenant', async () => {
  const { rows } = await db.query(
    `SELECT id FROM plugin_versions_visible($1) WHERE id = $2`,
    [companyBId, draftVersionId],
  );
  assert.equal(rows.length, 0);
});
```
CMIG-02's version (per RESEARCH.md Wave 0 Gaps, lines 556-557): insert two `connections` rows with distinct webhook secrets, compute a valid HMAC signature using company B's secret, POST it against company A's `connection_id`-scoped webhook URL (or call `verifyConnectionWebhookSignature` directly), assert the call throws `AppError` with `status === 401` — mirror `webhook.service.test.ts`'s `assert.throws` error-shape-checking idiom (below) rather than `assert.equal(rows.length, 0)`, since this is a function-throw assertion, not a row-count assertion.

**Error-assertion idiom to copy** — `apps/api/src/domains/integrations/webhook.service.test.ts` lines 22-27 (full file already read, 28 lines):
```typescript
test('verifyTrustedPublicRequest rejects missing gate tokens', () => {
  assert.throws(
    () => verifyTrustedPublicRequest({ edge: 'gate-ocr' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 401,
  );
});
```

---

### `apps/api/src/workers/telematics.worker.ts` (MODIFIED — service/worker, batch)

**Analog:** itself, before/after — full current file already read (300 lines)

**Current duplicate-crypto pattern to delete** (lines 30-53, `decryptApiKey`):
```typescript
interface EncryptedEnvelope { iv: string; tag: string; ciphertext: string; }
import crypto from 'crypto';
function decryptApiKey(envelopeJson: string): string {
  const keyHex = process.env.ENCRYPTION_KEY;
  if (!keyHex || keyHex.length !== 64) throw new Error('[Telematics] ENCRYPTION_KEY env var is missing or invalid');
  const key = Buffer.from(keyHex, 'hex');
  const { iv, tag, ciphertext } = JSON.parse(envelopeJson) as EncryptedEnvelope;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  const plain = decipher.update(Buffer.from(ciphertext, 'hex')) + decipher.final('utf8');
  return (JSON.parse(plain) as { key: string }).key;
}
```
Replace with `secretBox.decryptSecret` (D-06) plus the defensive `api_key ?? key` read (RESEARCH.md's "Defensive credential read", lines 480-492 — copy verbatim):
```typescript
import { decryptSecret } from '../core/crypto/secretBox';
function extractApiKey(credentialsJson: string): string {
  const parsed = JSON.parse(decryptSecret(credentialsJson)) as { api_key?: string; key?: string };
  const apiKey = parsed.api_key ?? parsed.key;
  if (!apiKey) throw new Error('No api_key/key field in decrypted credentials');
  return apiKey;
}
```

**Query to repoint** — `fetchActiveIntegrations` (lines 117-125), currently:
```typescript
async function fetchActiveIntegrations(): Promise<ActiveIntegration[]> {
  const { rows } = await db.query<ActiveIntegration>(
    `SELECT company_id, provider, credentials_json
     FROM api_credentials
     WHERE provider IN ('samsara', 'geotab') AND status = 'active'`,
  );
  return rows;
}
```
becomes a query against `connections` (`connector_id IN ('samsara','geotab') AND status = 'connected' AND enabled = true`), matching `connectors.repository.ts`'s `claimDueConnectionsForHealthCheck`-style `WHERE enabled = true AND status <> 'disconnected'` predicate shape (lines 194-219) but as a simple `SELECT`, not a claim.

**Everything else in this file is unchanged**: `sweepCompany`'s staggering (`STAGGER_MS`, lines 180-228), `fetchSamsaraPositions`/`fetchGeotabPositions` mocked adapters (lines 69-113), `persistLocations` (lines 141-172), the BullMQ `Worker`/`scheduleTelematicsSync` wiring (lines 230-299) — none of these touch credentials or the source table.

---

### `apps/api/src/workers/telematics.worker.test.ts` (NEW — no prior test file for this worker)

**Analog:** `apps/api/src/domains/integrations/integrations.repository.test.ts` (full file already read, 24 lines) — mocked-`db.query`, SQL-text-assertion style:
```typescript
import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';

afterEach(() => { mock.restoreAll(); });

test('findCredentialRow scopes the lookup by company_id and provider', async () => {
  let capturedSql = '';
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedSql = sql;
    return { rows: [] };
  });
  await integrationsRepository.findCredentialRow('company-1', 'samsara');
  assert.match(capturedSql, /company_id = \$1 AND provider = \$2/);
});
```
Apply the same `mock.method(db, 'query', ...)` idiom to assert `fetchActiveIntegrations` queries `connections` (not `api_credentials`) and filters `connector_id IN ('samsara','geotab')`; separately unit-test `extractApiKey`'s defensive `api_key ?? key` parse with both legacy-shape and new-shape fixture JSON (no DB mock needed for that half).

---

### `apps/api/src/scripts/backfill-connection-webhook-secrets.ts` (NEW — one-time Node script)

**Analog:** `apps/api/src/scripts/migrate.ts` (full file already read, 78 lines) — script shape/conventions:
```typescript
import { db } from '../core/db';

async function main() {
  try {
    // ... work ...
    console.log('Done.');
    await db.end();
    process.exit(0);
  } catch (err) {
    console.error(`FATAL: ${(err as Error).message}`);
    process.exit(1);
  }
}

main();
```
Combine with `secretBox`'s `encryptSecret`/`decryptSecret` (already read, `apps/api/src/core/crypto/secretBox.ts`) for the actual per-row work: `SELECT` rows where `connector_id IN ('samsara','geotab')`, decrypt `credentials_json`, check for existing `webhook_secret` (idempotency — skip if present per Pitfall 6), generate `crypto.randomBytes(32).toString('hex')`, merge into the decrypted object, re-encrypt via `encryptSecret(JSON.stringify(merged), 'default', 1)`, `UPDATE connections SET credentials_json = $1 WHERE id = $2` (reuse `connectorsRepository.updateCredentials` if convenient, or a raw query matching its shape at `connectors.repository.ts:148-156`). Log per-row success/failure with `.message`-only error logging, matching `migrate.ts`'s "never log the raw error object" convention (line 61-63 comment).

---

### `database/migrations/034_connector_reconciliation.sql` (NEW — migration, batch reconciliation)

**Analog:** `database/migrations/033_connector_registry.sql` (full file already read, 101 lines) — idempotency idioms and header-comment style to copy:
- Header comment block explaining what the migration does, why, and what invariant it establishes (lines 1-14 of 033 are the exact prose style to match)
- `CREATE TABLE IF NOT EXISTS` (033 lines 16, 34, 68)
- `INSERT ... ON CONFLICT (...) DO NOTHING` for catalog seed rows (033 lines 91-100)
- Inline comments explaining *why*, not just *what*, immediately above non-obvious constraints (e.g. 033 lines 27-33 explaining `connections_tenant_connector_uniq`)

**Full skeleton already drafted in RESEARCH.md lines 416-478** — this is the concrete SQL to use as the starting point verbatim (schema-formalization for `api_credentials`, `last_sync_at` column add, catalog seed for `outlook`/`samsara`/`geotab`, two `INSERT ... SELECT ... ON CONFLICT DO NOTHING` reconciliation blocks, and `ALTER TABLE ... RENAME TO ..._retired_034` for both legacy tables). Column-mapping tables (RESEARCH.md lines 381-412) give the exact source→target field mapping including the `status`/`enabled` CASE-mapping logic (Pitfall 3) and the `provider IN ('samsara','geotab')` filter (Pitfall 4).

---

## Shared Patterns

### Encryption (secretBox)
**Source:** `apps/api/src/core/crypto/secretBox.ts` (full file already read, 61 lines)
**Apply to:** `oauth2.ts` (token credential encryption), `outlook.repository.ts` (unchanged call sites, already uses this), `webhook.service.ts` (per-connection webhook secret decrypt), `telematics.worker.ts` (D-06 consolidation), `backfill-connection-webhook-secrets.ts` (secret generation + re-encryption)
```typescript
export function encryptSecret(plaintext: string, keyId: string = 'default', keyVersion: number = 1): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({ iv: iv.toString('hex'), tag: tag.toString('hex'), ciphertext: ciphertext.toString('hex'), key_id: keyId, key_version: keyVersion });
}

export function decryptSecret(envelopeJson: string): string {
  const key = getEncryptionKey();
  const { iv, tag, ciphertext } = JSON.parse(envelopeJson) as EncryptedEnvelope;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  return decipher.update(Buffer.from(ciphertext, 'hex')) + decipher.final('utf8');
}
```
This is the single encryption implementation D-06 consolidates the whole platform onto — no file in this phase should hand-roll `crypto.createCipheriv`/`createDecipheriv` directly; always call through `secretBox`.

### Row-level claim-with-lock (refresh-race guard)
**Source:** `apps/api/src/domains/connectors/connectors.repository.ts` lines 221-285 (`claimConnectionForRefresh`, `releaseLock`)
**Apply to:** `connectors/oauth2.ts`'s `ensureFreshToken` (the Pitfall 10 fix for Outlook)
```typescript
async claimConnectionForRefresh(tenantId: string, id: string, workerId: string): Promise<ConnectionRow | null> {
  const { rows } = await db.query<ConnectionRow>(
    `UPDATE connections SET locked_at = NOW(), locked_by = $3, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2 AND (locked_at IS NULL OR locked_at < NOW() - INTERVAL '5 minutes')
     RETURNING *`,
    [id, tenantId, workerId],
  );
  return rows.length === 0 ? null : rows[0];
}
```
Single atomic UPDATE — never a `SELECT ... FOR UPDATE` followed by a separate `UPDATE` call, because `db` is a raw `pg.Pool` where each `db.query()` call commits its own implicit transaction (see the doc comment at `connectors.repository.ts:221-238` for the full reasoning — reproduce this reasoning as a comment in `oauth2.ts` too, since it's non-obvious).

### AppError + asyncHandler
**Source:** `apps/api/src/core/errors/AppError.ts`, `apps/api/src/core/errors/asyncHandler.ts` (referenced throughout `outlook.controller.ts`, `webhook.controller.ts`, `connectors.service.ts`)
**Apply to:** All controller/service files touched in this phase
```typescript
export const someHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json(await someService.doThing(companyOf(req)));
});
// AppError(status, message) thrown anywhere inside is caught by the global error handler.
```

### Test conventions (`node:test` + `node:assert/strict`)
**Source:** `apps/api/package.json`'s `"test"` script; `webhook.service.test.ts`, `integrations.repository.test.ts`, `plugins.marketplace.integration.test.ts`
**Apply to:** All three new test files this phase adds
- Unit/mocked: `mock.method(db, 'query', async (sql, params) => ({ rows: [...] }))` + `assert.match(capturedSql, /.../)`, cleaned up with `afterEach(() => mock.restoreAll())`.
- Integration/real-DB: `before`/`after` hooks scoped to throwaway `randomUUID()` company ids, full `DELETE FROM ... WHERE tenant_id = ANY($1::uuid[])` cleanup in `after`.
- Error-shape assertions: `assert.throws(() => fn(), (error) => error instanceof Error && (error as { status?: number }).status === 401)`.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| Webhook `connection_id`-in-URL routing itself (the design, not a file) | route/service | request-response | RESEARCH.md's own Summary (line 50, 325) states this is the one genuinely new pattern in the phase — no prior code in this repo resolves "which tenant/connection is this" from an unauthenticated inbound request with zero session. RESEARCH.md Pattern 2 (lines 263-309) is the fully worked design; treat that as the source of truth since no codebase analog exists. |
| `connectorsRepository.getConnectionById(connectionId)` (new repository method, no tenant filter, single-row-by-id) | repository | request-response | No existing method on `connectors.repository.ts` does an un-scoped single-row lookup by id — every existing read (`getConnection`, `findConnectionByConnector`) takes `tenantId` as a required filter, by design (see the class-level doc comment at `connectors.repository.ts:12-19`). The webhook use case is the first legitimate exception to that rule; model it structurally like `getConnection` (lines 59-65) minus the `AND tenant_id = $2` clause, and add a doc comment explaining why the exception is safe (the URL path segment itself is the lookup key, not attacker-controlled tenant data). |

## Discovery Note for the Planner (found during pattern mapping, not in CONTEXT.md/RESEARCH.md)

While confirming D-01's deletion scope, direct code reading turned up a **second legacy `/api/integrations` mount** that RESEARCH.md's consumer-search did not surface, because it searched for `receiveWebhook` specifically, not `integrationRegistry`:

- `apps/api/src/server.ts:19,80` mounts `apps/api/src/routes/integrationsRoutes.ts` at `/api/integrations` (separate from and parallel to the DDD `/api/v1/integrations` mount at `domains/index.ts:41`).
- `integrationsRoutes.ts` wires `listIntegrations`, `getConnectedIntegrations`, `connectIntegration`, `disconnectIntegration`, `testIntegration` — all five exported from `apps/api/src/controllers/integrationsController.ts`.
- **All five** of those handlers import `integrationRegistry` from `apps/api/src/services/integrationService.ts` (`integrationsController.ts:3-6`), the exact module D-01 says to delete ("`integrationRegistry` stub adapters").
- Deleting `integrationRegistry`/the adapter classes (as D-01 literally requires) without also removing or rewiring `integrationsController.ts`'s other four exports (and `integrationsRoutes.ts`, and the `server.ts:80` mount) will fail to compile.

This is a concrete scoping gap between D-01's stated deletion list and its actual blast radius — worth a planner decision (delete the whole `/api/integrations` legacy mount + `integrationsController.ts` + `integrationsRoutes.ts`, since it duplicates the DDD `/api/v1/integrations` surface and is itself dead-ish scaffolding per its own `try/catch "table may not exist yet"` guards, vs. some narrower surgical extraction). Not resolved here since it is a scope decision, not a pattern-mapping question — flagging so the plan doesn't discover a TypeScript compile break mid-implementation.

## Metadata

**Analog search scope:** `apps/api/src/domains/{connectors,outlook,integrations,plugins}`, `apps/api/src/workers`, `apps/api/src/scripts`, `apps/api/src/routes`, `apps/api/src/controllers`, `apps/api/src/services`, `apps/api/src/core/crypto`, `database/migrations`, `apps/workspaces/src/components/integrations`, `apps/workspaces/src/lib/api`
**Files scanned:** 24 read in full (no re-reads; all within single-file size limits, no file exceeded 2,000 lines)
**Pattern extraction date:** 2026-07-28
