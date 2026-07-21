# Phase 36: Mini Program to Durable Action Wiring - Pattern Map

**Mapped:** 2026-07-21
**Files analyzed:** 6 (1 new client, 2 modified frontend, 1 new example plugin entry, 2 new test files)
**Analogs found:** 6 / 6

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/workspaces/src/lib/api/actions.api.ts` (NEW) | service (frontend API client) | request-response | `apps/workspaces/src/lib/api/workflows.api.ts` | exact |
| `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` (MODIFIED — add `durableAction` field + validation) | model/config (type + validator) | transform (structural validation) | same file, existing `validateManifest()` + `FieldSpec`/`UiNode` closed-vocabulary pattern | exact (self-analog — extend in place) |
| `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx` (MODIFIED — `runAction()` post-sandbox call) | component (runtime call site) | event-driven (click) → request-response (HTTP) | same file, existing `runAction()` (lines 63-75); UX/loading pattern also draws from `apps/workspaces/src/app/automations/page.tsx` `runNow()`/`makeRunKey()` | exact (self-analog) + role-match (automations page for idempotency/disable-guard UX) |
| `apps/workspaces/src/lib/miniProgram/plugins/examples.ts` (MODIFIED — add "Run Workflow" builtin plugin) | config/seed data | CRUD (static seed) | same file, existing `dedupe`/`wordCount`/`rowCountCallout` manifests (lines 8-87) | exact (self-analog — additive sibling entry) |
| Success/error feedback (component-local, inside `DynamicBlockView.tsx`) | component (UI feedback) | event-driven | `apps/workspaces/src/components/tree/TreeUndoToast.tsx` (component-local `useState`/`setTimeout` auto-dismiss pattern) — used only as the "no shared toast service" precedent; the actual Phase 36 implementation extends the existing inline `<p>` pattern, not a floating toast | role-match (no shared toast service exists — inline is the chosen pattern) |
| `apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` (NEW) / `durableAction.test.ts` (NEW) / `actionKindsDrift.test.ts` (NEW) / `examples.test.ts` (NEW) | test | transform (pure-function assertions) | `apps/workspaces/src/components/tree/treeFilters.test.ts` | exact |

## Pattern Assignments

### `apps/workspaces/src/lib/api/actions.api.ts` (NEW — service, request-response)

**Analog:** `apps/workspaces/src/lib/api/workflows.api.ts` (entire file, 84 lines — small enough to mirror wholesale)

**Imports pattern** (line 1):
```typescript
import { apiFetch } from './client';
```
`./client` is a thin re-export of `@vectra/api-client`'s `apiFetch`/`ApiError` (`apps/workspaces/src/lib/api/client.ts:1-4`). Do not import `@vectra/api-client` directly in a new `[domain].api.ts` — every existing domain file imports the local `./client` shim.

**Core request-response pattern** (workflows.api.ts:69-84):
```typescript
const BASE = '/api/v1/workflows';

export const workflowsApi = {
  list: () => apiFetch<{ workflows: Workflow[] }>(BASE).then((r) => r.workflows),
  manualRun: (id: string, idempotencyKey: string) =>
    apiFetch<WorkflowRunDetail>(`${BASE}/${id}/manual-runs`, 'POST', { idempotency_key: idempotencyKey }),
};
```
Mirror this exactly for `actions.api.ts`:
```typescript
import { apiFetch } from './client';

// Phase 36 subset only — restricted to ActionKinds with a real (non-501)
// handler today. Cross-reference: apps/api/src/domains/actions/actions.handlers.ts
// ::ACTION_HANDLERS. Update this list in lockstep if a future phase adds a
// non-stub handler for 'action.record.update' or 'action.connector.invoke'.
// (actionKindsDrift.test.ts, added in planning, enforces manifest.ts's copy of
// this restriction stays in lockstep with the backend.)
export type ActionKind = 'action.notification.create' | 'action.workflow.run';

export interface ActionInvokeRequest {
  action_kind: ActionKind;
  input: Record<string, unknown>;
  idempotency_key: string;
}

// Mirrors apps/api/src/domains/actions/actions.types.ts's ActionInvocationRow/
// ActionInvocationDetail shapes (backend source of truth — do not duplicate
// every field speculatively; only what the frontend actually reads).
// IMPORTANT: actions.service.ts::invoke() resolves this shape with
// status: 'failed' (HTTP 201) for most business-logic failures inside a
// handler — only a 501 handler error rejects the promise. Callers must
// branch on invocation.status; a resolved response is not proof of success.
export interface ActionInvocationDetail {
  invocation: {
    id: string;
    status: 'queued' | 'running' | 'succeeded' | 'failed';
    error_text: string | null;
  };
  steps: Array<{ id: string; status: string; error_text: string | null }>;
}

const BASE = '/api/v1/actions';

export const actionsApi = {
  invoke: (data: ActionInvokeRequest) =>
    apiFetch<ActionInvocationDetail>(`${BASE}/invoke`, 'POST', data),
};
```

**Error handling pattern** (no try/catch inside the API client itself — errors propagate as `ApiError`):
`packages/api-client/src/client.ts:9-18,50-73` — `apiFetch` throws `ApiError extends Error { status: number }` on any non-2xx response, extracting `payload.error` from the JSON body (matches the backend's `errorHandler.ts` `{ error: message }` envelope). Callers (the component, not the API file) catch and branch on `err.status`. Do not add a try/catch inside `actionsApi.invoke` — every existing `[domain].api.ts` file leaves error propagation to the caller.

---

### `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` (MODIFIED — model, structural validation)

**Analog:** self — extend the existing closed-vocabulary validation pattern already used for `FieldSpecType`/`UiNode`.

**Existing closed-vocabulary pattern to copy** (manifest.ts:78-79, 105, 110):
```typescript
const FIELD_TYPES = new Set<FieldSpecType>(['text', 'number', 'boolean', 'select', 'textarea', 'column', 'code']);
const UI_NODES = new Set(['text', 'badge', 'button', 'input', 'progress', 'table', 'list', 'row', 'stack']);
...
if (!['input', 'process', 'output', 'layout'].includes(m.group as string)) errors.push('group is invalid');
...
if (!FIELD_TYPES.has(f?.type as FieldSpecType)) errors.push(`settingsSchema[${i}].type invalid`);
```
This file's established style is a plain `Set`/array-literal `.includes()` check, NOT a Zod import — `manifest.ts` has zero dependencies today. Follow research's Code Examples section exactly (already validated against this file's real style), EXPORTED so the drift test can import it:
```typescript
export const IMPLEMENTED_DURABLE_ACTION_KINDS = new Set(['action.notification.create', 'action.workflow.run']);
// Cross-reference: apps/api/src/domains/actions/actions.handlers.ts::ACTION_HANDLERS'
// non-501 entries. Update both together; actionKindsDrift.test.ts enforces this.
```

**Type addition** (append to `PluginBlockManifest` interface, manifest.ts:58-72, after `origin?:`):
```typescript
durableAction?: {
  kind: 'action.notification.create' | 'action.workflow.run';
  configFrom: Record<string, string>;
};
```

**Validation addition** (inside `validateManifest()`, manifest.ts:98-123, after the existing `logic` check block, before `return { ok: ... }`):
```typescript
if (m.durableAction !== undefined) {
  if (typeof m.durableAction !== 'object' || m.durableAction === null) {
    errors.push('durableAction must be an object');
  } else {
    const da = m.durableAction as { kind?: unknown; configFrom?: unknown };
    if (typeof da.kind !== 'string' || !IMPLEMENTED_DURABLE_ACTION_KINDS.has(da.kind)) {
      errors.push(`durableAction.kind "${String(da.kind)}" is not an implemented action kind`);
    }
    if (typeof da.configFrom !== 'object' || da.configFrom === null) {
      errors.push('durableAction.configFrom must be an object');
    }
  }
}
```

**Function design note:** `validateManifest()` returns `{ ok: boolean; errors: string[] }` (manifest.ts:81-84) — do not throw; accumulate into the existing `errors` array like every other check in this function.

---

### `apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts` (NEW — test, added in planning for D-03 enforcement)

**Analog:** `apps/workspaces/src/components/tree/treeFilters.test.ts` (plain `node:assert` style) + a text-parsing read of `apps/api/src/domains/actions/actions.handlers.ts` (cross-app, so parsed as text, never imported as a module).

**Core pattern:**
```typescript
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { IMPLEMENTED_DURABLE_ACTION_KINDS } from './manifest';

const backendSrc = fs.readFileSync(
  path.join(__dirname, '../../../../../api/src/domains/actions/actions.handlers.ts'),
  'utf8',
);
const registryMatch = backendSrc.match(/ACTION_HANDLERS[^=]*=\s*\{([\s\S]*?)\n\};/);
assert.ok(registryMatch, 'Test failed: could not locate ACTION_HANDLERS object body in actions.handlers.ts');
const body = registryMatch![1];

const realKinds = new Set<string>();
const entryRe = /'([\w.]+)':\s*(notImplemented\(|async)/g;
let m: RegExpExecArray | null;
while ((m = entryRe.exec(body))) {
  if (m[2] === 'async') realKinds.add(m[1]);
}

{
  const frontendKinds = [...IMPLEMENTED_DURABLE_ACTION_KINDS];
  const backendKinds = [...realKinds];
  assert.strictEqual(
    frontendKinds.length,
    backendKinds.length,
    `Test failed: size mismatch — frontend=[${frontendKinds.join(', ')}] backend=[${backendKinds.join(', ')}]`,
  );
  for (const k of backendKinds) {
    assert.ok(
      IMPLEMENTED_DURABLE_ACTION_KINDS.has(k),
      `Test failed: backend has real handler for "${k}" but manifest.ts's IMPLEMENTED_DURABLE_ACTION_KINDS does not`,
    );
  }
}
```
Run via `npx tsx apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts`.

---

### `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx` (MODIFIED — component, event-driven→request-response)

**Analog:** self (existing `runAction()`, lines 63-75) + `apps/workspaces/src/app/automations/page.tsx` (`runNow()`/`makeRunKey()`, lines 23-25, 56-68, 180-187) for the idempotency-key/disable-guard/loading-spinner UX precedent.

**Imports pattern** (existing, lines 10-16 — add two imports):
```typescript
import { useMemo, useState } from 'react';
import { AlertTriangle, Loader2, CheckCircle2 } from 'lucide-react'; // CheckCircle2 new, for success message
import type { PluginBlockInstance, Row } from '@/lib/miniProgram/blocks';
import { useRuntime } from '@/lib/miniProgram/runtime';
import { getPlugin } from '@/lib/miniProgram/plugins/registry';
import { runInSandbox } from '@/lib/miniProgram/plugins/sandbox';
import type { UiNode } from '@/lib/miniProgram/plugins/manifest';
import { actionsApi } from '@/lib/api/actions.api'; // NEW
import { buildActionInput, mapActionErrorMessage } from '@/lib/miniProgram/plugins/durableAction'; // NEW
```

**Existing core pattern to extend** (DynamicBlockView.tsx:63-75):
```typescript
async function runAction(actionId: string) {
  if (!manifest) return;
  setBusyAction(actionId); setError(null);
  try {
    const out = await runInSandbox(manifest.logic.source, { rows: dataset, config: block.config, vars: rt.state.vars, actionId });
    if (out.rows) rt.setPluginOutput(block.id, out.rows);
    if (out.vars && Object.keys(out.vars).length > 0) rt.setVars(out.vars);
  } catch (e) {
    setError(e instanceof Error ? e.message : 'Action failed');
  } finally {
    setBusyAction(null);
  }
}
```
Extend it in place (do not duplicate the function) per Research Pattern 1 — insert the `durableAction` branch between the existing sandbox merge-back and the `catch`. This is the FINAL, corrected shape (accounts for `actions.service.ts` resolving business-logic failures with `invocation.status: 'failed'` and HTTP 201, rather than rejecting — a naive unconditional `setSuccessMessage` after `await` would render that class of failure as success):
```typescript
if (manifest.durableAction) {
  const clickKey = crypto.randomUUID(); // D-05: fresh per click, NOT Date.now()-based (see automations/page.tsx Pitfall #4)
  const mergedVars = { ...rt.state.vars, ...(out.vars ?? {}) };
  const input = buildActionInput(manifest.durableAction.kind, manifest.durableAction.configFrom, { config: block.config, vars: mergedVars }, clickKey);
  const detail = await actionsApi.invoke({ action_kind: manifest.durableAction.kind, input, idempotency_key: clickKey });
  // LOAD-BEARING: a resolved response is NOT proof of success — actions.service.ts
  // resolves normally (HTTP 201) with invocation.status:'failed' for most
  // business-logic failures (e.g. workflowsService.manualRun's 404/400 errors);
  // only a 501 handler error rejects this promise. Branch explicitly.
  if (detail.invocation.status !== 'succeeded') {
    setError(detail.invocation.error_text ?? 'Action could not run');
  } else {
    setSuccessMessage('Action completed'); // D-12
    rt.setVars({ workflowRunId: detail.invocation.id, workflowRunStatus: detail.invocation.status }); // D-12 merge-back
  }
}
```

**In-flight guard / idempotency precedent** (automations/page.tsx:23-25, 56-68, 180-187):
```typescript
function makeRunKey(workflowId: string): string {
  return `manual-${workflowId}-${Date.now()}`; // Pitfall #4: DO NOT copy this Date.now() scheme — use crypto.randomUUID() instead
}
...
async function runNow(workflow: Workflow) {
  setRunningId(workflow.id);          // <-- disable-guard state, set BEFORE the await
  setError(null);
  try {
    const detail = await workflowsApi.manualRun(workflow.id, makeRunKey(workflow.id));
    setLatestRun(detail);
  } catch (err) {
    setError(err instanceof Error ? err.message : 'Manual run failed');
  } finally {
    setRunningId(null);               // <-- re-enables on BOTH success and failure paths
  }
}
...
<button
  onClick={() => void runNow(workflow)}
  disabled={workflow.status !== 'active' || runningId === workflow.id}
>
  {runningId === workflow.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
  Run Now
</button>
```
`DynamicBlockView.tsx` already has the equivalent guard shape via `busyAction`/`setBusyAction` (lines 47, 65, 73, 89-91) — reuse `busyAction` as the SAME in-flight flag for both the sandbox call and the durable-action call (do not add a second flag); the existing button already renders `<Loader2 className="w-4 h-4 animate-spin" />` when `busyAction === node.action` (line 91), satisfying D-14 with zero new UI code.

**Error handling / message mapping (D-13)** — applies ONLY to the `catch` block (rejected promises: network errors, 403 no-grant, 501 stub). It does NOT apply to the resolved-but-`status:'failed'` path shown above, which reads `detail.invocation.error_text` directly (already a short, human-readable `AppError` message from the handler, e.g. "Workflow not found"):
```typescript
} catch (e) {
  setError(mapActionErrorMessage(e)); // durableAction.ts — maps ApiError(403)->'Not permitted', ApiError(501)->"This action isn't available yet", else generic fallback; plain Error -> e.message
}
```

**Success/failure inline message (D-12/D-13)** — the existing inline error render (line 151) is the precedent for a non-toast failure/success message:
```typescript
{error && <p className="text-xs text-red-500 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> {error}</p>}
{successMessage && <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> {successMessage}</p>}
```
This inline-paragraph pattern already satisfies D-13's "one consistent inline error" requirement without inventing a floating toast — reused for durable-action failures/successes, with a green `CheckCircle2` counterpart for D-12, rather than building a new floating-toast component (see toast analog below for that alternative, not adopted).

**Runtime merge-back (D-12):** `rt.setVars` (already imported via `useRuntime()`, `runtime.tsx:131,156`) is the existing seam:
```typescript
setVars: (values) => setState((s) => ({ ...s, vars: { ...s.vars, ...values } })),
```
On a genuinely successful invocation, call `rt.setVars({ workflowRunId: detail.invocation.id, workflowRunStatus: detail.invocation.status })` — the same merge mechanism the sandbox output already uses (line 69), applied to `action.workflow.run`'s actual response shape (`{ workflow_run_id, status }`, which has no `rows`-shaped data to merge). Do not invent a second merge mechanism.

---

### Toast / inline feedback pattern (component-local, no shared service exists) — reference only, not adopted for Phase 36

**Analog:** `apps/workspaces/src/components/tree/TreeUndoToast.tsx` (entire file, 33 lines)

```typescript
'use client';
import { useEffect } from 'react';

export function TreeUndoToast({ nodeName, onUndo, onDismiss }: { nodeName: string; onUndo: () => void; onDismiss: () => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(), 4000);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return (
    <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 p-4 rounded-xl text-sm border bg-white dark:bg-slate-900 shadow-lg">
      <span>&quot;{nodeName}&quot; archived. <button onClick={onUndo} className="font-semibold text-primary-600 hover:opacity-70">Undo</button></span>
    </div>
  );
}
```

**Established pattern (per RESEARCH.md, confirmed no shared toast service exists):** component-local `useState` holding toast content + `useEffect`/`setTimeout` auto-dismiss, styled `fixed bottom-6 right-6 z-50`, green tone for success / red-amber for error. Given `DynamicBlockView.tsx` already renders inline (non-floating) error text at line 151, Phase 36's actual choice (see the `DynamicBlockView.tsx` section above) is: keep using the existing inline `<p>` pattern (no new floating toast component) for both success and failure — this avoids introducing a NEW floating-toast instance into a block-scoped component where a `fixed bottom-6 right-6` element could visually stack awkwardly if multiple plugin blocks fire actions concurrently.

---

### `apps/workspaces/src/lib/miniProgram/plugins/examples.ts` (MODIFIED — config/seed, additive)

**Analog:** self — existing `dedupe`/`wordCount`/`rowCountCallout` manifests (examples.ts:8-87)

**Core pattern to copy (structure of one `PluginBlockManifest` const + array append):**
```typescript
const rowCountCallout: PluginBlockManifest = {
  id: 'vectra.rowcountcallout',
  version: '1.0.0',
  title: 'Row count callout',
  description: 'Shows a highlighted badge with the current row count of the incoming dataset.',
  icon: 'MessagesSquare',
  group: 'output',
  origin: 'builtin',
  settingsSchema: [],
  uiSchema: [
    { node: 'text', text: 'Current dataset:', variant: 'muted' },
    { node: 'badge', text: '{{count}} rows', tone: 'neutral' },
  ],
  logic: { kind: 'transform', source: 'return { rows: rows };' },
};

export const EXAMPLE_PLUGINS: PluginBlockManifest[] = [dedupe, wordCount, rowCountCallout];
```
New "Run Workflow" plugin (per RESEARCH.md Code Examples, already validated against this exact file's shape — `group: 'output'`, `origin: 'builtin'` per D-11, `uiSchema` uses the pre-existing `{ node: 'button'; label; action }` primitive at manifest.ts:36, `logic.kind: 'action'` per the `PluginLogic` union at manifest.ts:53 — NOT `'transform'` like the 3 existing examples, since this is button-triggered):
```typescript
const runWorkflow: PluginBlockManifest = {
  id: 'vectra.runworkflow',
  version: '1.0.0',
  title: 'Run Workflow',
  description: 'Triggers a real saved automation via the actions domain and reports the resulting run.',
  icon: 'Zap',
  group: 'output',
  origin: 'builtin',
  settingsSchema: [
    { key: 'workflowId', label: 'Workflow ID', type: 'text', placeholder: 'Paste a saved, active workflow ID' },
  ],
  uiSchema: [
    { node: 'text', text: 'Runs the configured workflow when clicked.', variant: 'muted' },
    { node: 'button', label: 'Run Workflow', action: 'run' },
  ],
  logic: { kind: 'action', source: 'return { vars: { __triggered: true } };' },
  durableAction: { kind: 'action.workflow.run', configFrom: { workflow_id: 'config.workflowId' } },
};

export const EXAMPLE_PLUGINS: PluginBlockManifest[] = [dedupe, wordCount, rowCountCallout, runWorkflow];
```

---

### Test files (NEW — `manifest.test.ts`, `durableAction.test.ts`, `examples.test.ts`)

**Analog:** `apps/workspaces/src/components/tree/treeFilters.test.ts` (entire file, plain `node:assert` smoke-test style)

**Core pattern:**
```typescript
import assert from 'node:assert';
import { validateManifest } from './manifest';

// Test: rejects an unimplemented durableAction.kind
{
  const result = validateManifest({
    id: 'x', version: '1.0.0', title: 't', group: 'output',
    settingsSchema: [], uiSchema: [],
    logic: { kind: 'action', source: 'return {};' },
    durableAction: { kind: 'action.record.update', configFrom: {} },
  });
  assert.strictEqual(result.ok, false, 'Test failed: unimplemented kind should be rejected');
}
```
Run via `npx tsx apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` — no jest/vitest config exists in this app; this is the only frontend test precedent (confirmed via RESEARCH.md's Validation Architecture section).

## Shared Patterns

### `[domain].api.ts` client shape
**Source:** `apps/workspaces/src/lib/api/workflows.api.ts` (whole file)
**Apply to:** `actions.api.ts`
- Import `apiFetch` from local `./client` shim, never `@vectra/api-client` directly.
- `const BASE = '/api/v1/<domain>'` constant.
- Export a single plain object (`export const xApi = { ... }`), not a class.
- Each method is `apiFetch<ResponseType>(url, method, body)`, no manual JSON.stringify, no try/catch inside the client file.

### Error handling / HTTP client
**Source:** `packages/api-client/src/client.ts:9-18,50-73`
**Apply to:** `DynamicBlockView.tsx`'s `catch` branch, any component calling `actionsApi.invoke`
- `ApiError extends Error { status: number }` — always check `e instanceof ApiError` before falling back to generic `Error` handling.
- Never surface raw HTTP status codes to the user (D-13) — map `e.status` to a short human string in the calling component (via `mapActionErrorMessage`), not inside the API client.
- Remember: this only covers REJECTED promises. A RESOLVED `actionsApi.invoke()` response can still represent failure (`invocation.status: 'failed'`) — that path is handled by the explicit status branch in `runAction()`, not by `mapActionErrorMessage`.

### Idempotency key generation
**Source:** `apps/workspaces/src/app/automations/page.tsx:23-25` (pattern to IMPROVE ON, not copy verbatim — see Pitfall #4 in RESEARCH.md)
**Apply to:** `DynamicBlockView.tsx`'s `runAction()`
- Generate `crypto.randomUUID()` fresh at the top of the click handler (not `Date.now()`-based).
- Reuse the SAME key for both the outer `actionsApi.invoke(...).idempotency_key` and (only for `action.workflow.run`) the inner `input.idempotency_key` (Pitfall #5).
- Set the disable/busy flag synchronously before the `await`, clear it in `finally` — matches both `automations/page.tsx`'s `runningId` and `DynamicBlockView.tsx`'s existing `busyAction`.

### In-flight loading indicator
**Source:** `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx:88-93` (existing button render, already wired to `busyAction`)
**Apply to:** No new code needed — the existing `busyAction === node.action ? <Loader2 className="w-4 h-4 animate-spin" /> : null` already satisfies D-14 once the durable-action call is folded into the same `busyAction`/`finally` lifecycle as the sandbox call.

### Component-local success/error feedback
**Source:** `apps/workspaces/src/components/tree/TreeUndoToast.tsx` (floating variant, reference only) and `DynamicBlockView.tsx:151` (inline variant, already present, actually adopted)
**Apply to:** Success/failure feedback for the durable-action call
- No shared toast service exists anywhere in `apps/workspaces` — do not create one.
- Extend the existing inline `<p className="text-xs text-red-500 ...">` pattern already in `DynamicBlockView.tsx` (add a green success counterpart) rather than introducing a new floating toast, since this component renders inside an arbitrary grid of blocks where a `fixed bottom-6 right-6` element could stack awkwardly with multiple concurrent action blocks.

## No Analog Found

None — every file in scope has at least a role-match analog in the existing codebase.

## Metadata

**Analog search scope:** `apps/workspaces/src/lib/api/`, `apps/workspaces/src/lib/miniProgram/`, `apps/workspaces/src/components/miniProgram/`, `apps/workspaces/src/components/tree/`, `apps/workspaces/src/components/projectPage/`, `apps/workspaces/src/app/automations/`, `apps/api/src/domains/actions/`, `packages/api-client/src/`
**Files scanned:** 21 (frontend api dir) + 11 (miniProgram/plugins + components) + 10 (backend actions domain) + client.ts + treeFilters.test.ts + TreeUndoToast.tsx + KanbanMigrationGate.tsx + automations/page.tsx
**Pattern extraction date:** 2026-07-21
