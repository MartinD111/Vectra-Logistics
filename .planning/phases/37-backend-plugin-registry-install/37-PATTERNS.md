# Phase 37: Backend Plugin Registry & Install - Pattern Map

**Mapped:** 2026-07-22
**Files analyzed:** 15
**Analogs found:** 15 / 15

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `database/migrations/031_plugins.sql` | migration | CRUD (schema) | `database/migrations/030_actions.sql` (+ `027_workflows.sql` for immutable-row shape) | exact |
| `apps/api/src/domains/plugins/plugins.types.ts` | model/types | CRUD | `apps/api/src/domains/actions/actions.types.ts` | exact |
| `apps/api/src/domains/plugins/dto/plugins.dto.ts` | validation | request-response | `apps/api/src/domains/actions/dto/actions.dto.ts` | exact |
| `apps/api/src/domains/plugins/plugins.repository.ts` | model/repository | CRUD | `apps/api/src/domains/actions/actions.repository.ts` | exact |
| `apps/api/src/domains/plugins/plugins.service.ts` | service | request-response + transactional CRUD | `apps/api/src/domains/actions/actions.service.ts` | exact |
| `apps/api/src/domains/plugins/plugins.controller.ts` | controller | request-response | `apps/api/src/domains/actions/actions.controller.ts` | exact |
| `apps/api/src/domains/plugins/plugins.routes.ts` | route | request-response | `apps/api/src/domains/actions/actions.routes.ts` | exact |
| `apps/api/src/domains/index.ts` (modify) | route (barrel) | request-response | same file, existing `actionsRouter` mount (lines 25, 52) | exact |
| `apps/api/src/domains/plugins/plugins.repository.test.ts` | test | CRUD | `apps/api/src/domains/actions/actions.repository.test.ts` | exact |
| `apps/api/src/domains/plugins/plugins.service.test.ts` | test | request-response | `apps/api/src/domains/actions/actions.service.test.ts` | exact |
| `apps/api/src/domains/actions/dto/actions.dto.ts` (modify — add `plugin_id`) | validation | request-response | same file, `ActionInvokeEnvelopeSchema` (lines 72-76) | exact (self) |
| `apps/api/src/domains/actions/actions.repository.ts` (modify — install-scoped grant lookup) | model/repository | CRUD | same file, `findGrant`/`createGrant` (lines 142-163) | exact (self) |
| `apps/api/src/domains/actions/actions.service.ts` (modify — invoke() grant check) | service | request-response | same file, `invoke()` grant check block (lines 40-47) | exact (self) |
| `apps/workspaces/src/lib/api/plugins.api.ts` | utility (API client) | request-response | `apps/workspaces/src/lib/api/actions.api.ts` | exact |
| `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` (modify — hydrate()) | store/provider | event-driven (external store) | same file, `PluginRegistry` class | exact (self) |
| `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.ts` (renamed from `examples.ts`) | config/data | CRUD (static seed) | `apps/workspaces/src/lib/miniProgram/plugins/examples.ts` | exact |
| `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.drift.test.ts` | test | batch (build/CI) | `apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts` | exact |
| `apps/workspaces/src/lib/miniProgram/plugins/originLabel.test.ts` | test | transform | `apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` (structural-check style) | role-match |
| `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx` (modify — `runAction()` invoke call) | component | event-driven | same file, `runAction()` (lines 66-95) | exact (self) |
| `apps/workspaces/src/lib/miniProgram/plugins/durableAction.ts` (modify — helper for plugin_id, if needed) | utility | transform | same file | exact (self) |

## Pattern Assignments

### `database/migrations/031_plugins.sql` (migration, CRUD schema)

**Analog:** `database/migrations/030_actions.sql` (grant table shape) + `database/migrations/027_workflows.sql` (immutable-versioned-row shape)

**Header/idempotency convention** (030_actions.sql lines 1-9):
```sql
-- Migration: Action & Capability Foundation persistence. Apply after 029. Idempotent.
--
-- Fills the previously-empty `actions` domain with a closed action-kind
-- vocabulary, idempotent invocation + step-log tables, and a per-tenant
-- capability grant table.
```
Copy this shape exactly: `-- Migration: <name>. Apply after 030. Idempotent.` followed by a purpose comment. Every `CREATE TABLE` uses `IF NOT EXISTS`; every `CREATE INDEX` uses `IF NOT EXISTS`.

**Immutable versioned-row precedent** (027_workflows.sql lines 7-21, `workflows` table — closest existing "versioned entity" shape, though it mutates status in place; `plugin_versions` must go further and never UPDATE any column after insert):
```sql
CREATE TABLE IF NOT EXISTS workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'paused')),
  graph JSONB NOT NULL,
  ...
);
```

**Grant table + uniqueness precedent — the exact table Phase 37 extends** (030_actions.sql lines 55-67):
```sql
CREATE TABLE IF NOT EXISTS installed_action_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  action_kind TEXT NOT NULL
    CHECK (action_kind IN ('action.notification.create','action.workflow.run','action.record.update','action.connector.invoke')),
  granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT installed_action_grants_tenant_kind_uniq
    UNIQUE (tenant_id, action_kind)
);
```
The `031_*.sql` migration's `ALTER TABLE installed_action_grants ADD COLUMN plugin_install_id ...` + constraint swap (already drafted in RESEARCH.md "Pattern 2") extends this table in place — do not fork a parallel grant table.

**Column naming convention to follow:** snake_case, `tenant_id` (not `company_id`) for the FK-to-companies column name in this domain family (both `030_actions.sql` and `027_workflows.sql` use `tenant_id`, not `company_id`, unlike some older domains) — match `tenant_id` for `plugin_installs` too, for consistency with the actions/workflows sibling tables it joins against.

**Index convention** (030_actions.sql lines 69-76):
```sql
CREATE INDEX IF NOT EXISTS action_invocations_tenant_recent_idx
  ON action_invocations (tenant_id, action_kind, created_at DESC);
CREATE INDEX IF NOT EXISTS installed_action_grants_tenant_idx
  ON installed_action_grants (tenant_id);
```

---

### `apps/api/src/domains/plugins/plugins.types.ts` (model, CRUD)

**Analog:** `apps/api/src/domains/actions/actions.types.ts`

**Full file is the template shape** (lines 1-73): union-type constant + derived type, `*Row` interfaces mirroring DB columns 1:1 (snake_case fields, `Date` for timestamptz, `| null` for nullable columns), a composite `*Detail` interface for join-shaped service returns, and a closing comment documenting a hard architectural rule:
```typescript
export const ACTION_KINDS = [
  'action.notification.create',
  'action.workflow.run',
  'action.record.update',
  'action.connector.invoke',
] as const;

export type ActionKind = typeof ACTION_KINDS[number];

export interface InstalledActionGrantRow {
  id: string;
  tenant_id: string;
  action_kind: ActionKind;
  granted_by: string | null;
  created_at: Date;
}
```
For `plugins.types.ts`: define `PluginOrigin = 'builtin' | 'company' | 'ai' | 'marketplace'`, `PluginVersionRow`, `PluginInstallRow` (with `pinned_version`, `origin_at_install`, `granted_action_kinds`/join to grant rows), following this exact Row-interface convention.

---

### `apps/api/src/domains/plugins/dto/plugins.dto.ts` (validation, request-response)

**Analog:** `apps/api/src/domains/actions/dto/actions.dto.ts`

**Zod schema + inferred-type convention** (lines 1-2, 82-87):
```typescript
import { z } from 'zod';
import { ACTION_KINDS, type ActionKind } from '../actions.types';
...
export const CreateGrantSchema = z.object({
  action_kind: z.enum(ACTION_KINDS),
});

export type ActionInvokeDto = z.infer<typeof ActionInvokeEnvelopeSchema>;
export type CreateGrantDto = z.infer<typeof CreateGrantSchema>;
```

**Critical convention — never accept tenant/company id from the body** (comment at lines 78-81):
```typescript
// Deliberately does NOT include a company_id field; the grant's tenant scope
// is always derived server-side from the caller's own RequestContext in
// actions.service.ts, never accepted from the request body
```
Apply identically to `InstallPluginSchema`/`UpgradePluginInstallSchema` — no `tenant_id`/`company_id` field, ever.

**RESEARCH.md already drafted the concrete schemas** (Code Examples section) — use verbatim as starting point:
```typescript
export const InstallPluginSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).min(0),
});

export const UpgradePluginInstallSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).optional(),
});
```

---

### `apps/api/src/domains/plugins/plugins.repository.ts` (model, CRUD)

**Analog:** `apps/api/src/domains/actions/actions.repository.ts`

**Class + singleton export convention** (lines 12, 174):
```typescript
class ActionsRepository {
  ...
}
export const actionsRepository = new ActionsRepository();
```

**Idempotent INSERT with ON CONFLICT DO NOTHING + fallback SELECT** (lines 13-53) — the exact shape for `plugin_versions` immutable inserts:
```typescript
async createOrFindInvocation(client: PoolClient, input: {...}): Promise<{ invocation: ActionInvocationRow; created: boolean }> {
  const { rows } = await client.query<ActionInvocationRow>(
    `INSERT INTO action_invocations (...)
     VALUES ($1, $2, $3, 'queued', $4, $5, $6, $7, $8)
     ON CONFLICT (tenant_id, action_kind, idempotency_key) DO NOTHING
     RETURNING *`,
    [...],
  );
  if (rows[0]) return { invocation: rows[0], created: true };
  const existing = await client.query<ActionInvocationRow>(`SELECT * FROM action_invocations WHERE ...`, [...]);
  ...
}
```

**Upsert-on-conflict-DO-UPDATE convention** for grants (lines 150-163) — reuse this exact idiom for `plugin_installs` upgrade (re-pin version):
```typescript
async createGrant(input: {...}): Promise<InstalledActionGrantRow> {
  const { rows } = await db.query<InstalledActionGrantRow>(
    `INSERT INTO installed_action_grants (tenant_id, action_kind, granted_by)
     VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, action_kind) DO UPDATE SET granted_by = EXCLUDED.granted_by
     RETURNING *`,
    [input.tenantId, input.actionKind, input.grantedBy],
  );
  return rows[0];
}
```

**Simple tenant-scoped list/find convention** (lines 142-148, 165-171): always `WHERE tenant_id = $1`, never a bare cross-tenant `SELECT *` — matches RESEARCH.md's ASVS V4 note.

**Extend, don't fork, for the install-scoped grant lookup** — add to `actionsRepository` (this same file, not a new one) per RESEARCH.md Pattern 2:
```typescript
async findGrantForInvocation(tenantId: string, actionKind: ActionKind, pluginInstallId: string | null) {
  const { rows } = await db.query(
    `SELECT * FROM installed_action_grants
     WHERE tenant_id = $1 AND action_kind = $2
       AND plugin_install_id IS NOT DISTINCT FROM $3`,
    [tenantId, actionKind, pluginInstallId],
  );
  return rows[0] ?? null;
}
```

---

### `apps/api/src/domains/plugins/plugins.service.ts` (service, transactional CRUD)

**Analog:** `apps/api/src/domains/actions/actions.service.ts`

**Imports/singleton convention** (lines 1-17, 206):
```typescript
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { assertCapability } from '../../core/capabilities';
import { RequestContext, requireCompanyId, requireUserId } from '../../core/auth/request-context';
...
class ActionsService { ... }
export const actionsService = new ActionsService();
```

**Capability check → tenant/user extraction → Zod parse → validationMessage() pattern** (lines 19-38):
```typescript
function validationMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues?: Array<{ message: string }> }).issues;
    return issues?.[0]?.message ?? 'Invalid action payload';
  }
  return 'Invalid action payload';
}

async invoke(ctx: RequestContext, body: unknown): Promise<ActionInvocationDetail> {
  assertCapability(ctx, 'action.invoke');
  const tenantId = requireCompanyId(ctx);
  const userId = requireUserId(ctx);

  const parsedEnvelope = ActionInvokeEnvelopeSchema.safeParse(body);
  if (!parsedEnvelope.success) throw new AppError(400, validationMessage(parsedEnvelope.error));
  ...
}
```
Reuse `validationMessage()` verbatim (or import it) in `plugins.service.ts`.

**Transactional multi-step write pattern (BEGIN/COMMIT/ROLLBACK around repository calls)** (lines 75-146) — the shape for `install()` (write `plugin_installs` row + grant rows atomically) and for uninstall's in-use check + delete (per RESEARCH.md's transactional threat mitigation):
```typescript
const client = await db.connect();
try {
  await client.query('BEGIN');
  ... // repository calls using `client`
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```

**Capability-gated admin mutation convention** (lines 183-197) — mirror for `install`/`uninstall`/`upgrade`:
```typescript
async createGrant(ctx: RequestContext, body: unknown): Promise<InstalledActionGrantRow> {
  assertCapability(ctx, 'workspace.admin');
  const tenantId = requireCompanyId(ctx);
  const userId = requireUserId(ctx);
  const parsed = CreateGrantSchema.safeParse(body);
  if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));
  return actionsRepository.createGrant({ tenantId, actionKind: parsed.data.action_kind, grantedBy: userId });
}
```

**Server-side re-derivation of the grant, never trust client-declared confirmation** — apply the same defensive pattern already present at lines 40-47 to `install()`'s grant-confirmation check: independently recompute the manifest's declared action-kind set and compare against `confirmed_action_kinds`, never accept the client list as authoritative (RESEARCH.md Security Domain, Pitfall 4).

---

### `apps/api/src/domains/plugins/plugins.controller.ts` (controller, request-response)

**Analog:** `apps/api/src/domains/actions/actions.controller.ts` (full file, 25 lines — copy shape exactly)

```typescript
import { Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext, RequestWithContext } from '../../core/auth/request-context';
import { actionsService } from './actions.service';

export const invokeAction = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const detail = await actionsService.invoke(requireRequestContext(req), req.body);
  res.status(201).json(detail);
});

export const listGrants = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const grants = await actionsService.listGrants(requireRequestContext(req));
  res.json({ grants });
});
```
Every handler: 1-3 lines, `asyncHandler` wrapper, `requireRequestContext(req)`, delegate immediately to service, explicit status code on mutation (`201` for create, default `200` for read/list).

---

### `apps/api/src/domains/plugins/plugins.routes.ts` (route, request-response)

**Analog:** `apps/api/src/domains/actions/actions.routes.ts` (full file, 20 lines)

```typescript
import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import { createGrant, getInvocationDetail, invokeAction, listGrants } from './actions.controller';

const router = Router();
router.use(authenticateToken);

router.post('/invoke', requireCapability('action.invoke'), invokeAction);
router.get('/invocations/:id', getInvocationDetail);
router.post('/grants', requireCapability('workspace.admin'), createGrant);
router.get('/grants', requireCapability('workspace.admin'), listGrants);

export default router;
```
Per RESEARCH.md's Security Domain (V4 Access Control): gate install/uninstall/upgrade behind `requireCapability('workspace.admin')` (mutating, grant-creating — matches `createGrant`/`listGrants` precedent); read-only list/palette-hydration endpoints can use a lighter capability (mirrors `module.access`/`program.build` shape — see `apps/api/src/core/capabilities/index.ts` lines 9-20 for the full `CapabilityName` union to extend if a new capability is needed, though RESEARCH.md's endpoint list suggests reusing `workspace.admin` + authenticated-only is sufficient without adding a new capability name).

**Barrel registration** (`apps/api/src/domains/index.ts` lines 25, 52):
```typescript
import actionsRouter from './actions/actions.routes';
...
router.use('/actions', actionsRouter);
```
Add `import pluginsRouter from './plugins/plugins.routes';` and `router.use('/plugins', pluginsRouter);` in the same file, same style.

---

### `apps/api/src/domains/actions/dto/actions.dto.ts` (MODIFY — add `plugin_id` to invoke envelope)

**Analog:** self — extend the existing schema in place (lines 72-76):
```typescript
export const ActionInvokeEnvelopeSchema = z.object({
  action_kind: z.enum(ACTION_KINDS),
  input: z.record(z.string(), z.unknown()).default({}),
  idempotency_key: z.string().trim().min(1).max(200).optional(),
});
```
RESEARCH.md's Code Examples section has the exact diff to apply — add `plugin_id: z.string().trim().min(1).max(200).optional()` with the comment explaining backward compatibility for non-plugin/system callers.

---

### `apps/api/src/domains/actions/actions.service.ts` (MODIFY — per-install grant check in `invoke()`)

**Analog:** self — the existing grant check block (lines 40-47):
```typescript
const grant = await actionsRepository.findGrant(tenantId, actionKind);
if (!grant) {
  throw new AppError(403, `No capability grant for action kind: ${actionKind}`);
}
```
Replace with a call to the new `findGrantForInvocation(tenantId, actionKind, pluginInstallId)` (resolves `plugin_id` → tenant's `plugin_installs` row first if `plugin_id` present in the parsed envelope, else `pluginInstallId = null` for the legacy/system-caller fallback path). Keep the same `throw new AppError(403, ...)` shape and message convention. **This is Pitfall 2 from RESEARCH.md — do not skip; Phase 36's builtin caller must keep resolving a valid grant.**

---

### `apps/workspaces/src/lib/api/plugins.api.ts` (utility, request-response)

**Analog:** `apps/workspaces/src/lib/api/actions.api.ts` (full file, 43 lines — copy shape exactly)

```typescript
import { apiFetch } from './client';

export interface ActionInvokeRequest {
  action_kind: ActionKind;
  input: Record<string, unknown>;
  idempotency_key: string;
}

const BASE = '/api/v1/actions';

export const actionsApi = {
  invoke: (data: ActionInvokeRequest) => apiFetch<ActionInvocationDetail>(`${BASE}/invoke`, 'POST', data),
};
```
Convention: `const BASE = '/api/v1/<domain>'`, one interface per request/response shape (documented as a "trimmed mirror of the backend type, including only the fields callers actually read" — lines 17-23), thin object literal of `apiFetch<T>(...)` wrappers, named export `<domain>Api`.

RESEARCH.md's Code Examples section already drafted the concrete `plugins.api.ts` — use verbatim as starting point (`InstalledPlugin` interface, `pluginsApi.listInstalls/install/uninstall/upgrade`).

**`apiFetch` import source** (`apps/workspaces/src/lib/api/client.ts`, full file):
```typescript
export { apiFetch, ApiError } from '@vectra/api-client';
```

---

### `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` (MODIFY — add `hydrate()`)

**Analog:** self — `PluginRegistry` class (full file, 71 lines)

**External-store plumbing to preserve exactly** (lines 53-57):
```typescript
private recompute() { this.snapshot = Array.from(this.plugins.values()); }
private emit() { this.listeners.forEach((l) => l()); }
subscribe = (l: () => void): (() => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
getSnapshot = (): PluginBlockManifest[] => this.snapshot;
```

**register() validation-then-commit shape to reuse for hydrate()** (lines 28-35):
```typescript
register(manifest: PluginBlockManifest): string[] {
  const v = validateManifest(manifest);
  if (!v.ok) return v.errors;
  this.registerUnsafe(manifest);
  this.recompute();
  this.emit();
  return [];
}
```
A new `hydrate(installed: PluginBlockManifest[])` method should call `registerUnsafe` per-manifest then a single `recompute()` + `emit()` (batch, not per-item), matching the constructor's own batching pattern (lines 22-25):
```typescript
constructor(seed: PluginBlockManifest[] = []) {
  seed.forEach((m) => this.registerUnsafe(m));
  this.recompute();
}
```
Per D-06: constructor seed stays builtin-only (from `builtinSnapshot.ts`, renamed `examples.ts`); `hydrate()` is called once on mount by whatever component owns the palette, wrapping the `pluginsApi.listInstalls()` fetch — on fetch failure, simply don't call `hydrate()` (builtins-only snapshot remains, satisfying "palette never fully empty").

---

### `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.ts` (renamed from `examples.ts`)

**Analog:** `apps/workspaces/src/lib/miniProgram/plugins/examples.ts` (full file, 107 lines) — rename in place, content unchanged except this file's role shifts from "the seed" to "the D-02 offline fallback snapshot, verified equal to seeded DB rows by drift test."

```typescript
export const EXAMPLE_PLUGINS: PluginBlockManifest[] = [dedupe, wordCount, rowCountCallout, runWorkflow];
```
Rename export to something like `BUILTIN_PLUGIN_SNAPSHOT` if renaming the file (planner's call — keep `registry.ts`'s import updated in lockstep either way).

---

### `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.drift.test.ts` (test, CI drift guard)

**Analog:** `apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts` (full file, 55 lines — this is the exact pattern D-02 asks to mirror)

```typescript
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { IMPLEMENTED_DURABLE_ACTION_KINDS } from './manifest';

const backendPath = path.join(__dirname, '../../../../../api/src/domains/actions/actions.handlers.ts');
const source = fs.readFileSync(backendPath, 'utf8');
...
assert.strictEqual(realKinds.size, IMPLEMENTED_DURABLE_ACTION_KINDS.size, diffMessage);
for (const kind of realKinds) { assert.ok(IMPLEMENTED_DURABLE_ACTION_KINDS.has(kind), diffMessage); }
console.log('actionKindsDrift.test.ts: IMPLEMENTED_DURABLE_ACTION_KINDS matches backend ACTION_HANDLERS non-stub entries');
```
Key adaptations for `builtinSnapshot.drift.test.ts`: instead of parsing a TS source file with regex (as done here for `ACTION_HANDLERS`, since apps/workspaces cannot import apps/api types), this test needs to compare the frontend snapshot against **seeded DB rows** — since the frontend cannot query Postgres directly either, the most consistent approach (matching this test's own "no cross-app import, plain node:assert + fs" constraint) is to read the migration's seed INSERT statements as text (same regex-over-source-file technique as this analog) rather than hitting a live DB connection from a `tsx`-run script. Follow this file's `node:assert` + `fs.readFileSync` + regex-extraction idiom exactly; do not introduce a `pg` dependency into `apps/workspaces`.

---

### `apps/workspaces/src/lib/miniProgram/plugins/originLabel.test.ts` (test, structural check)

**Analog:** `apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` (role-match — structural manifest assertion style; also see `manifest.ts`'s own `validateManifest()` for the field-presence-check idiom at lines 116-155) — write plain `node:assert` assertions that every manifest in `builtinSnapshot.ts` (and any test fixture representing `company`/`ai`/`marketplace` origins) has a non-empty `origin` field from the closed `PluginOrigin` set.

---

### `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx` (MODIFY — thread `plugin_id` through `runAction()`)

**Analog:** self — existing `runAction()` invoke call site (lines 82-83):
```typescript
const input = buildActionInput(manifest.durableAction.kind, manifest.durableAction.configFrom, { config: block.config, vars: mergedVars }, clickKey);
const detail = await actionsApi.invoke({ action_kind: manifest.durableAction.kind, input, idempotency_key: clickKey });
```
RESEARCH.md's Code Examples section has the exact diff:
```typescript
const detail = await actionsApi.invoke({
  action_kind: manifest.durableAction.kind,
  input,
  idempotency_key: clickKey,
  plugin_id: manifest.id, // NEW — required for D-03 per-install grant resolution
});
```
Also update `ActionInvokeRequest` in `plugins.api.ts`'s sibling `actions.api.ts` to add the optional `plugin_id?: string` field, mirroring the backend DTO change.

**Existing status-branching convention to preserve** (lines 85-91) — do not change this logic, only add the new field to the request:
```typescript
// LOAD-BEARING: a resolved response is NOT proof of success —
// actions.service.ts resolves normally (HTTP 201) with
// invocation.status: 'failed' for most business-logic failures
if (detail.invocation.status !== 'succeeded') {
  setError(detail.invocation.error_text ?? 'Action could not run');
```

---

## Shared Patterns

### Domain layering (controller → service → repository → types → routes, dto/)
**Source:** `apps/api/src/domains/actions/` (entire domain, read in full)
**Apply to:** All new `plugins` domain files
```
plugins.controller.ts  -- thin delegation, asyncHandler wrapper
plugins.service.ts     -- assertCapability + requireCompanyId/requireUserId + Zod parse + repository orchestration
plugins.repository.ts  -- raw pg queries only, always tenant-scoped, class + singleton export
plugins.types.ts        -- *Row interfaces mirroring snake_case DB columns
plugins.routes.ts       -- Router + authenticateToken + requireCapability
dto/plugins.dto.ts      -- Zod schemas, never accept tenant_id/company_id from body
```

### Error handling
**Source:** `apps/api/src/core/errors/AppError.ts` (pattern used throughout `actions.service.ts`)
**Apply to:** All new service/controller files
```typescript
throw new AppError(400, validationMessage(parsed.error));  // validation
throw new AppError(403, `No capability grant for action kind: ${actionKind}`);  // authorization
throw new AppError(404, 'Action invocation not found');  // not found
```
`asyncHandler` (`apps/api/src/core/errors/asyncHandler.ts`) wraps every controller export; never a manual try/catch in a controller.

### Authentication/authorization
**Source:** `apps/api/src/core/auth/middleware.ts` (`authenticateToken`) + `apps/api/src/core/capabilities/index.ts` (`requireCapability`, `assertCapability`)
**Apply to:** `plugins.routes.ts` (middleware) and `plugins.service.ts` (in-service assertion for defense in depth)
```typescript
router.use(authenticateToken);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);
```
```typescript
assertCapability(ctx, 'workspace.admin');
const tenantId = requireCompanyId(ctx);
const userId = requireUserId(ctx);
```

### Transactional multi-write (BEGIN/COMMIT/ROLLBACK)
**Source:** `apps/api/src/domains/actions/actions.service.ts::invoke()` (lines 75-146)
**Apply to:** `plugins.service.ts::install()`, `upgrade()`, `uninstall()` (all require atomic install-row + grant-row writes, or atomic in-use-check + delete)
```typescript
const client = await db.connect();
try {
  await client.query('BEGIN');
  // ... repository calls passed `client`
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```

### ON CONFLICT idempotency idiom
**Source:** `apps/api/src/domains/actions/actions.repository.ts` (`createOrFindInvocation` lines 13-53, `createGrant` lines 150-163)
**Apply to:** `plugins.repository.ts` — `insertVersion` (DO NOTHING, immutable), `upsertInstall`/`upgradeInstall` (DO UPDATE, mutable pin)

### Frontend API client shape
**Source:** `apps/workspaces/src/lib/api/actions.api.ts` (full file)
**Apply to:** `plugins.api.ts`
```typescript
import { apiFetch } from './client';
const BASE = '/api/v1/plugins';
export const pluginsApi = { /* thin apiFetch<T> wrappers */ };
```

### External-store hydration seam (useSyncExternalStore)
**Source:** `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` (full file)
**Apply to:** `registry.ts`'s new `hydrate()` method — batch `registerUnsafe` calls then single `recompute()` + `emit()`, never per-item emit (matches constructor precedent).

## No Analog Found

None — every planned file (backend domain, migration, frontend API client, registry modification, drift test) has a direct, recently-shipped analog in this codebase from the Phase 35/36 actions+workflows work. The one genuinely novel design element — `plugin_versions`' `publisher_company_id` nullable + `UNIQUE NULLS NOT DISTINCT` key — has no *table* analog in this codebase (RESEARCH.md Assumption A1) but the SQL feature itself is a verified native PostgreSQL 15 capability, not an invented pattern; it is documented in RESEARCH.md's "Pattern" sections above rather than lifted from an existing file.

## Metadata

**Analog search scope:** `apps/api/src/domains/actions/`, `apps/api/src/core/{errors,auth,capabilities}`, `database/migrations/027_workflows.sql`, `database/migrations/030_actions.sql`, `apps/workspaces/src/lib/miniProgram/plugins/`, `apps/workspaces/src/lib/api/actions.api.ts`, `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx`, `apps/api/src/domains/index.ts`
**Files scanned:** 15 read in full + 2 glob directory listings
**Pattern extraction date:** 2026-07-22
