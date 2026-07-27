# Phase 40: Connector Registry Foundation - Pattern Map

**Mapped:** 2026-07-27
**Files analyzed:** 17 (backend domain skeleton, migration, secretBox extension, worker, UI)
**Analogs found:** 17 / 17 (all have a strong existing analog — this is a "generalize from an existing reference implementation" phase per RESEARCH.md/STATE.md)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `apps/api/src/domains/connectors/connectors.types.ts` | types | CRUD + event-driven | `apps/api/src/domains/outlook/outlook.types.ts` + `apps/api/src/domains/workflows/workflows.types.ts` (run/step shape) + `apps/api/src/domains/plugins/plugins.types.ts` (`granted_action_kinds`) | exact (composite) |
| `apps/api/src/domains/connectors/connectors.repository.ts` | repository | CRUD + claim-with-lock | `apps/api/src/domains/outlook/outlook.repository.ts` (upsert/find/encrypt) + `apps/api/src/core/events/outbox.ts` (`claimDueEvents` lock idiom) + `apps/api/src/domains/actions/actions.repository.ts` (idempotent invocation insert) | exact (composite) |
| `apps/api/src/domains/connectors/connectors.service.ts` | service | request-response + OAuth2 | `apps/api/src/domains/outlook/outlook.service.ts` (demo-mode branching, `ensureFreshToken`) | exact |
| `apps/api/src/domains/connectors/connectors.controller.ts` | controller | request-response | `apps/api/src/domains/outlook/outlook.controller.ts` | exact |
| `apps/api/src/domains/connectors/connectors.routes.ts` | routes | request-response | `apps/api/src/domains/actions/actions.routes.ts` + `apps/api/src/domains/plugins/plugins.routes.ts` (literal-before-wildcard ordering) | exact |
| `apps/api/src/domains/connectors/dto/connectors.dto.ts` | dto | validation | `apps/api/src/domains/actions/dto/actions.dto.ts` (`ActionConnectorInvokeInputSchema` already declared — reuse, don't reinvent) | exact |
| `apps/api/src/domains/index.ts` (modified) | route-registration | — | existing file, append `connectorsRouter` mount | exact |
| `database/migrations/033_connector_registry.sql` | migration | schema | `database/migrations/030_actions.sql` + `031_plugins.sql` + `026_event_outbox.sql` | exact (composite) |
| `apps/api/src/core/crypto/secretBox.ts` (modified) | utility | encrypt/decrypt | itself — extend `EncryptedEnvelope` in place | exact |
| `apps/api/src/workers/connectorHealthCheck.worker.ts` | worker | event-driven / claim-with-lock | `apps/api/src/workers/eventOutbox.worker.ts` (repeatable job + dispatch loop) + `apps/api/src/workers/telematics.worker.ts` (per-row sweep/stagger, decrypt-per-row) | exact (composite) |
| `apps/api/src/server.ts` (modified) | config/bootstrap | — | existing `startEventOutboxWorker()`/`scheduleEventOutboxDispatch()` call site | exact |
| `apps/api/src/domains/actions/actions.handlers.ts` (modified) | service (handler registry) | event-driven | itself — add `action.connector.invoke` handler entry | exact |
| `apps/workspaces/src/lib/api/connectors.api.ts` | api-client | request-response | `apps/workspaces/src/lib/api/outlook.api.ts` | exact |
| `apps/workspaces/src/lib/hooks/useConnectors.ts` | hook | request-response | `apps/workspaces/src/lib/hooks/useOutlook.ts` | exact |
| `apps/workspaces/src/components/integrations/ConnectorCard.tsx` | component | request-response | `apps/workspaces/src/components/integrations/OutlookCard.tsx` | exact |
| `apps/workspaces/src/app/integrations/page.tsx` (modified) | component | request-response | itself — extend, mirroring how `<OutlookCard />` is already dropped in above `TAB_CATEGORIES` | exact |
| `apps/workspaces/src/app/automations/page.tsx` (read-only reference, not modified) | component | — | "Latest Manual Run" inline block (lines 110-128) — pattern source for D-08's run-log expander inside `ConnectorCard.tsx` | reference only |

## Pattern Assignments

### `apps/api/src/domains/connectors/connectors.types.ts` (types)

**Analogs:** `outlook.types.ts` (credential/status shape) + `workflows.types.ts` (run/step shape) + `plugins.types.ts` (grant array) + `actions.types.ts` (`ACTION_KINDS` already reserves `'action.connector.invoke'`, line 7)

**Status/credentials shape to mirror** (`outlook.types.ts` lines 1-21):
```typescript
export interface OutlookStatus {
  connected: boolean;
  email: string | null;
  connected_at: string | null;
  demo: boolean;
}

export interface OutlookCredentials {
  demo: boolean;
  email: string | null;
  access_token?: string;
  refresh_token?: string;
  expires_at?: number; // epoch ms
  scope?: string;
}
```
For connectors this generalizes to a `ConnectionStatus` (`status: 'connected'|'disconnected'|'error'|'needs_reauth'`, `demo`, `enabled`) and a provider-agnostic `ConnectionCredentials` envelope stored via the extended `secretBox`.

**Run/step-log shape to reuse verbatim for `connection_logs`** (`workflows.types.ts` lines 46-88):
```typescript
export interface WorkflowRunRow {
  id: string;
  tenant_id: string;
  workflow_id: string;
  workflow_version: number;
  trigger_type: string;
  status: WorkflowRunStatus;
  idempotency_key: string;
  correlation_id: string;
  event_id: string;
  attempts: number;
  started_at: Date | null;
  completed_at: Date | null;
  failed_at: Date | null;
  error_text: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface WorkflowRunStepRow {
  id: string;
  tenant_id: string;
  workflow_run_id: string;
  workflow_id: string;
  node_id: string;
  node_kind: string;
  step_order: number;
  status: WorkflowStepStatus;
  attempts: number;
  started_at: Date | null;
  completed_at: Date | null;
  failed_at: Date | null;
  error_text: string | null;
  output: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface WorkflowRunDetail {
  run: WorkflowRunRow;
  steps: WorkflowRunStepRow[];
}
```
CONN-04's `connection_logs` should rename `workflow_id`→`connection_id`, `node_kind`→something like `'connect'|'refresh'|'health_check'|'invoke'`, and drop `workflow_version`/`node_id` (no graph concept) — but keep `status`/`attempts`/`started_at`/`completed_at`/`error_text`/`created_at` identical.

**Grant array precedent to reuse for CONN-06** (`plugins.types.ts` line 44, on `PluginInstallDetail`):
```typescript
export interface PluginInstallDetail {
  install: PluginInstallRow;
  manifest: Record<string, unknown>;
  granted_action_kinds: string[];
  update_available_version: string | null;
  pinned_version_status: PluginReviewStatus;
  revoked_reason: string | null;
}
```
Per CONTEXT.md's Claude's Discretion, connections should carry their own `granted_action_kinds: string[]` column mirroring this — not extend `installed_action_grants` with a second scoping column (that pattern is already reserved for `plugin_install_id`; adding a `connection_id` alternative to the same table would double the `NULLS NOT DISTINCT` composite-key complexity for no benefit — a sibling grant column on `connections` is simpler).

**Fixed vocabulary entry already reserved** (`actions.types.ts` line 3-8):
```typescript
export const ACTION_KINDS = [
  'action.notification.create',
  'action.workflow.run',
  'action.record.update',
  'action.connector.invoke',
] as const;
```
And the input/output schema already declared, unused (`actions/dto/actions.dto.ts` lines 27-31, 48-50):
```typescript
const ActionConnectorInvokeInputSchema = z.object({
  connector_id: z.string().min(1),
  operation: z.string().min(1),
  payload: z.record(z.string(), z.unknown()).optional(),
});
const ActionConnectorInvokeOutputSchema = z.object({
  result: z.record(z.string(), z.unknown()),
});
```
CONN-06 wires a real handler for `action.connector.invoke` into `actions.handlers.ts`'s `ACTION_HANDLERS` registry (static-dispatch-only per the comment on `ActionHandlerFn` in `actions.types.ts` lines 66-72) — it must call into `connectorsService`, not add a parallel invocation path.

---

### `apps/api/src/domains/connectors/connectors.repository.ts` (repository, CRUD + claim-with-lock)

**Analog 1 — CRUD/encrypt-decrypt pattern** (`outlook.repository.ts`, full file, 68 lines):
```typescript
async find(companyId: string): Promise<{...} | null> {
  const { rows } = await db.query<ConnectionRow>(
    `SELECT status, credentials_json, connected_at, last_sync_at
     FROM integration_credentials WHERE company_id = $1 AND provider_id = $2`,
    [companyId, PROVIDER],
  );
  if (rows.length === 0) return null;
  let creds: OutlookCredentials = { demo: false, email: null };
  try { creds = JSON.parse(decryptSecret(rows[0].credentials_json)); } catch { /* keep default */ }
  return { status: rows[0].status, creds, connected_at: rows[0].connected_at, last_sync_at: rows[0].last_sync_at };
}

async upsert(companyId: string, creds: OutlookCredentials): Promise<void> {
  await db.query(
    `INSERT INTO integration_credentials
       (company_id, provider_id, credentials_json, status, connected_at, updated_at)
     VALUES ($1, $2, $3, 'connected', NOW(), NOW())
     ON CONFLICT (company_id, provider_id)
     DO UPDATE SET credentials_json = EXCLUDED.credentials_json,
                   status = 'connected', connected_at = NOW(), updated_at = NOW(),
                   sync_error = NULL`,
    [companyId, PROVIDER, encryptSecret(JSON.stringify(creds))],
  );
}
```
`connections` is per-tenant AND per-connector-definition (unlike Outlook's singleton-per-company table), so the new repository's unique key is `(tenant_id, connector_definition_id)` or `(tenant_id, connector_id, instance_slug)` — not a single `PROVIDER` constant.

**Analog 2 — claim-with-lock idiom for CONN-03/CONN-05, mirror exactly** (`apps/api/src/core/events/outbox.ts` lines 114-141, `claimDueEvents`):
```sql
WITH due AS (
   SELECT id
   FROM event_outbox
   WHERE attempts < max_attempts
     AND (
       (status = 'pending' AND next_attempt_at <= NOW())
       OR (status = 'publishing' AND locked_at < NOW() - INTERVAL '5 minutes')
     )
   ORDER BY created_at ASC
   FOR UPDATE SKIP LOCKED
   LIMIT $1
 )
 UPDATE event_outbox e
 SET status = 'publishing',
     attempts = e.attempts + 1,
     locked_at = NOW(),
     locked_by = $2,
     updated_at = NOW(),
     last_error = NULL
 FROM due
 WHERE e.id = due.id
 RETURNING e.*
```
`claimDueConnectionsForHealthCheck(workerId, limit)` should mirror this exactly: `connections.next_health_check_at <= NOW()` instead of `next_attempt_at`, same `locked_at`/`locked_by`/`FOR UPDATE SKIP LOCKED` stale-lock reclaim window. The token-refresh race guard (CONN-05) should reuse the identical `locked_at`/`locked_by` columns on `connections` itself (single-row `SELECT ... FOR UPDATE SKIP LOCKED` at refresh time, not a separate lock table) — per Pitfall 10 and CONTEXT.md's Claude's Discretion note.

**Analog 3 — idempotent write pattern for `connection_logs` inserts** (`actions.repository.ts` lines 13-53, `createOrFindInvocation`):
```typescript
const { rows } = await client.query<ActionInvocationRow>(
  `INSERT INTO action_invocations
     (tenant_id, action_kind, trigger_source, status, idempotency_key,
      correlation_id, event_id, input_redacted, created_by)
   VALUES ($1, $2, $3, 'queued', $4, $5, $6, $7, $8)
   ON CONFLICT (tenant_id, action_kind, idempotency_key) DO NOTHING
   RETURNING *`,
  [...],
);
if (rows[0]) return { invocation: rows[0], created: true };
// fallback SELECT on conflict
```

---

### `apps/api/src/domains/connectors/connectors.service.ts` (service, request-response + OAuth2)

**Analog:** `outlook.service.ts` (346 lines) — demo-mode branching is the exact D-03 precedent.

**Demo-mode config gate to mirror** (lines 21-30):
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
The Test Connector is D-03 "fully simulated, no real network calls" — so it doesn't need an env-var-driven `configured` gate at all; it's always in "demo" mode. Keep the *shape* (a small function that decides simulated vs. real branching) so a later real connector (Phase 42 Gmail) can plug in the same way Outlook does.

**beginConnect demo branch to mirror** (lines 53-74):
```typescript
async beginConnect(
  companyId: string, userId: string | null, userEmail: string | null,
): Promise<{ mode: 'demo'; status: OutlookStatus } | { mode: 'redirect'; authorizeUrl: string }> {
  const cfg = msConfig();
  const ctx = buildServiceRequestContext(companyId, 'outlook-connect');

  if (!cfg.configured) {
    const mode = capabilityService.resolveCapabilityMode(ctx, 'outlook.connect', {
      available: false,
      explicitFallbackLabel: 'Sample mailbox',
    });
    if (!mode.allowed) {
      throw new AppError(503, 'Outlook integration is unavailable in this deployment');
    }
    const creds: OutlookCredentials = { demo: true, email: userEmail ?? 'demo@outlook.local' };
    await outlookRepository.upsert(companyId, creds);
    await recordEvent({
      tenantId: companyId, actorId: userId, verb: 'integration.connected',
      objectType: 'integration', payload: { provider: 'outlook', demo: true },
    });
    return { mode: 'demo', status: await this.getStatus(companyId) };
  }
  ...
}
```

**Token-refresh-on-read pattern to mirror for CONN-05** (`ensureFreshToken`, lines 311-342):
```typescript
private async ensureFreshToken(companyId: string, creds: OutlookCredentials): Promise<OutlookCredentials> {
  if (!creds.expires_at || creds.expires_at > Date.now() + 60_000) return creds;
  if (!creds.refresh_token) return creds;
  const cfg = msConfig();
  if (!cfg.configured) return creds;
  // ... POST refresh_token grant ...
  const refreshed: OutlookCredentials = {
    ...creds,
    access_token: tok.access_token,
    refresh_token: tok.refresh_token ?? creds.refresh_token,
    expires_at: tok.expires_in ? Date.now() + tok.expires_in * 1000 : undefined,
    scope: tok.scope ?? creds.scope,
  };
  await outlookRepository.upsert(companyId, refreshed);
  return refreshed;
}
```
CONN-05's race guard extends this pattern by wrapping the refresh in the repository's row-level lock (Analog 2 above) before mutating credentials — Outlook's own `ensureFreshToken` has no lock today (single-connection-per-company, low collision risk); the generic connector registry needs the lock because health-check-triggered refresh and on-demand "test connection"-triggered refresh can race for the same connection row.

**Failure → "Needs re-auth" state (D-10):** no direct existing precedent for a distinct status value; model it as a fourth `ConnectionStatus` value alongside `outlook.repository.ts`'s existing `'connected'|'disconnected'` strings — set it in the service when a refresh attempt itself throws (not just when `expires_at` is stale), matching D-10's product requirement literally.

---

### `apps/api/src/domains/connectors/connectors.controller.ts` (controller, request-response)

**Analog:** `outlook.controller.ts` (full file, 50 lines) — thin delegation, `companyOf(req)` helper, `asyncHandler` wrap.
```typescript
const companyOf = (req: AuthRequest): string => {
  const companyId = req.user?.company_id;
  if (!companyId) throw new AppError(403, 'No company associated');
  return companyId;
};

export const getStatus = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ status: await outlookService.getStatus(companyOf(req)) });
});

export const connect = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await outlookService.beginConnect(
    companyOf(req), req.user?.id ?? null, (req.body?.email as string) ?? null,
  );
  res.json(result);
});

export const disconnect = asyncHandler(async (req: AuthRequest, res: Response) => {
  await outlookService.disconnect(companyOf(req), req.user?.id ?? null);
  res.status(204).send();
});
```
`asyncHandler` itself (`core/errors/asyncHandler.ts`, 9 lines) is the standard wrapper — every new controller export must use it, no bare async route handlers.

Connectors' controller additionally needs list-catalog (`GET /connectors`), per-connection CRUD (`GET/POST/PATCH/DELETE /connections/:id`), toggle-enable (`POST /connections/:id/toggle`), test-connection (`POST /connections/:id/test`), and log listing (`GET /connections/:id/logs`) — none of these have a 1:1 Outlook analog since Outlook is a company-wide singleton; use `actions.controller.ts`'s multi-endpoint export style (several small `asyncHandler`-wrapped exports per file) as the structural precedent for "many thin CRUD-ish endpoints in one controller file," combined with Outlook's `companyOf`-then-delegate body style.

---

### `apps/api/src/domains/connectors/connectors.routes.ts` (routes, request-response)

**Analog 1 — simple auth + capability gate** (`actions.routes.ts`, full file):
```typescript
const router = Router();
router.use(authenticateToken);

router.post('/invoke', requireCapability('action.invoke'), invokeAction);
router.get('/invocations/:id', getInvocationDetail);
router.post('/grants', requireCapability('workspace.admin'), createGrant);
router.get('/grants', requireCapability('workspace.admin'), listGrants);

export default router;
```

**Analog 2 — literal-before-wildcard route ordering discipline (T-37-14), critical for `/connections/:id/*` sub-routes** (`plugins.routes.ts` lines 51-58, 83-85):
```typescript
// `/installs`-prefixed literal routes must be registered before the generic
// `/:id/...` wildcard routes below, or Express would greedily match
// `installs` as an `:id` param value (T-37-14).
router.get('/installs', requireCapability('program.build'), listPluginInstalls);
router.post('/installs/:id/upgrade', requireCapability('workspace.admin'), upgradePluginInstall);
...
router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);
```
Apply the identical discipline: `GET /` (catalog list) and any `/connections`-prefixed literal routes before `/:id/*` wildcards for a single connection.

**Mount point** — `apps/api/src/domains/index.ts` (append, mirroring line 25-26/53 pattern):
```typescript
import actionsRouter from './actions/actions.routes';
import pluginsRouter from './plugins/plugins.routes';
...
router.use('/actions', actionsRouter);
router.use('/plugins', pluginsRouter);
```
Add `import connectorsRouter from './connectors/connectors.routes';` and `router.use('/connectors', connectorsRouter);` in the same style.

---

### `apps/api/src/domains/connectors/dto/connectors.dto.ts` (dto, validation)

**Analog:** `actions/dto/actions.dto.ts` — Zod schemas, one per operation, exported as named consts consumed by the service (never the controller) via `.safeParse()`.
```typescript
const ActionConnectorInvokeInputSchema = z.object({
  connector_id: z.string().min(1),
  operation: z.string().min(1),
  payload: z.record(z.string(), z.unknown()).optional(),
});
```
Reuse this exact schema (already declared, unused) for CONN-06's invoke path rather than declaring a competing one in the new `connectors` domain — the new domain's DTOs should cover connection create/update/credentials-input/toggle/test, and defer to `actions.dto.ts`'s existing schema for the invoke envelope.

---

### `database/migrations/033_connector_registry.sql` (migration, schema)

**Analog 1 — outbox-style claim-lock columns** (`026_event_outbox.sql` lines 7-38):
```sql
CREATE TABLE IF NOT EXISTS event_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  ...
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'publishing', 'published', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  ...
);
CREATE INDEX IF NOT EXISTS event_outbox_pending_idx
  ON event_outbox (status, next_attempt_at, created_at)
  WHERE status IN ('pending', 'publishing');
```
`connections` needs the equivalent partial index shape for health-check scheduling: `next_health_check_at`, `locked_at`, `locked_by`, `WHERE enabled = true`.

**Analog 2 — run/step tables, CHECK-based enums, index-per-lookup convention** (`030_actions.sql`, full file, 77 lines) — copy the table skeleton (PK `gen_random_uuid()`, `tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE`, `CHECK (status IN (...))`, `attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0)`, `created_at`/`updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`) verbatim for `connection_logs`, and its `UNIQUE (tenant_id, action_kind, idempotency_key)` constraint pattern for `connections`' own uniqueness (`UNIQUE (tenant_id, connector_definition_id)` or similar, per Claude's Discretion on exact naming).

**Analog 3 — header comment convention + idempotent seed via `ON CONFLICT DO NOTHING`** (`031_plugins.sql` lines 1-17, 77-110):
```sql
-- Migration: Backend Plugin Registry & Install. Apply after 030. Idempotent.
--
-- Establishes the schema every later Phase 37 plan builds on: ...
```
Apply the same header convention: `-- Migration: Connector Registry Foundation. Apply after 032. Idempotent.` followed by a paragraph explaining `connector_definitions`/`connections`/`connection_logs` and the seeded Test Connector row (mirrors 031's seeded `plugin_versions` builtin rows via `INSERT ... ON CONFLICT DO NOTHING` with a stable string id).

**`key_id`/`key_version` reservation (Pitfall 8)** — no direct SQL precedent exists (today's `credentials_json`/`api_key_enc` columns store the whole `EncryptedEnvelope` JSON blob, so `key_id`/`key_version` land inside that JSON via the `secretBox.ts` change below, not as separate SQL columns) — confirm this with the planner: adding the fields to `EncryptedEnvelope` requires no new migration columns, only a JSON shape change.

---

### `apps/api/src/core/crypto/secretBox.ts` (utility, encrypt/decrypt — modify in place)

**Current envelope to extend** (full file, 53 lines):
```typescript
export interface EncryptedEnvelope {
  iv: string;         // hex
  tag: string;        // hex — GCM auth tag
  ciphertext: string; // hex
}

function getEncryptionKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new AppError(500, 'ENCRYPTION_KEY env var is missing or invalid (must be 64-char hex)');
  }
  return Buffer.from(hex, 'hex');
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope: EncryptedEnvelope = { iv: iv.toString('hex'), tag: tag.toString('hex'), ciphertext: ciphertext.toString('hex') };
  return JSON.stringify(envelope);
}

export function decryptSecret(envelopeJson: string): string {
  const key = getEncryptionKey();
  const { iv, tag, ciphertext } = JSON.parse(envelopeJson) as EncryptedEnvelope;
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  return decipher.update(Buffer.from(ciphertext, 'hex')) + decipher.final('utf8');
}
```
Per Pitfall 8, add `key_id?: string` and `key_version?: number` to `EncryptedEnvelope`, defaulted (e.g. `'default'`/`1`) when `encryptSecret` is called without them, and passed through untouched by `decryptSecret` (which still only uses `ENCRYPTION_KEY` — actual per-key-id key *selection* logic is explicitly deferred, DEF-06). Every caller of `encryptSecret`/`decryptSecret` (Outlook, `telematics.worker.ts`'s own inline duplicate at lines 32-53, and the new connectors repository) keeps working unchanged since the new fields are optional/additive JSON keys, not a breaking shape change.

**Note:** `telematics.worker.ts` (lines 30-53) has its OWN inline copy of `EncryptedEnvelope`/decrypt logic, NOT importing `secretBox.ts` — this is pre-existing duplication, explicitly out of scope to fix in this phase (Samsara/Geotab stay untouched per D-06/CONTEXT.md's Out of Scope). Do not "helpfully" refactor it while touching `secretBox.ts`.

---

### `apps/api/src/workers/connectorHealthCheck.worker.ts` (worker, event-driven / claim-with-lock)

**Analog 1 — BullMQ repeatable-job scaffold + claim-loop delegation, mirror structurally** (`eventOutbox.worker.ts`, full file, 63 lines):
```typescript
const QUEUE_NAME = 'event-outbox';
const REPEAT_JOB_ID = 'event-outbox-repeatable';

export const startEventOutboxWorker = (): Worker => {
  const workerId = `event-outbox-${process.pid}`;
  const worker = new Worker<EventOutboxDispatchPayload>(
    QUEUE_NAME,
    async (job: Job<EventOutboxDispatchPayload>) => {
      const limit = job.data.limit ?? 25;
      const result = await dispatchDueEvents(workerId, limit);
      if (result.claimed > 0) {
        console.log(`[EventOutbox] Job ${job.id} claimed=${result.claimed} published=${result.published} retry=${result.retryScheduled} failed=${result.failed}`);
      }
    },
    { connection: queueConnection, concurrency: 1 },
  );
  worker.on('completed', (job) => console.log(`[EventOutbox] Job ${job.id} completed`));
  worker.on('failed', (job, err) => console.error(`[EventOutbox] Job ${job?.id ?? 'unknown'} failed: ${err.message}`));
  worker.on('error', (err) => console.error('[EventOutbox] Worker-level error:', err.message));
  return worker;
};

export async function scheduleEventOutboxDispatch(): Promise<void> {
  const queue = getQueue(QUEUE_NAME);
  await queue.add('dispatch', { limit: 25 }, {
    repeat: { every: 30 * 1000 },
    jobId: REPEAT_JOB_ID,
    removeOnComplete: { count: 10 },
    removeOnFail: { count: 10 },
  });
}
```
`connectorHealthCheck.worker.ts` should follow this exact `start*Worker()` + `schedule*()` pair shape, with the job handler calling a new `claimDueConnectionsForHealthCheck(workerId, limit)` + per-connection health-check dispatch (analogous to `dispatchDueEvents`).

**Analog 2 — per-row jittered stagger + graceful per-row failure isolation, mirror for per-connection jitter** (`telematics.worker.ts` lines 180-228, `sweepCompany`):
```typescript
const STAGGER_MS = 500;

async function sweepCompany(integration: ActiveIntegration, index: number): Promise<void> {
  if (index > 0) {
    await new Promise<void>((r) => setTimeout(r, index * STAGGER_MS));
  }
  ...
  try {
    apiKey = decryptApiKey(integration.credentials_json);
  } catch (err) {
    console.warn(`[Telematics] Failed to decrypt key for company ${integration.company_id}:`, (err as Error).message);
    return;
  }
  ...
}
// caller:
await Promise.allSettled(integrations.map((integration, idx) => sweepCompany(integration, idx)));
```
This is the direct precedent for "jittered" health checks — stagger claimed connections by index (or `Math.random()`-derived jitter per Claude's Discretion) and use `Promise.allSettled` so one connection's health-check failure never aborts the sweep. Per-row `try/catch` with `console.warn`/`console.error` and an early `return` (never throw out of the sweep) is the established failure-isolation idiom.

**Worker registration point to modify** (`apps/api/src/server.ts` lines 127-132):
```typescript
startMatchingWorker();
startEmailWorker();
startEventOutboxWorker();
await scheduleEmailSync();
await scheduleEventOutboxDispatch();
```
Add `startConnectorHealthCheckWorker();` and `await scheduleConnectorHealthCheckDispatch();` here. **Caution:** `telematics.worker.ts`'s own `startTelematicsWorker()`/`scheduleTelematicsSync()` are defined but never actually called anywhere in `server.ts` (grepped, zero matches) — this is dead/unwired code today. Do not copy that omission; the new health-check worker must actually be registered in `bootstrap()`.

---

### `apps/workspaces/src/lib/api/connectors.api.ts` (api-client, request-response)

**Analog:** `outlook.api.ts` (full file, 27 lines) — thin `apiFetch` wrapper object, one method per endpoint, typed result.
```typescript
import { apiFetch } from './client';

export interface OutlookStatus { connected: boolean; email: string | null; connected_at: string | null; demo: boolean; }
type ConnectResult = { mode: 'demo'; status: OutlookStatus } | { mode: 'redirect'; authorizeUrl: string };
const BASE = '/api/v1/outlook';

export const outlookApi = {
  status: () => apiFetch<{ status: OutlookStatus }>(`${BASE}/status`).then((r) => r.status),
  connect: () => apiFetch<ConnectResult>(`${BASE}/connect`, 'POST', {}),
  disconnect: () => apiFetch<void>(`${BASE}/disconnect`, 'POST'),
  syncCalendar: () => apiFetch<SyncCalendarResult>(`${BASE}/sync-calendar`, 'POST', {}),
};
```
`connectorsApi` follows the identical `{ methodName: () => apiFetch<T>(...) }` object shape with `BASE = '/api/v1/connectors'`, adding `list()`, `connections()`, `connect(connectorId, creds)`, `disconnect(connectionId)`, `toggle(connectionId, enabled)`, `test(connectionId)`, `logs(connectionId)`.

---

### `apps/workspaces/src/lib/hooks/useConnectors.ts` (hook, request-response)

**Analog:** `useOutlook.ts` (full file, 47 lines) — React Query wrapper, module-level `qk` tuple, `enabled: !!user?.company_id`, `onSuccess: (result) => qc.invalidateQueries(...)`.
```typescript
const qk = ['outlook', 'status'] as const;

export function useOutlookStatus() {
  const { user } = useAuth();
  return useQuery({ queryKey: qk, queryFn: outlookApi.status, enabled: !!user?.company_id, staleTime: 1000 * 30 });
}

export function useConnectOutlook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: outlookApi.connect,
    onSuccess: (result) => {
      if (result.mode === 'redirect') {
        window.location.href = result.authorizeUrl;
      } else {
        qc.invalidateQueries({ queryKey: qk });
      }
    },
  });
}
```
Mirror this per-hook-per-mutation shape; the query key becomes `['connectors', 'connections']` (list) and `['connectors', 'connections', connectionId]` (detail/logs), matching this codebase's `qk` factory convention noted in CLAUDE.md (`Query keys (React Query): object notation with const suffix qk`).

---

### `apps/workspaces/src/components/integrations/ConnectorCard.tsx` (component, request-response)

**Analog:** `OutlookCard.tsx` (full file, 71 lines) — badge + connect/disconnect button-swap + demo flag + loading spinner.
```tsx
export default function OutlookCard() {
  const { data: status, isLoading } = useOutlookStatus();
  const connect = useConnectOutlook();
  const disconnect = useDisconnectOutlook();
  const connected = status?.connected ?? false;

  return (
    <div className="saas-card mb-8">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
            <Mail className="w-6 h-6 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Outlook / Microsoft 365</h3>
              {connected && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
              {status?.demo && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">DEMO</span>
              )}
            </div>
            ...
          </div>
        </div>
        <div className="flex-shrink-0">
          {isLoading ? (
            <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
          ) : connected ? (
            <button onClick={() => disconnect.mutate()} disabled={disconnect.isPending} className="...">
              {disconnect.isPending ? <Loader2 .../> : <Unplug .../>} Disconnect
            </button>
          ) : (
            <button onClick={() => connect.mutate()} disabled={connect.isPending} className="...">
              {connect.isPending ? <Loader2 .../> : <Plug .../>} Connect Outlook
            </button>
          )}
        </div>
      </div>
      {status?.demo && !connected && (
        <p className="mt-4 text-xs text-gray-400 flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" /> Demo mode: ...
        </p>
      )}
    </div>
  );
}
```
`ConnectorCard.tsx` extends this with: (a) a 4th "Needs re-auth" badge state + "Reconnect" button swap (D-10 — no existing badge variant to copy for this exact color/label, follow the same `inline-flex ... rounded-full` badge convention with e.g. amber/red tone), (b) a toggle/switch distinct from Disconnect for enable/disable (D-09 — no existing toggle-switch component was found in `OutlookCard.tsx` or nearby integrations components; check `@vectra/ui` for an existing `Switch`/`Toggle` primitive before hand-rolling one), (c) a "Test connection" button, (d) the inline run-log block below (see next pattern), and (e) accepts a `connectorId`/`connection` prop instead of being a hardcoded singleton like `OutlookCard`.

**Run/attempt log inline block to reuse (D-08)** (`apps/workspaces/src/app/automations/page.tsx` lines 110-128):
```tsx
{latestRun && (
  <div className="mb-6 bg-white dark:bg-dark-card border border-gray-100 dark:border-dark-border shadow-sm p-5">
    <div className="text-sm font-black text-gray-900 dark:text-white mb-3">Latest Manual Run</div>
    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs font-semibold text-gray-600 dark:text-gray-300">
      <span>Status: {latestRun.run.status}</span>
      <span>Attempts: {latestRun.run.attempts}</span>
      <span>Correlation: {latestRun.run.correlation_id}</span>
      <span>Event: {latestRun.run.event_id}</span>
    </div>
    <div className="mt-3 divide-y divide-gray-100 dark:divide-dark-border">
      {latestRun.steps.map((step) => (
        <div key={step.id} className="py-2 text-xs text-gray-600 dark:text-gray-300">
          {step.step_order}. {step.node_kind} - {step.status} - attempts {step.attempts}
          {step.error_text ? ` - ${step.error_text}` : ''}
        </div>
      ))}
    </div>
  </div>
)}
```
Reuse this shape 1:1 inside `ConnectorCard.tsx`, scaled down to fit inside a card (smaller padding), showing only the single latest `connection_logs` row by default plus a "view more" toggle-expander (new UI element — no existing "view more" pattern found in this codebase; a simple local `useState<boolean>` show/hide toggle is consistent with this codebase's "local state for UI state" convention per CLAUDE.md's React/Next.js Patterns section).

---

### `apps/workspaces/src/app/integrations/page.tsx` (modified, component)

**Current mount point for the live-connection card** (line 347, plus imports at line 18):
```tsx
import OutlookCard from '@/components/integrations/OutlookCard';
...
{/* ── Live connections ── */}
<OutlookCard />
```
Add `<ConnectorCard connectorId="test-connector" />` (or similar) alongside/below `<OutlookCard />` in the same "Live connections" section — per D-04/D-05, `TAB_CATEGORIES` (lines 50-172) stays untouched; only the disabled `IntegrationCard`'s "Configure" button (lines 258-297, `disabled` + `Lock` icon) gets a live variant for whichever `TAB_CATEGORIES` entry corresponds to a connector actually present in the new catalog — but since the Test Connector isn't one of the named entries in `TAB_CATEGORIES` (Samsara, Geotab, etc.), simplest-compliant approach is placing it in the same live-connections slot as `OutlookCard`, not touching the tab grid at all this phase.

---

## Shared Patterns

### Async error handling
**Source:** `apps/api/src/core/errors/asyncHandler.ts` (9 lines, full file)
**Apply to:** `connectors.controller.ts` — every exported handler
```typescript
export const asyncHandler =
  (fn: AsyncFn) =>
  (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
```

### AppError + status codes
**Source:** `apps/api/src/domains/outlook/outlook.controller.ts` line 7-11 (`AppError(403, 'No company associated')`), `outlook.service.ts` line 65 (`AppError(503, ...)` for unavailable integration), `actions.service.ts` line 62 (`AppError(403, 'No capability grant...')`)
**Apply to:** `connectors.service.ts`, `connectors.controller.ts` — 400 validation, 403 authorization/no-grant, 404 not-found connection, 502/503 provider-unavailable.

### Claim-with-lock (event/health-check scheduling)
**Source:** `apps/api/src/core/events/outbox.ts` lines 114-141 (`claimDueEvents`) — `FOR UPDATE SKIP LOCKED`, `locked_at`/`locked_by`, stale-lock reclaim via `locked_at < NOW() - INTERVAL '5 minutes'`.
**Apply to:** `connectors.repository.ts` (health-check claim), `connectorHealthCheck.worker.ts`.

### BullMQ repeatable job registration
**Source:** `apps/api/src/workers/eventOutbox.worker.ts` lines 48-63 (`scheduleEventOutboxDispatch`), registered in `apps/api/src/server.ts` lines 127-132.
**Apply to:** `connectorHealthCheck.worker.ts` + `server.ts` bootstrap.

### Secret encryption at rest
**Source:** `apps/api/src/core/crypto/secretBox.ts` — `encryptSecret`/`decryptSecret`, `EncryptedEnvelope`.
**Apply to:** `connectors.repository.ts` (connection credentials storage) — after extending the envelope with `key_id`/`key_version`.

### React Query hook + query-key convention
**Source:** `apps/workspaces/src/lib/hooks/useOutlook.ts` — module-level `const qk = [...] as const`, `useQuery({ queryKey, queryFn, enabled: !!user?.company_id })`, `useMutation({ onSuccess: () => qc.invalidateQueries({ queryKey }) })`.
**Apply to:** `useConnectors.ts`.

### Domain layering + route mount
**Source:** `apps/api/src/domains/actions/` (controller/service/repository/types/routes/dto split) + `apps/api/src/domains/index.ts` (router mount list, lines 25-26, 53).
**Apply to:** entire new `connectors` domain.

## No Analog Found

None — every file in scope has at least one strong existing analog (this phase is explicitly framed in RESEARCH.md/STATE.md as "generalize from a fully-specified reference implementation already in the codebase"). Two items need net-new UI treatment with no direct precedent, flagged inline above rather than left unaddressed:
- The toggle/switch control for D-09 (enable/disable distinct from disconnect) — check `@vectra/ui` for an existing `Switch` component before hand-rolling.
- The "view more" expander for D-08's log history — no existing show/hide expander pattern found; use local `useState` per this codebase's established UI-state convention.

## Metadata

**Analog search scope:** `apps/api/src/domains/{outlook,workflows,actions,plugins,integrations}`, `apps/api/src/core/{crypto,events}`, `apps/api/src/workers`, `apps/api/src/server.ts`, `database/migrations/026-032`, `apps/workspaces/src/{app/integrations,app/automations,components/integrations,lib/api,lib/hooks}`
**Files scanned:** ~24 read in full or targeted excerpt
**Pattern extraction date:** 2026-07-27
