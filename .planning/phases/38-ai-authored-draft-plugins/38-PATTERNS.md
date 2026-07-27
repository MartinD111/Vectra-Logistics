# Phase 38: AI-Authored Draft Plugins - Pattern Map

**Mapped:** 2026-07-26
**Files analyzed:** 13 (new/modified)
**Analogs found:** 13 / 13 (11 exact/role-match analogs in-repo; 2 files have no direct analog — new component, new test file — but a structural sibling is identified for each)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `apps/api/src/domains/plugins/plugins.service.ts` (+`authorAndInstall()`, +`grantCapabilities()`) | service | CRUD (transactional write) | same file, `install()` (lines 34-101) | exact |
| `apps/api/src/domains/plugins/plugins.repository.ts` (+`insertVersion()`) | repository | CRUD (single INSERT, caller-supplied `PoolClient`) | same file, `insertInstall()` (lines 136-162) | exact |
| `apps/api/src/domains/plugins/plugins.controller.ts` (+`authorPlugin`, +`grantInstallCapabilities`) | controller | request-response | same file, `installPlugin`/`upgradePluginInstall` (lines 21-29) | exact |
| `apps/api/src/domains/plugins/plugins.routes.ts` (+`POST /author`, +`POST /installs/:id/grant-capabilities`) | route | request-response | same file (whole file, 27 lines) | exact |
| `apps/api/src/domains/plugins/dto/plugins.dto.ts` (+`AuthorPluginSchema`, +`GrantCapabilitiesSchema`) | config (DTO/validation) | transform | same file, `InstallPluginSchema` (lines 3-6) | exact |
| `apps/api/src/domains/plugins/plugins.service.test.ts` (+ new `test()` cases) | test | CRUD (unit, mocked db) | same file (lines 1-80 read; pattern continues) | exact |
| `apps/api/src/domains/plugins/plugins.repository.test.ts` (+ new `test()` cases for `insertVersion`) | test | CRUD (unit, mocked db) | sibling file's `insertInstall`/`replaceInstallGrants` test cases (not read this pass — same file, same convention as `plugins.service.test.ts`) | role-match |
| `apps/workspaces/src/lib/api/plugins.api.ts` (+`author()`, +`grantCapabilities()`) | service (API client) | request-response | same file, `install`/`upgrade` (lines 40-44) | exact |
| `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` (+`useAuthorPlugin()`, +`useGrantCapabilities()`) | hook | request-response (React Query mutation) | same file, `useInstallPlugin()`/`useUpgradePluginInstall()` (lines 28-50) | exact |
| `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx` (NEW) | component | request-response (generate → validate → preview → save) | `InstalledPluginsCard.tsx`'s inline confirm-panel pattern (lines 44-47, 71-109, 170-201) + `MiniProgramBuilder.tsx`'s palette `<details>` mount point (lines 131-162) | role-match (no single existing "generate+preview+save modal" analog exists yet — composed from two sibling patterns) |
| `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` (+"Grant capabilities" affordance) | component | request-response | same file, the existing upgrade-confirm inline panel (lines 63-109, 170-201) | exact (self-analog — extend the same file's own established pattern) |
| `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx` (+ entry-point button/section, D-01) | component | event-driven (UI action) | same file, the `<details>` "Add block" palette block (lines 131-162) | exact |
| `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` | (unchanged — reused as-is) | event-driven (hydration) | N/A — no new code; `hydrateInstalledPlugins()`/React Query cache invalidation already covers a new install | n/a |

## Pattern Assignments

### `apps/api/src/domains/plugins/plugins.service.ts` (service, CRUD/transactional)

**Analog:** same file, `install()` method (lines 34-101), plus the private helpers `normalizeActionSet()`/`actionSetsEqual()` (lines 22-32)

**Imports pattern** (lines 1-7, already present — new methods add nothing new here except the new DTO names):
```typescript
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { assertCapability } from '../../core/capabilities';
import { RequestContext, requireCompanyId, requireUserId } from '../../core/auth/request-context';
import { pluginsRepository } from './plugins.repository';
import { InstallPluginSchema, UpgradePluginInstallSchema } from './dto/plugins.dto';
// + AuthorPluginSchema, GrantCapabilitiesSchema (new)
import type { PluginInstallDetail, PluginVersionRow } from './plugins.types';
```

**Auth/capability pattern** (line 35, `install()`'s first line):
```typescript
assertCapability(ctx, 'workspace.admin');
const tenantId = requireCompanyId(ctx);
const userId = requireUserId(ctx);
```
`authorAndInstall()` should gate on `assertCapability(ctx, 'program.build')` instead (RESEARCH.md Open Question 1 — matches `POST /complete`'s non-admin gate and `listAvailable`/`listVersions`/`listInstalls`'s existing `program.build` gate in this same file, lines 207/217/222). `grantCapabilities()` must use `assertCapability(ctx, 'workspace.admin')` — same gate as `install()`/`upgrade()`/`uninstall()` (D-10 explicit).

**Core transaction pattern — single-connection BEGIN/COMMIT/ROLLBACK** (lines 58-93, `install()`'s body):
```typescript
const client = await db.connect();
let install;
try {
  await client.query('BEGIN');

  install = await pluginsRepository.insertInstall(client, {
    tenantId, pluginId,
    pinnedVersion: version.version,
    pinnedVersionId: version.id,
    originAtInstall: version.origin,
    confirmedActionKinds: declared,
    installedBy: userId,
  });

  if (!install) {
    await client.query('ROLLBACK');
    throw new AppError(409, 'Plugin is already installed for this company');
  }

  await pluginsRepository.replaceInstallGrants(client, {
    tenantId, installId: install.id, actionKinds: declared, grantedBy: userId,
  });

  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```
`authorAndInstall()` follows this exact shape but calls `pluginsRepository.insertVersion(client, ...)` first, then `insertInstall(client, ...)` with `confirmedActionKinds: []` hardcoded (D-09), and deliberately skips `replaceInstallGrants()` (or calls it with `[]`) — see RESEARCH.md Pattern 1 (lines 136-210 of RESEARCH.md) for the full drafted method body, already vetted against this exact analog.

**Validation-then-throw pattern** (lines 39-40):
```typescript
const parsed = InstallPluginSchema.safeParse(body);
if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));
```
Reuse `validationMessage()` (lines 9-15, already in this file) unchanged for `AuthorPluginSchema`/`GrantCapabilitiesSchema` parsing.

**Never-trust-client-declared-set pattern** (lines 45-49, `install()`'s comment + code):
```typescript
// Security-critical: the client's confirmed_action_kinds is only ever a
// confirmation gate, never trusted as the authoritative grant set. The
// true declared set is independently re-derived server-side from the
// stored plugin_versions row (RESEARCH.md Pitfall 4, T-37-10).
const declared = this.normalizeActionSet(version.declared_action_kinds);
```
`grantCapabilities()` must follow this identically: re-derive `declared` from `pluginsRepository.getVersion(...)`, never from `req.body`.

**Error handling pattern:** `AppError(status, message)` thrown directly (400 validation, 404 not found, 409 conflict) — no try/catch wrapper inside service methods themselves (the `asyncHandler` in the controller layer handles promise rejection → global error handler). Confirmed via `install()`/`upgrade()`/`uninstall()` — all three throw bare `AppError` for business-rule failures, and only wrap the DB transaction itself in try/catch/finally for rollback safety.

---

### `apps/api/src/domains/plugins/plugins.repository.ts` (repository, CRUD)

**Analog:** same file, `insertInstall()` (lines 136-162)

**Full method to model `insertVersion()` on:**
```typescript
// lines 136-162
async insertInstall(client: PoolClient, input: {
  tenantId: string;
  pluginId: string;
  pinnedVersion: string;
  pinnedVersionId: string;
  originAtInstall: PluginOrigin;
  confirmedActionKinds: string[];
  installedBy: string | null;
}): Promise<PluginInstallRow | null> {
  const { rows } = await client.query<PluginInstallRow>(
    `INSERT INTO plugin_installs
       (tenant_id, plugin_id, pinned_version, pinned_version_id, origin_at_install, confirmed_action_kinds, installed_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (tenant_id, plugin_id) DO NOTHING
     RETURNING *`,
    [input.tenantId, input.pluginId, input.pinnedVersion, input.pinnedVersionId,
     input.originAtInstall, input.confirmedActionKinds, input.installedBy],
  );
  return rows[0] ?? null;
}
```
Key differences for `insertVersion()` (per RESEARCH.md lines 320-345): takes `client: PoolClient` first (same signature convention), NO `ON CONFLICT DO NOTHING` (a real collision should surface as a genuine constraint error the service layer translates, not silently return `undefined` — this is the one deliberate divergence from the `insertInstall()` shape), and derives `version_major`/`version_minor`/`version_patch` from splitting the `version` string before the query (see RESEARCH.md's full code example).

**Visibility-query pattern to reuse for id-collision check** (lines 26-34, `listVisiblePlugins()`):
```typescript
async listVisiblePlugins(tenantId: string): Promise<PluginVersionRow[]> {
  const { rows } = await db.query<PluginVersionRow>(
    `SELECT DISTINCT ON (plugin_id) * FROM plugin_versions
     WHERE publisher_company_id IS NULL OR publisher_company_id = $1
     ORDER BY plugin_id, version_major DESC, version_minor DESC, version_patch DESC`,
    [tenantId],
  );
  return rows;
}
```
D-13's collision check must reuse this exact `(publisher_company_id IS NULL OR = tenant)` predicate — not a bare `plugin_id` uniqueness check (RESEARCH.md Pitfall 6).

**Grant-writing pattern to reuse unchanged** (lines 191-206, `replaceInstallGrants()`):
```typescript
async replaceInstallGrants(
  client: PoolClient,
  input: { tenantId: string; installId: string; actionKinds: string[]; grantedBy: string | null },
): Promise<void> {
  await client.query(`DELETE FROM installed_action_grants WHERE plugin_install_id = $1`, [input.installId]);
  for (const actionKind of input.actionKinds) {
    await client.query(
      `INSERT INTO installed_action_grants (tenant_id, action_kind, plugin_install_id, granted_by)
       VALUES ($1, $2, $3, $4)`,
      [input.tenantId, actionKind, input.installId, input.grantedBy],
    );
  }
}
```
Called as-is from `grantCapabilities()` — no new grant-writing SQL needed (D-10, "Don't Hand-Roll" table).

---

### `apps/api/src/domains/plugins/plugins.controller.ts` (controller, request-response)

**Analog:** same file, `installPlugin`/`upgradePluginInstall` (lines 21-29)

**Full excerpt:**
```typescript
export const installPlugin = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const install = await pluginsService.install(requireRequestContext(req), req.params.id, req.body);
  res.status(201).json({ install });
});

export const upgradePluginInstall = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const install = await pluginsService.upgrade(requireRequestContext(req), req.params.id, req.body);
  res.json({ install });
});
```
`authorPlugin` follows `installPlugin`'s exact shape (no `req.params.id` — `pluginId` comes from `req.body` per `AuthorPluginSchema`), `res.status(201).json({ install })`. `grantInstallCapabilities` follows `upgradePluginInstall`'s shape (`req.params.id` = install id, `res.json({ install })`, no body needed per RESEARCH.md's DTO comment). Both wrapped in `asyncHandler` — no manual try/catch in the controller layer, matching every existing handler in this file.

**Imports pattern** (lines 1-4, unchanged shape):
```typescript
import { Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext, RequestWithContext } from '../../core/auth/request-context';
import { pluginsService } from './plugins.service';
```

---

### `apps/api/src/domains/plugins/plugins.routes.ts` (route, request-response)

**Analog:** same file (whole file, 27 lines) — route-ordering discipline is the load-bearing pattern here.

**Full current file (route-ordering comment at lines 16-18 is the critical excerpt):**
```typescript
// `/installs`-prefixed literal routes must be registered before the generic
// `/:id/...` wildcard routes below, or Express would greedily match
// `installs` as an `:id` param value (T-37-14).
router.get('/installs', requireCapability('program.build'), listPluginInstalls);
router.post('/installs/:id/upgrade', requireCapability('workspace.admin'), upgradePluginInstall);
router.delete('/installs/:id', requireCapability('workspace.admin'), uninstallPluginInstall);

router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);
```
New routes insert into this block per RESEARCH.md's Pitfall 3 / Code Examples section:
```typescript
router.get('/installs', requireCapability('program.build'), listPluginInstalls);
router.post('/installs/:id/upgrade', requireCapability('workspace.admin'), upgradePluginInstall);
router.post('/installs/:id/grant-capabilities', requireCapability('workspace.admin'), grantInstallCapabilities); // NEW
router.delete('/installs/:id', requireCapability('workspace.admin'), uninstallPluginInstall);

router.post('/author', requireCapability('program.build'), authorPlugin); // NEW — literal route, before /:id/*

router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);
```
Both `/author` and `/installs/:id/grant-capabilities` MUST be added inside the literal-routes-first block, before `router.get('/:id/versions')`/`router.post('/:id/install')`.

---

### `apps/api/src/domains/plugins/dto/plugins.dto.ts` (config/DTO, transform)

**Analog:** same file, `InstallPluginSchema` (lines 3-6)

**Full existing file:**
```typescript
import { z } from 'zod';

export const InstallPluginSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).min(0),
});

export const UpgradePluginInstallSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).optional(),
});

export type InstallPluginDto = z.infer<typeof InstallPluginSchema>;
export type UpgradePluginInstallDto = z.infer<typeof UpgradePluginInstallSchema>;
```
New `AuthorPluginSchema` mirrors this shape but with `manifest: z.object({...}).passthrough()` kept deliberately loose (Pitfall 1 — see below). `GrantCapabilitiesSchema` needs no body fields at all (RESEARCH.md: "No body needed beyond the URL param `:id`") — can be omitted entirely or `z.object({}).optional()`, matching this file's existing convention of "deliberately does NOT include a tenant_id/company_id field" (comment at lines 19-21).

**CRITICAL landmine — cross-app type boundary:** `manifest` in `AuthorPluginSchema` must be `z.record(z.string(), z.unknown())` or a loose `.passthrough()` object with only `id`/`title`/`version`/`group` checked — NEVER attempt to import `PluginBlockManifest` from `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` into this file. `apps/api` and `apps/workspaces` are separate TypeScript projects with no path alias; `plugins.types.ts`'s own comment (lines 39-42) already documents `manifest: Record<string, unknown>` as intentionally opaque JSONB on the backend.

---

### `apps/workspaces/src/lib/api/plugins.api.ts` (API client, request-response)

**Analog:** same file, `install`/`upgrade` (lines 40-44)

**Full existing excerpt:**
```typescript
const BASE = '/api/v1/plugins';

export const pluginsApi = {
  listAvailable: () => apiFetch<{ plugins: AvailablePlugin[] }>(BASE, 'GET'),
  listVersions: (pluginId: string) => apiFetch<{ versions: unknown[] }>(`${BASE}/${pluginId}/versions`, 'GET'),
  listInstalls: () => apiFetch<{ installs: InstalledPlugin[] }>(`${BASE}/installs`, 'GET'),
  install: (pluginId: string, data: { version: string; confirmed_action_kinds: string[] }) =>
    apiFetch<{ install: InstalledPlugin }>(`${BASE}/${pluginId}/install`, 'POST', data),
  upgrade: (installId: string, data: { version: string; confirmed_action_kinds?: string[] }) =>
    apiFetch<{ install: InstalledPlugin }>(`${BASE}/installs/${installId}/upgrade`, 'POST', data),
  uninstall: (installId: string) => apiFetch<void>(`${BASE}/installs/${installId}`, 'DELETE'),
};
```
New methods per RESEARCH.md's Code Examples section:
```typescript
author: (data: { pluginId: string; manifest: PluginBlockManifest }) =>
  apiFetch<{ install: InstalledPlugin }>(`${BASE}/author`, 'POST', data),
grantCapabilities: (installId: string) =>
  apiFetch<{ install: InstalledPlugin }>(`${BASE}/installs/${installId}/grant-capabilities`, 'POST'),
```
Note the file's existing comment at line 25 already anticipates this: `AvailablePlugin` "used by a future authoring UI... establishes the shape Plan 38/39 build on."

**Imports pattern** (lines 1-2, unchanged):
```typescript
import { apiFetch } from './client';
import type { PluginBlockManifest } from '../miniProgram/plugins/manifest';
```
(This is the one place `PluginBlockManifest` IS safely importable — same `apps/workspaces` app, not crossing the `apps/api` boundary.)

---

### `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` (hook, React Query mutation)

**Analog:** same file, `useInstallPlugin()`/`useUpgradePluginInstall()` (lines 28-50)

**Full excerpt:**
```typescript
const qk = ['plugins', 'installs'] as const;

export function useInstallPlugin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { pluginId: string; version: string; confirmedActionKinds: string[] }) =>
      pluginsApi.install(input.pluginId, {
        version: input.version,
        confirmed_action_kinds: input.confirmedActionKinds,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}

export function useUpgradePluginInstall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { installId: string; version: string; confirmedActionKinds?: string[] }) =>
      pluginsApi.upgrade(input.installId, {
        version: input.version,
        confirmed_action_kinds: input.confirmedActionKinds,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}
```
`useAuthorPlugin()` and `useGrantCapabilities()` follow this exact shape: `useMutation` wrapping the new `pluginsApi.author()`/`pluginsApi.grantCapabilities()` calls, `onSuccess: () => qc.invalidateQueries({ queryKey: qk })` — this single invalidation is ALL that's needed for `registry.ts`'s `hydrateInstalledPlugins()`-driven palette to eventually pick up the new install (no new hydration code required per RESEARCH.md's Architectural Responsibility Map).

---

### `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx` (NEW component, request-response)

**No single existing analog** — this is the first "generate → preview → edit-id → save" flow in the codebase. Compose from two sibling patterns:

**Pattern A — inline confirm/consent panel shape**, from `InstalledPluginsCard.tsx` (lines 44-47 for state shape, lines 170-201 for the panel JSX):
```typescript
// State shape analog (lines 44-47):
const [confirmUpgrade, setConfirmUpgrade] = useState<{
  installId: string; version: string; actionKinds: string[];
} | null>(null);
const [upgradeError, setUpgradeError] = useState<string | null>(null);
```
```jsx
{/* Panel JSX analog (lines 170-201) — amber-toned confirm box with a list +
    two buttons (confirm / cancel). AiPluginAuthoring's preview panel should
    use this same structural shape: manifest summary + editable id field +
    Regenerate/Discard/Save button row. */}
<div className="mt-3 rounded-lg border border-amber-200 ... p-3">
  <p className="text-xs font-semibold ...">...</p>
  <ul className="text-xs font-mono ... list-disc list-inside">...</ul>
  <div className="flex items-center gap-2">
    <button type="button" onClick={onConfirmUpgrade} disabled={upgrade.isPending} className="saas-button bg-primary-600 ...">
      {upgrade.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Confirm and upgrade
    </button>
    <button type="button" onClick={() => setConfirmUpgrade(null)} className="saas-button bg-slate-100 ...">Cancel</button>
  </div>
</div>
```

**Error-message helper to reuse verbatim** (`InstalledPluginsCard.tsx` lines 29-33):
```typescript
function errMsg(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return fallback;
}
```
Import `ApiError` from `@vectra/api-client` the same way.

**Pattern B — mount point / entry-point placement**, from `MiniProgramBuilder.tsx`'s "Add block" palette (D-01, lines 131-162):
```jsx
<details className="mt-2">
  <summary className="text-sm font-semibold text-primary-600 cursor-pointer list-none flex items-center gap-1 px-1">
    <Plus className="w-4 h-4" /> Add block
  </summary>
  <div className="mt-2 space-y-2">
    {/* ...group-by-BlockGroup palette rendering... */}
    {plugins.length > 0 && (
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-1">Plugins</p>
        {/* per-plugin button rows */}
      </div>
    )}
  </div>
</details>
```
Recommended (per RESEARCH.md Open Question 2): add a new button/section inside this same palette `<details>` block (e.g. next to the "Plugins" listing) that opens the `AiPluginAuthoring` modal. This keeps the entry point co-located with where the resulting block gets used, without restructuring `MiniProgramBuilder.tsx`.

**Dataset column context (D-03)** — from `runtime.tsx` (lines 104-106, 179-183):
```typescript
export function columnsOf(rows: Row[]): string[] {
  return rows[0] ? Object.keys(rows[0]) : [];
}

export function useRuntime(): RuntimeApi {
  const ctx = useContext(RuntimeContext);
  if (!ctx) throw new Error('useRuntime must be used within a RuntimeProvider');
  return ctx;
}
```
Call site inside `AiPluginAuthoring.tsx` (mounts inside `MiniProgramBuilder`'s existing `RuntimeProvider` tree):
```typescript
import { useRuntime, columnsOf } from '@/lib/miniProgram/runtime';
function useDatasetColumnContext(): string[] {
  const { result } = useRuntime();
  return columnsOf(result.rows ?? []); // confirm exact EvalResult field name before use (RESEARCH.md Assumption A1)
}
```

**Client-side validation call (D-05/D-07 unified failure path)** — call `validateManifest()` unchanged, exactly as `registry.ts::register()` already does (lines 29-31):
```typescript
const v = validateManifest(manifest);
if (!v.ok) return v.errors; // AiPluginAuthoring shows this same errors[] list to the user
```
Wrap the `JSON.parse()` step in the same failure branch per D-07 — both a parse failure and a `validateManifest()` failure route to one unified error-list UI (RESEARCH.md Pitfall 2).

**Generate call target:** `POST /api/v1/ai/complete` — see AI proxy section below.

---

### AI Completion Proxy (shared/reused, unchanged)

**Source:** `apps/api/src/domains/ai/ai.service.ts::complete()` (lines 85-111)
**Route:** `apps/api/src/domains/ai/ai.routes.ts` line 13:
```typescript
// Completions are available to any authenticated user of the company (the
// generator feature) — the key stays server-side; users never see it.
router.post('/complete', authenticateToken, completeAi);
```
**DTO:** `apps/api/src/domains/ai/dto/ai-complete.dto.ts` (full file):
```typescript
export const AiCompleteSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt is required').max(20000),
  system: z.string().trim().max(20000).optional(),
  json: z.boolean().optional(),
  maxTokens: z.number().int().positive().max(8192).optional(),
});
```
The frontend's `AiPluginAuthoring.tsx` calls this route directly (no new backend AI endpoint per D-04) — likely via a thin `apiFetch<{ text, provider, model }>('/api/v1/ai/complete', 'POST', { system, prompt, json: true })` call, or a `plugins`-domain-owned wrapper if the manifest-authoring system prompt needs server-side assembly. Either way, `aiService.complete()` itself is called unchanged — no modification to the `ai` domain.

**json:true is syntax-only, not schema-only (Pitfall 2):** `response_format: { type: 'json_object' }` (OpenAI, line 126 of `ai.service.ts`) and `responseMimeType: 'application/json'` (Gemini, line 174) apply only to those two provider branches — `completeLocal()` (lines 138-163) forwards the same `json` flag to an arbitrary OpenAI-compatible endpoint that may ignore it. Always wrap `JSON.parse()` in a try/catch that feeds the same D-05/D-07 unified failure UI.

---

## Shared Patterns

### Single-connection transaction (db.connect / BEGIN / COMMIT / ROLLBACK / finally)
**Source:** `apps/api/src/domains/plugins/plugins.service.ts::install()` lines 58-93 (also `upgrade()` lines 137-167, `uninstall()` lines 184-203)
**Apply to:** `authorAndInstall()`, `grantCapabilities()` — both new service methods
```typescript
const client = await db.connect();
try {
  await client.query('BEGIN');
  // ...repository calls on `client`...
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```

### Never-trust-client-supplied declared/confirmed action sets
**Source:** `plugins.service.ts` lines 45-49 (comment + `install()` code), reinforced by RESEARCH.md's threat table
**Apply to:** `grantCapabilities()` — must always re-derive the declared set from the stored `plugin_versions` row server-side, never accept it from `req.body`.

### AppError + asyncHandler error handling
**Source:** `apps/api/src/core/errors/AppError.ts`, `apps/api/src/core/errors/asyncHandler.ts` — used throughout `plugins.controller.ts`/`plugins.service.ts`
**Apply to:** All new controller actions (wrap in `asyncHandler`) and service methods (`throw new AppError(status, message)` for business-rule failures — 400 validation, 404 not found, 409 conflict).

### Zod DTO + `.safeParse()` + first-issue-message pattern
**Source:** `dto/plugins.dto.ts` (schemas) + `plugins.service.ts` lines 9-15 (`validationMessage()` helper) and lines 39-40 (`safeParse` call site)
**Apply to:** `AuthorPluginSchema`, `GrantCapabilitiesSchema` (if any body needed) parsing inside `authorAndInstall()`/`grantCapabilities()`.

### React Query mutation + single queryKey invalidation
**Source:** `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` lines 11, 28-38
**Apply to:** `useAuthorPlugin()`, `useGrantCapabilities()` — both invalidate the same `qk = ['plugins', 'installs']` on success; no new query key needed.

### `apiFetch<T>()` thin client, no try/catch, no class
**Source:** `apps/workspaces/src/lib/api/plugins.api.ts` (whole file)
**Apply to:** `pluginsApi.author()`, `pluginsApi.grantCapabilities()`.

### `validateManifest()` — called unchanged, client-side only
**Source:** `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` lines 116-155, called by `registry.ts::register()` lines 29-31
**Apply to:** `AiPluginAuthoring.tsx`'s post-generate validation step (D-05/AIP-01) — this is the ONE piece of logic that must NOT be reimplemented on the backend (Pitfall 1/"Don't Hand-Roll").

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx` | component | request-response (generate/preview/save) | First "AI-generate → client-validate → preview → explicit-save" UI flow in the codebase; composed from two sibling patterns (`InstalledPluginsCard.tsx`'s confirm panel + `MiniProgramBuilder.tsx`'s palette mount point) rather than one direct analog — see Pattern Assignments above for the composition. |
| New frontend pure-function test file (id auto-suffix scheme, D-13) | test | transform | No existing auto-suffix precedent anywhere in the repo (RESEARCH.md Assumption A3) — style should still follow the established `npx tsx <file>.test.ts` + plain `node:assert` convention used by `manifest.test.ts`/`actionKindsDrift.test.ts`/`durableAction.test.ts`, just with no prior logic to model the suffix algorithm itself on. |

## Metadata

**Analog search scope:** `apps/api/src/domains/plugins/`, `apps/api/src/domains/ai/`, `apps/workspaces/src/lib/api/`, `apps/workspaces/src/lib/hooks/`, `apps/workspaces/src/lib/miniProgram/`, `apps/workspaces/src/components/miniProgram/`, `apps/workspaces/src/components/settings/`
**Files scanned/read in full or targeted:** `plugins.service.ts`, `plugins.repository.ts`, `plugins.controller.ts`, `plugins.routes.ts`, `plugins.types.ts`, `dto/plugins.dto.ts`, `plugins.service.test.ts` (partial), `ai.service.ts`, `ai.routes.ts`, `dto/ai-complete.dto.ts`, `plugins.api.ts`, `usePluginInstalls.ts`, `registry.ts`, `manifest.ts`, `InstalledPluginsCard.tsx`, `MiniProgramBuilder.tsx` (partial), `runtime.tsx` (partial) — 17 files
**Pattern extraction date:** 2026-07-26
