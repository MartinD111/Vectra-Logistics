# Phase 35: Action & Capability Foundation - Pattern Map

**Mapped:** 2026-07-20
**Files analyzed:** 13 (new: 8, modified: 5)
**Analogs found:** 13 / 13

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/api/src/domains/actions/actions.types.ts` | model | CRUD | `apps/api/src/domains/workflows/workflows.types.ts` | exact |
| `apps/api/src/domains/actions/dto/actions.dto.ts` | model (dto) | request-response | `apps/api/src/domains/workflows/dto/workflows.dto.ts` | exact |
| `apps/api/src/domains/actions/actions.repository.ts` | service (repository) | CRUD + transactional | `apps/api/src/domains/workflows/workflows.repository.ts` | exact |
| `apps/api/src/domains/actions/actions.handlers.ts` | service | event-driven (dispatch) | `apps/api/src/domains/workflows/workflows.service.ts` (`manualRun` inline notification block, lines 144-163) | role-match (new file, no direct file analog) |
| `apps/api/src/domains/actions/actions.service.ts` | service | request-response + transactional | `apps/api/src/domains/workflows/workflows.service.ts` (`manualRun`, lines 95-190) | exact |
| `apps/api/src/domains/actions/actions.controller.ts` | controller | request-response | `apps/api/src/domains/workflows/workflows.controller.ts` | exact |
| `apps/api/src/domains/actions/actions.routes.ts` | route | request-response | `apps/api/src/domains/workflows/workflows.routes.ts` + `apps/api/src/domains/folders/folders.routes.ts` (admin-gate idiom) | exact |
| `apps/api/src/domains/actions/actions.service.test.ts` | test | request-response | `apps/api/src/domains/workflows/workflows.service.test.ts` | exact |
| `database/migrations/030_actions.sql` | migration | CRUD (schema) | `database/migrations/027_workflows.sql` | exact |
| `apps/api/src/core/events/outbox.ts` (modify: `publishDurableEvent`) | service (registry refactor) | event-driven | same file, lines 198-206 (current hardcoded `if`) | exact (self-modification) |
| `apps/api/src/core/capabilities/index.ts` (modify: `CapabilityName` union + switch) | middleware/config | request-response | same file, lines 9-19 and 65-78 | exact (self-modification) |
| `apps/api/src/domains/index.ts` (modify: register `actionsRouter`) | route (barrel) | request-response | same file, lines 23-24 + 50 (`workflowsRouter` registration) | exact (self-modification) |
| `apps/api/src/domains/workflows/workflows.service.ts` (modify: `manualRun` calls extracted executor) | service | request-response + transactional | same file, lines 144-163 (block being extracted) | exact (self-modification) |

## Pattern Assignments

### `apps/api/src/domains/actions/actions.types.ts` (model, CRUD)

**Analog:** `apps/api/src/domains/workflows/workflows.types.ts` (88 lines, read in full)

**Status/state union pattern** (lines 1-3):
```typescript
export type WorkflowStatus = 'draft' | 'active' | 'paused';
export type WorkflowRunStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export type WorkflowStepStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';
```
Copy this shape for `ActionInvocationStatus = 'queued' | 'running' | 'succeeded' | 'failed'` and `ActionInvocationStepStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped'`. For the new closed vocabulary itself, add:
```typescript
export type ActionKind =
  | 'action.notification.create'
  | 'action.workflow.run'
  | 'action.record.update'
  | 'action.connector.invoke';
```

**Row interface pattern** (lines 46-64, `WorkflowRunRow`):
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
```
`ActionInvocationRow` mirrors this exactly, swapping `workflow_id`/`workflow_version` for `action_kind`. `WorkflowRunStepRow` (lines 66-83) maps 1:1 to `ActionInvocationStepRow`. `WorkflowRunDetail` (lines 85-88, `{ run, steps }`) maps to `ActionInvocationDetail` (`{ invocation, steps }`).

**Discriminated union pattern for graph nodes** (lines 5-21) is the template for the per-kind Zod-schema-plus-type pairing the new domain needs (input/output per `ActionKind`), even though actions won't reuse the graph/node shape itself — the "discriminated union keyed on a `kind`/literal string field" idiom is what to copy.

---

### `apps/api/src/domains/actions/dto/actions.dto.ts` (model/dto, request-response)

**Analog:** `apps/api/src/domains/workflows/dto/workflows.dto.ts` (36 lines, read in full)

**Zod object + literal discriminant pattern** (lines 9-17):
```typescript
const NotificationActionNodeSchema = z.object({
  id: z.string().min(1),
  kind: z.literal('action.notification.create'),
  config: z.object({
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().max(1000).optional(),
    target: z.literal('self'),
  }),
});
```
Use this exact shape for each `ActionKind`'s input schema (`z.literal(kind)` + `z.object({...})`), then compose an outer envelope schema the way `WorkflowGraphSchema` composes node schemas via `z.union([...])` (lines 19-23) — for actions this becomes a `z.discriminatedUnion('action_kind', [...])` (Zod 4.3.6 supports this) rejecting any `action_kind` outside the fixed union at parse time, satisfying ACT-01.

**Idempotency-key-optional pattern** (lines 30-32, `ManualRunSchema`):
```typescript
export const ManualRunSchema = z.object({
  idempotency_key: z.string().trim().min(1).max(200).optional(),
});
```
Copy directly for the outer `ActionInvokeSchema`'s `idempotency_key` field.

**Type export pattern** (lines 34-35):
```typescript
export type SaveWorkflowDto = z.infer<typeof SaveWorkflowSchema>;
export type ManualRunDto = z.infer<typeof ManualRunSchema>;
```

---

### `apps/api/src/domains/actions/actions.repository.ts` (service/repository, CRUD + transactional)

**Analog:** `apps/api/src/domains/workflows/workflows.repository.ts` (221 lines, read in full)

**Imports pattern** (lines 1-11):
```typescript
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import type {
  WorkflowGraphV1,
  WorkflowRow,
  WorkflowRunDetail,
  WorkflowRunRow,
  WorkflowRunStepRow,
  WorkflowStatus,
  WorkflowStepStatus,
} from './workflows.types';
```

**Idempotent insert-or-find transaction pattern** (lines 91-129) — this is THE pattern for `actions.repository.ts::createOrFindInvocation`:
```typescript
async createOrFindManualRun(client: PoolClient, input: {
  tenantId: string;
  workflowId: string;
  workflowVersion: number;
  idempotencyKey: string;
  correlationId: string;
  eventId: string;
  userId: string | null;
}): Promise<{ run: WorkflowRunRow; created: boolean }> {
  const { rows } = await client.query<WorkflowRunRow>(
    `INSERT INTO workflow_runs
       (tenant_id, workflow_id, workflow_version, trigger_type, status, idempotency_key,
        correlation_id, event_id, created_by)
     VALUES ($1, $2, $3, 'manual', 'queued', $4, $5, $6, $7)
     ON CONFLICT (tenant_id, workflow_id, idempotency_key) DO NOTHING
     RETURNING *`,
    [input.tenantId, input.workflowId, input.workflowVersion, input.idempotencyKey,
     input.correlationId, input.eventId, input.userId],
  );
  if (rows[0]) return { run: rows[0], created: true };

  const existing = await client.query<WorkflowRunRow>(
    `SELECT * FROM workflow_runs
     WHERE tenant_id = $1 AND workflow_id = $2 AND idempotency_key = $3`,
    [input.tenantId, input.workflowId, input.idempotencyKey],
  );
  const run = existing.rows[0];
  if (!run) {
    throw new Error('Manual workflow run idempotency lookup failed');
  }
  return { run, created: false };
}
```
For `action_invocations`, the `UNIQUE` constraint is `(tenant_id, action_kind, idempotency_key)` (per D-06's grant model, invocations are still per-tenant-per-kind) — same INSERT ... ON CONFLICT DO NOTHING → SELECT-on-conflict shape.

**Status transition update pattern** (lines 131-164, `markRunRunning`/`markRunComplete`):
```typescript
async markRunComplete(
  client: PoolClient, runId: string, tenantId: string,
  status: 'succeeded' | 'failed', errorText: string | null,
): Promise<WorkflowRunRow> {
  const { rows } = await client.query<WorkflowRunRow>(
    `UPDATE workflow_runs
     SET status = $3,
         completed_at = CASE WHEN $3 = 'succeeded' THEN NOW() ELSE completed_at END,
         failed_at = CASE WHEN $3 = 'failed' THEN NOW() ELSE failed_at END,
         error_text = $4,
         updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2
     RETURNING *`,
    [runId, tenantId, status, errorText],
  );
  return rows[0];
}
```
Copy directly for `markInvocationComplete`.

**Step-log insert pattern** (lines 166-201, `insertStep`) — copy directly for `insertInvocationStep`, including the `CASE WHEN $7 = 'succeeded' THEN NOW() ELSE NULL END` timestamp-derivation idiom and `JSON.stringify(input.output ?? {})` serialization.

**Detail-read (parent + children) pattern** (lines 203-218, `runDetail`) — copy for `invocationDetail(invocationId, tenantId)`: one query for the parent row, one query for ordered child rows, combine into `{ invocation, steps }`.

**New for this domain (no direct analog in `workflows.repository.ts`):** grant CRUD (`installed_action_grants` create/list/find-by-`(company_id, action_kind)`) — closest pattern to copy is the plain single-table CRUD style used by `folders.repository.ts` or `workflows.repository.ts`'s own `create`/`find` pair (lines 42-55, 34-40):
```typescript
async find(id: string, tenantId: string): Promise<WorkflowRow | null> {
  const { rows } = await db.query<WorkflowRow>(
    `SELECT * FROM workflows WHERE id = $1 AND tenant_id = $2`,
    [id, tenantId],
  );
  return rows[0] ?? null;
}
```

---

### `apps/api/src/domains/actions/actions.handlers.ts` (service, event-driven dispatch) — NEW FILE, no direct analog

**Source to extract from:** `apps/api/src/domains/workflows/workflows.service.ts` lines 144-163 (inside `manualRun`, currently inline):
```typescript
const running = await workflowsRepository.markRunRunning(client, run.id, tenantId);
try {
  const notification = await notificationsService.create({
    userId,
    type: 'workflow',
    title: action.config.title,
    body: action.config.body,
    link: '/automations',
  });
  await workflowsRepository.insertStep(client, {
    tenantId,
    workflowRunId: run.id,
    workflowId: workflow.id,
    nodeId: action.id,
    nodeKind: action.kind,
    stepOrder: 1,
    status: 'succeeded',
    attempts: running.attempts,
    output: { notification_id: notification.id, correlation_id: event.correlationId, event_id: event.eventId },
  });
```
Extract the `notificationsService.create({...})` call (only the notification-creation side effect, not the workflow-specific step-insert bookkeeping) into a standalone function, e.g.:
```typescript
export async function executeNotificationCreateAction(input: {
  userId: string;
  title: string;
  body?: string;
  link: string;
}): Promise<{ notificationId: string }> {
  const notification = await notificationsService.create({
    userId: input.userId,
    type: 'workflow',
    title: input.title,
    body: input.body,
    link: input.link,
  });
  return { notificationId: notification.id };
}
```
`workflows.service.ts::manualRun` then calls this instead of `notificationsService.create` directly (per Pitfall 4 in RESEARCH.md — extract first, keep `workflows.service.test.ts`'s 4 existing tests passing unmodified).

**`action.workflow.run` handler** — no extraction needed, this is new code that calls `workflowsService.manualRun(...)` directly (a one-directional `actions → workflows` import; see RESEARCH.md Pattern 1 / A3 for import-direction rationale). Per Pitfall 5, this MUST genuinely invoke `workflowsService.manualRun`, not just write bookkeeping rows.

**Not-implemented handler pattern** — for `action.record.update` / `action.connector.invoke` (D-02), follow the existing `AppError` throw convention (`apps/api/src/core/errors/AppError.ts`, full file, 7 lines):
```typescript
export class AppError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'AppError';
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
```
Usage: `throw new AppError(501, 'Action kind not yet implemented: action.record.update');` (RESEARCH.md recommends 501; confirm at planning time per Open Question 2).

**Handler registry pattern** — mirrors Pattern 3 (outbox registry, see below), a static `Record<ActionKind, HandlerFn>` map, never dynamic `eval`/`vm` dispatch (RESEARCH.md Anti-Patterns).

---

### `apps/api/src/domains/actions/actions.service.ts` (service, request-response + transactional)

**Analog:** `apps/api/src/domains/workflows/workflows.service.ts` `manualRun` (full method, lines 95-190; 200-line file read in full)

**Imports pattern** (lines 1-10):
```typescript
import { randomUUID } from 'crypto';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { assertCapability } from '../../core/capabilities';
import { RequestContext, requireCompanyId, requireUserId } from '../../core/auth/request-context';
import { createDurableEventEnvelope } from '../../core/events/outbox';
import { notificationsService } from '../notifications/notifications.service';
import { ManualRunSchema, SaveWorkflowSchema } from './dto/workflows.dto';
import { workflowsRepository } from './workflows.repository';
import type { NotificationActionNode, WorkflowGraphV1, WorkflowRunDetail, WorkflowRow } from './workflows.types';
```

**Validation-message extraction helper** (lines 12-18) — copy verbatim, rename:
```typescript
function validationMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues?: Array<{ message: string }> }).issues;
    return issues?.[0]?.message ?? 'Invalid workflow payload';
  }
  return 'Invalid workflow payload';
}
```

**Full transactional invoke pattern to mirror** (lines 95-190, `manualRun`) — this is the load-bearing pattern for `actions.service.ts::invoke`:
```typescript
async manualRun(ctx: RequestContext, id: string, body: unknown): Promise<WorkflowRunDetail> {
  assertCapability(ctx, 'workflow.run');
  const tenantId = requireCompanyId(ctx);
  const userId = requireUserId(ctx);
  const parsed = ManualRunSchema.safeParse(body ?? {});
  if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

  // ... resolve target, validate state ...

  const idempotencyKey = parsed.data.idempotency_key ?? randomUUID();
  const event = createDurableEventEnvelope({
    eventName: 'workflow.manual_triggered',
    tenantId,
    actorId: userId,
    objectType: 'workflow',
    objectId: workflow.id,
    correlationId: ctx.requestId,
    payloadVersion: 1,
    payload: { workflow_id: workflow.id, workflow_version: workflow.version, idempotency_key: idempotencyKey },
  });

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { run, created } = await workflowsRepository.createOrFindManualRun(client, { /* ... */ });

    if (!created) {
      await client.query('COMMIT');
      const detail = await workflowsRepository.runDetail(workflow.id, run.id, tenantId);
      if (!detail) throw new AppError(404, 'Workflow run not found');
      return detail;
    }

    const running = await workflowsRepository.markRunRunning(client, run.id, tenantId);
    try {
      // ... execute handler, insertStep(status: 'succeeded') ...
      const completed = await workflowsRepository.markRunComplete(client, run.id, tenantId, 'succeeded', null);
      await client.query('COMMIT');
      return { run: completed, steps: /* ... */ };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // ... insertStep(status: 'failed', errorText: message) ...
      const failed = await workflowsRepository.markRunComplete(client, run.id, tenantId, 'failed', message.slice(0, 2000));
      await client.query('COMMIT');
      return { run: failed, steps: /* ... */ };
    }
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
```
Key deltas for `actions.service.ts::invoke`:
1. `assertCapability(ctx, 'action.invoke')` (coarse gate) — then a NEW second gate: `actionsRepository.findGrant(tenantId, actionKind)` → `throw new AppError(403, ...)` if missing (ACT-02, Pitfall 2 — this second check has no analog in `manualRun` and must not be skipped).
2. Envelope's `eventName` becomes something like `'action.invoked'`; per RESEARCH.md's Pitfall 3 finding, the envelope is used for ID/correlation generation only — no `insertDurableEvent()` call, matching `manualRun`'s exact (non-)use of the outbox.
3. After `COMMIT`, add a `recordEvent()` call for D-03 (see Shared Patterns below) — `manualRun` does not currently do this; it's new for `actions`.
4. Handler dispatch is a registry lookup (`actions.handlers.ts`) keyed on `action_kind`, not a single hardcoded node-graph traversal.

---

### `apps/api/src/domains/actions/actions.controller.ts` (controller, request-response)

**Analog:** `apps/api/src/domains/workflows/workflows.controller.ts` (39 lines, read in full)

**Full thin-delegate pattern** (lines 1-9, 31-39):
```typescript
import { Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext, RequestWithContext } from '../../core/auth/request-context';
import { workflowsService } from './workflows.service';

export const listWorkflows = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const workflows = await workflowsService.list(requireRequestContext(req));
  res.json({ workflows });
});
```
```typescript
export const runWorkflowManually = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const detail = await workflowsService.manualRun(requireRequestContext(req), req.params.id, req.body);
  res.status(201).json(detail);
});

export const getWorkflowRun = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const detail = await workflowsService.runDetail(requireRequestContext(req), req.params.id, req.params.runId);
  res.json(detail);
});
```
Copy this exact 1-3-line delegate shape for `invokeAction` (→ `actionsService.invoke`, `res.status(201).json(detail)`), `getInvocationDetail`, `createGrant`, `listGrants`.

---

### `apps/api/src/domains/actions/actions.routes.ts` (route, request-response)

**Analog 1 (route file structure):** `apps/api/src/domains/workflows/workflows.routes.ts` (full file, 25 lines):
```typescript
import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  createWorkflow, getWorkflow, getWorkflowRun, listWorkflows, publishWorkflow,
  runWorkflowManually, updateWorkflow,
} from './workflows.controller';

const router = Router();
router.use(authenticateToken);

router.get('/', listWorkflows);
router.post('/', requireCapability('workflow.build'), createWorkflow);
router.get('/:id', getWorkflow);
router.post('/:id/manual-runs', requireCapability('workflow.run'), runWorkflowManually);
router.get('/:id/runs/:runId', getWorkflowRun);

export default router;
```

**Analog 2 (admin-gate idiom for grant endpoints):** `apps/api/src/domains/folders/folders.routes.ts` line 13 — `requireCapability('workspace.admin')` is the established idiom for admin-only mutation routes:
```typescript
router.post('/', requireCapability('workspace.admin'), createFolder);
```

**Recommended composition for `actions.routes.ts`** (per RESEARCH.md's Code Examples section, already drafted):
```typescript
router.post('/invoke', requireCapability('action.invoke'), invokeAction);
router.get('/invocations/:id', getInvocationDetail);
router.post('/grants', requireCapability('workspace.admin'), createGrant);
router.get('/grants', requireCapability('workspace.admin'), listGrants);
```

---

### `apps/api/src/domains/actions/actions.service.test.ts` (test, request-response)

**Analog:** `apps/api/src/domains/workflows/workflows.service.test.ts` (lines 1-70 read; file continues beyond)

**Test framework + mock-restore pattern** (lines 1-13):
```typescript
import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { RequestContext } from '../../core/auth/request-context';
import { notificationsService } from '../notifications/notifications.service';
import { workflowsRepository } from './workflows.repository';
import { workflowsService } from './workflows.service';
import type { WorkflowGraphV1, WorkflowRow, WorkflowRunRow, WorkflowRunStepRow } from './workflows.types';

afterEach(() => {
  mock.restoreAll();
});
```

**`ctx()` builder to copy verbatim** (lines 28-50):
```typescript
function ctx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    user: { id: 'user-1', role: 'member', company_id: 'tenant-1', is_verified: true },
    companyId: 'tenant-1',
    roles: ['member'],
    workspaceId: 'tenant-1',
    requestId: 'request-1',
    deploymentMode: 'cloud',
    deploymentCapabilities: {
      mode: 'cloud', allowsLocalAiProxy: false, allowsSelfSignup: true,
      allowsExplicitFallbacks: true, requiresTrustedPublicEdges: true,
    },
    ...overrides,
  };
}
```

**Row-fixture builder pattern** (lines 52-68, `workflow()`) — copy this shape for `invocation()`/`step()` fixture builders (spread-overridable object factory with sensible defaults).

`mock.method(db, 'connect', ...)` and `mock.method(workflowsRepository, '<method>', ...)` (referenced in RESEARCH.md's Validation Architecture section) are the isolation mechanism used further down this same file — the new `actions.service.test.ts` mocks `actionsRepository` methods the same way.

---

### `database/migrations/030_actions.sql` (migration, CRUD schema)

**Analog:** `database/migrations/027_workflows.sql` (77 lines, read in full)

**Header comment convention** (lines 1-5):
```sql
-- Migration: Workflow MVP persistence. Apply after 026. Idempotent.
--
-- Persists tenant-scoped workflow drafts, manual runs, and step logs for the
-- Phase 30 workflow MVP. Execution remains narrow: manual trigger plus one
-- notification action, with durable run correlation/idempotency metadata.
```
For 030: `-- Migration: Action & Capability Foundation persistence. Apply after 029. Idempotent.`

**Parent table with status CHECK pattern** (lines 23-44, `workflow_runs`) — direct template for `action_invocations`:
```sql
CREATE TABLE IF NOT EXISTS workflow_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  workflow_version INTEGER NOT NULL CHECK (workflow_version >= 1),
  trigger_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  idempotency_key TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  event_id UUID NOT NULL DEFAULT gen_random_uuid(),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  error_text TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT workflow_runs_tenant_workflow_idempotency_uniq
    UNIQUE (tenant_id, workflow_id, idempotency_key)
);
```
For `action_invocations`: swap `workflow_id`/`workflow_version` for `action_kind TEXT NOT NULL CHECK (action_kind IN ('action.notification.create','action.workflow.run','action.record.update','action.connector.invoke'))`, and the unique constraint becomes `UNIQUE (tenant_id, action_kind, idempotency_key)`.

**Child step-log table pattern** (lines 46-64, `workflow_run_steps`) — direct template for `action_invocation_steps`:
```sql
CREATE TABLE IF NOT EXISTS workflow_run_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  workflow_run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL,
  node_kind TEXT NOT NULL,
  step_order INTEGER NOT NULL CHECK (step_order >= 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  error_text TEXT,
  output JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**Index conventions** (lines 66-76):
```sql
CREATE INDEX IF NOT EXISTS workflows_tenant_status_idx
  ON workflows (tenant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS workflow_runs_tenant_recent_idx
  ON workflow_runs (tenant_id, workflow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workflow_runs_tenant_event_idx
  ON workflow_runs (tenant_id, event_id);
CREATE INDEX IF NOT EXISTS workflow_run_steps_detail_idx
  ON workflow_run_steps (tenant_id, workflow_run_id, step_order ASC);
```
Apply equivalent indexes on `action_invocations (tenant_id, action_kind, created_at DESC)`, `action_invocation_steps (tenant_id, action_invocation_id, step_order ASC)`.

**New table with no direct analog:** `installed_action_grants` (D-05/D-06) — simplest existing precedent to copy structurally is a small lookup/junction table; no single migration in this codebase has an exact `(company_id, action_kind)` grant shape, but the column conventions (snake_case, `TIMESTAMPTZ DEFAULT NOW()`, `REFERENCES companies(id) ON DELETE CASCADE`) carry over directly from every table in `027_workflows.sql`. Suggested shape:
```sql
CREATE TABLE IF NOT EXISTS installed_action_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  action_kind TEXT NOT NULL,
  granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT installed_action_grants_tenant_kind_uniq UNIQUE (tenant_id, action_kind)
);
```

---

### `apps/api/src/core/events/outbox.ts` (modify `publishDurableEvent`, service/event-driven)

**Current hardcoded branch** (lines 198-206, full function context read):
```typescript
export async function publishDurableEvent(event: EventOutboxRow): Promise<void> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    if (event.event_name === 'records.collection.created') {
      await projectActivityEvent(client, event);
    }

    await client.query(
      `UPDATE event_outbox SET status = 'published', ... WHERE id = $1 AND status = 'publishing'`,
      [event.id],
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
```
**Refactor to registry** (RESEARCH.md Pattern 3, exact shape to implement):
```typescript
const EVENT_PROJECTORS: Record<string, (client: PoolClient, event: EventOutboxRow) => Promise<void>> = {
  'records.collection.created': projectActivityEvent,
  // future action-related event names register here
};

// inside publishDurableEvent, replace the `if` block with:
const projector = EVENT_PROJECTORS[event.event_name];
if (projector) {
  await projector(client, event);
}
```
`projectActivityEvent` itself (lines 176-196) is untouched — only the dispatch site changes. Per RESEARCH.md's Pitfall 3 / Pattern 3 caveat: this registry refactor is REQUIRED by CONTEXT.md regardless of whether `action_invocations` ends up inserting a literal `event_outbox` row this phase (the recommended default is that it does not — see Shared Patterns below).

---

### `apps/api/src/core/capabilities/index.ts` (modify `CapabilityName` union + switch, middleware/config)

**Current union** (lines 9-19, full file read):
```typescript
export type CapabilityName =
  | 'workspace.admin'
  | 'page.edit'
  | 'record.read'
  | 'record.write'
  | 'program.build'
  | 'program.run'
  | 'workflow.build'
  | 'workflow.run'
  | 'integration.admin'
  | 'module.access';
```
Add `| 'action.invoke'` as a new member.

**Current switch case block to extend** (lines 65-78):
```typescript
case 'page.edit':
case 'record.read':
case 'record.write':
case 'program.build':
case 'program.run':
case 'workflow.build':
case 'workflow.run':
case 'module.access':
  return {
    allowed: hasAuthenticatedCompany(ctx),
    reason: 'authenticated',
    capability,
    metadata,
  };
```
Add `case 'action.invoke':` to this same case group (falls through to `hasAuthenticatedCompany(ctx)` — the coarse gate per Pitfall 2, NOT a per-action-kind check).

**`assertCapability`/`requireCapability` (lines 148-172)** are unchanged — reused as-is by `actions.service.ts` and `actions.routes.ts`.

---

### `apps/api/src/domains/index.ts` (modify: register `actionsRouter`)

**Import + mount pattern** (lines 23-24 import, line 50 mount):
```typescript
import recordsRouter from './records/records.routes';
import workflowsRouter from './workflows/workflows.routes';
// ...
router.use('/workflows', workflowsRouter);
```
Add:
```typescript
import actionsRouter from './actions/actions.routes';
// ...
router.use('/actions', actionsRouter);
```

---

### `apps/api/src/domains/workflows/workflows.service.ts` (modify: `manualRun` calls extracted executor)

Once `executeNotificationCreateAction` is extracted into `actions.handlers.ts` (see above), lines 146-152 of `manualRun` change from:
```typescript
const notification = await notificationsService.create({
  userId,
  type: 'workflow',
  title: action.config.title,
  body: action.config.body,
  link: '/automations',
});
```
to:
```typescript
const { notificationId } = await executeNotificationCreateAction({
  userId,
  title: action.config.title,
  body: action.config.body,
  link: '/automations',
});
```
with `notification.id` references further down (line 162, `output: { notification_id: notification.id, ... }`) updated to `notification_id: notificationId`. Per Pitfall 4, `workflows.service.test.ts`'s existing 4 tests must keep passing with at most mechanical import changes (mocking `executeNotificationCreateAction` instead of `notificationsService.create` directly, if the mock target moves).

## Shared Patterns

### Two-layer authorization (capability + grant)
**Source:** `apps/api/src/core/capabilities/index.ts` lines 148-157 (`assertCapability`) + NEW `actionsRepository.findGrant()`
**Apply to:** `actions.service.ts::invoke` only (the one place both layers combine)
```typescript
export function assertCapability(
  ctx: RequestContext,
  capability: CapabilityName,
  metadata: Record<string, unknown> = {},
): void {
  const result = capabilityService.can(ctx, capability, metadata);
  if (!result.allowed) {
    throw new AppError(403, `Forbidden: missing capability ${capability}`);
  }
}
```
Call `assertCapability(ctx, 'action.invoke')` first (coarse), then immediately query `actionsRepository.findGrant(tenantId, actionKind)` and `throw new AppError(403, 'No grant for action kind: ' + actionKind)` if null — this second check is NEW, has no existing analog, and per Pitfall 2 must never be cached or skipped.

### Idempotent transactional execution
**Source:** `apps/api/src/domains/workflows/workflows.service.ts` lines 124-189 (`manualRun`'s `db.connect()` → `BEGIN` → insert-or-find → dispatch → step-log → `COMMIT`/`ROLLBACK` shape)
**Apply to:** `actions.service.ts::invoke` (the entire method body)
See full excerpt under "Core transactional invoke pattern" above.

### Audit logging (dual-write per D-03)
**Source:** `apps/api/src/core/events/activityLog.ts` (full file, 42 lines)
**Apply to:** `actions.service.ts::invoke`, called once after `COMMIT` (success or failure path)
```typescript
export async function recordEvent(e: ActivityEventInput): Promise<void> {
  try {
    await db.query(
      `INSERT INTO activity_events
         (tenant_id, actor_id, verb, object_type, object_id, project_id, payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [e.tenantId, e.actorId ?? null, e.verb, e.objectType, e.objectId ?? null, e.projectId ?? null,
       JSON.stringify(e.payload ?? {})],
    );
  } catch (err) {
    console.error('[activityLog] failed to record event', e.verb, (err as Error).message);
  }
}
```
This is best-effort/never-throws by design — call it as `recordEvent({ tenantId, actorId: userId, verb: 'action.invoked', objectType: 'action_invocation', objectId: invocation.id, payload: { action_kind, status, redacted input/output } })` outside the DB transaction, after `COMMIT`, so an audit-log failure can never roll back a successful invocation. **New redaction requirement (no existing precedent):** ACT-04 requires redacted inputs/outputs in the payload; RESEARCH.md confirms no redaction helper exists anywhere in `activityLog.ts`, `outbox.ts`, or `workflows.repository.ts::insertStep` — a small denylist/allowlist redaction function must be written fresh for `action_invocation_steps.output` and this `recordEvent()` payload.

### Request-context helpers (unchanged, reused as-is)
**Source:** `apps/api/src/core/auth/request-context.ts` (full file, 106 lines)
**Apply to:** every method in `actions.service.ts` and every handler in `actions.controller.ts`
```typescript
export function requireCompanyId(source: RequestWithContext | RequestContext): string {
  const companyId = 'headers' in source ? requireRequestContext(source).companyId : source.companyId;
  if (!companyId) { throw new AppError(403, 'No company associated'); }
  return companyId;
}

export function requireUserId(source: RequestWithContext | RequestContext): string {
  const userId = 'headers' in source ? requireRequestContext(source).user?.id ?? null : source.user?.id ?? null;
  if (!userId) { throw new AppError(401, 'Unauthorized'); }
  return userId;
}
```

### Error handling (AppError + asyncHandler)
**Source:** `apps/api/src/core/errors/AppError.ts` (full file, 7 lines) — `apps/api/src/core/errors/asyncHandler.ts` (imported, not re-read; identical usage confirmed in `workflows.controller.ts` line 2 and `folders.controller.ts` line 2)
**Apply to:** every controller handler (wrap with `asyncHandler`) and every service-layer validation/authorization failure (`throw new AppError(status, message)`)

### Admin-gated route idiom
**Source:** `apps/api/src/domains/folders/folders.routes.ts` line 13
**Apply to:** `actions.routes.ts`'s `/grants` POST and GET routes
```typescript
router.post('/', requireCapability('workspace.admin'), createFolder);
```

## No Analog Found

None — every file in this phase has a strong existing analog (`workflows/` domain for the bulk of the new domain, `027_workflows.sql` for the migration, `folders.routes.ts` for the admin-gate idiom, and self-modification of `outbox.ts`/`capabilities/index.ts`/`domains/index.ts` for the three targeted refactors). The one piece of genuinely new logic with zero precedent to copy is the input/output redaction function required by ACT-04 (see Shared Patterns > Audit logging) — flagged explicitly rather than paired with a false analog.

## Metadata

**Analog search scope:** `apps/api/src/domains/workflows/`, `apps/api/src/domains/folders/`, `apps/api/src/core/events/`, `apps/api/src/core/capabilities/`, `apps/api/src/core/auth/`, `apps/api/src/core/errors/`, `apps/api/src/domains/index.ts`, `database/migrations/`
**Files scanned:** 11 read in full (workflows domain x6 including test file, outbox.ts, capabilities/index.ts, activityLog.ts, request-context.ts, AppError.ts) + 2 targeted (folders.routes.ts, folders.controller.ts) + 1 migration (027_workflows.sql) + 1 directory listing (database/migrations)
**Pattern extraction date:** 2026-07-20
