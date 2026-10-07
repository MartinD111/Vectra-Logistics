# Phase 1: Correctness, Persistence & AI Access Baseline - Pattern Map

**Mapped:** 2026-10-07  
**Files analyzed:** 22 existing or implied source/test files  
**Analogs found:** 22 / 22

The repository already contains substantial Phase 1 work in the named targets. Treat the implementations below as current WIP and pattern references to inspect/reconcile, not as a reason to rebuild. No source files were changed and no tests were run for this mapping.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `apps/workspaces/src/components/maps/LoadMarker.tsx` | component | render | Same component's `VehicleMarker` and `StopPinMarker` | exact |
| `apps/workspaces/src/lib/api/tendering.api.ts` | utility / API types | request-response | `LoadTenderRecord` and `ControlTowerFunnelData` types in this file | exact |
| `apps/workspaces/src/components/dispatch/control-tower/ControlTower.test.ts` | test | transform | Same test's typed `ControlTowerFunnelData` fixture | exact |
| `apps/workspaces/src/components/dispatch/control-tower/TenderDetailDrawer.tsx` | component | request-response | `TenderDetailDrawer` query hooks and state | exact |
| `apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts` | test | transform | `manifest.test.ts` / same smoke test | exact |
| `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` | model / utility | transform | `IMPLEMENTED_DURABLE_ACTION_KINDS` | exact |
| `apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.ts` | utility | transform | `buildAuthoringSystemPrompt()` | exact |
| `apps/api/src/domains/ai/ai.routes.ts` | route | request-response | Same router's GET/POST config pair | exact |
| `apps/api/src/domains/ai/ai.controller.ts` | controller | request-response | `getAiConfig` / `saveAiConfig` | exact |
| `apps/api/src/domains/ai/ai.service.ts` | service | CRUD / request-response | `getConfig`, `saveConfig`, and `toPublic` | exact |
| `apps/api/src/domains/ai/ai.routes.test.ts` | test | request-response | Same integration-style route regression test | exact |
| `apps/api/src/domains/ai/ai.service.cloud-unchanged.test.ts` | test | request-response | Existing Node test + repository mock pattern in this file | exact |
| `apps/workspaces/src/lib/api/ai.api.ts` | API module / types | request-response | `aiApi` methods and `AiConfigPublic` | exact |
| `apps/workspaces/src/lib/hooks/useAi.ts` | hook | request-response | `useAiConfig` and `useAiComplete` | exact |
| `apps/workspaces/src/app/projects/[id]/pages/[pageId]/page.tsx` | component | request-response / event-driven | `ProjectPageSession` and its `SaveQueue` | exact |
| `apps/workspaces/src/lib/projectPage/saveQueue.ts` | utility | event-driven / request-response | `SaveQueue<T>` and `serializeSaveGroup` | exact |
| `apps/workspaces/src/lib/projectPage/saveQueue.test.ts` | test | event-driven | Same file's deferred-promise queue tests | exact |
| `apps/workspaces/src/lib/hooks/useProjectPages.ts` | hook | request-response | `useUpdateProjectPage` mutation/cache callbacks | exact |
| `apps/api/src/domains/projects/projects.service.ts` | service | CRUD | `createPage`, `updatePage`, `assertPageParent` | exact |
| `apps/api/src/domains/projects/projects.repository.ts` | repository | CRUD | `findPageForCompany`, `updatePage` | exact |
| `apps/api/src/domains/projects/projects.page-parent.test.ts` | test | CRUD | Same service test's `node:test` repository mocks | exact |
| `apps/workspaces/src/lib/hooks/useProjects.ts` | hook | request-response | `useProjectActivity` query | exact |

## Pattern Assignments

### Hook order in `LoadMarker.tsx` (component, render)

**Analog:** The two marker components in the target file itself.

`VehicleMarker` calculates its memoized Leaflet icon before the invalid-position return. `StopPinMarker` follows the same order for coordinates. Keep hooks unconditional and put coordinate guards after hooks; include every interpolated dependency in each memo dependency list.

```tsx
// apps/workspaces/src/components/maps/LoadMarker.tsx:68-71, 110-116
const customVehicleIcon = useMemo(() => {
  const isExcessiveIdle = Boolean(is_idling && (idle_duration_min ?? 0) >= 15);
  const borderColor = isExcessiveIdle ? '#f59e0b' : statusColor;
  // ...build Leaflet icon...
}, [statusColor, isMoving, ringPulse, fuel_pct, rpm, is_idling, idle_duration_min]);

if (!position || !Number.isFinite(position.lat) || !Number.isFinite(position.lng)) return null;
return <Marker position={[position.lat, position.lng]} icon={customVehicleIcon}>...</Marker>;
```

`StopPinMarker` repeats that hook-then-guard pattern at lines 340-355. The `TenderDetailDrawer` demonstrates another relevant ordering constraint: query hooks are called before `if (!isOpen || !load) return null` at [TenderDetailDrawer.tsx:48-53].

### Tender lifecycle and funnel fixture (types + test, transform)

**Analogs:** `LoadTenderRecord` and `ControlTowerFunnelData` in `tendering.api.ts`; the plain Node assert fixture in `ControlTower.test.ts`.

Keep persisted tender lifecycle values separate from funnel stages. `LoadTenderRecord.status` is the lifecycle union; `spot_market` is a distinct `ControlTowerFunnelData.stages` bucket. In tests, import the authoritative interface and give the funnel fixture all stage keys rather than extending the tender status type.

```ts
// apps/workspaces/src/lib/api/tendering.api.ts:39-49, 83-95
export interface ControlTowerFunnelData {
  stages: {
    pending_review: TenderStageLoad[];
    queued: TenderStageLoad[];
    active: TenderStageLoad[];
    spot_market: TenderStageLoad[];
    booked: TenderStageLoad[];
    exhausted: TenderStageLoad[];
  };
  metrics: ControlTowerMetrics;
}
export interface LoadTenderRecord {
  // ...
  status: 'offered' | 'accepted' | 'rejected' | 'expired' | 'withdrawn' | 'cancelled';
```

```ts
// apps/workspaces/src/components/dispatch/control-tower/ControlTower.test.ts:1-2, 117-123
import assert from 'node:assert';
import type { TenderStageLoad, ControlTowerFunnelData } from '../../../lib/api/tendering.api';
const mockFunnel: ControlTowerFunnelData = {
  stages: {
    spot_market: [],
    pending_review: [
```

### AI action vocabulary (test + manifest, transform)

**Analogs:** `aiGenerator.test.ts`, `manifest.ts`, and `aiGenerator.ts` themselves.

Import `IMPLEMENTED_DURABLE_ACTION_KINDS` as the test oracle. Scan prompt tokens, compare the set exactly, and retain explicit representative-token assertions; the exact-set comparison catches unknown additions. The prompt builder should derive its vocabulary from the same manifest export, not a second literal list.

```ts
// apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts:5-23
import assert from 'node:assert';
import { buildAuthoringSystemPrompt } from './aiGenerator';
import { IMPLEMENTED_DURABLE_ACTION_KINDS } from './manifest';
const actionTokens = prompt.match(/action\.[a-zA-Z]+(?:\.[a-zA-Z]+)*/g) ?? [];
const uniqueTokens = new Set(actionTokens);
assert.deepStrictEqual(uniqueTokens, new Set(IMPLEMENTED_DURABLE_ACTION_KINDS),
  'prompt should not contain any hallucinated extra "action."-prefixed token');
```

The canonical set is declared at [manifest.ts:90-99]; `aiGenerator.ts:16, 28-30` imports and serializes it into the prompt. `actionKindsDrift.test.ts:38-54` is a useful cross-app backend/manifest drift check, while the requested generator test verifies the prompt contract directly.

### AI config routes, service, frontend, and tests (request-response)

**Analogs:** Existing AI domain files are direct exemplars; no parallel route or capability model is needed.

Keep auth at the route, tenant extraction in the controller, schema/business rules in the service, and DB access in the repository. GET is authenticated and company-scoped; POST adds the admin role. `toPublic()` is the response allowlist: expose capability/config metadata and `hasApiKey`, never `api_key_enc` or a raw row. Cloud completion remains proxied; local completion remains browser-direct.

```ts
// apps/api/src/domains/ai/ai.routes.ts:7-13
router.get('/config', authenticateToken, getAiConfig);
router.post('/config', authenticateToken, requireRole(['admin']), saveAiConfig);
router.post('/complete', authenticateToken, completeAi);
```

```ts
// apps/api/src/domains/ai/ai.controller.ts:7-20
const requireCompany = (req: AuthRequest): string => {
  const companyId = req.user?.company_id;
  if (!companyId) throw new AppError(403, 'No company associated');
  return companyId;
};
export const getAiConfig = asyncHandler(async (req, res) => {
  const companyId = requireCompany(req);
  res.status(200).json(await aiService.getConfig(companyId));
});
```

```ts
// apps/api/src/domains/ai/ai.service.ts:20-36
function toPublic(row: AiConfigRow | null): AiConfigPublic {
  if (!row) return { provider: 'openai', model: null, hasApiKey: false,
    localEndpoint: null, localModel: null, updatedAt: null };
  return { provider: row.provider, model: row.model, hasApiKey: !!row.api_key_enc,
    localEndpoint: row.local_endpoint, localModel: row.local_model, updatedAt: row.updated_at };
}
async getConfig(companyId: string): Promise<AiConfigPublic> {
  return toPublic(await aiRepository.findByCompany(companyId));
}
```

Use `ai.routes.test.ts:8-46` for HTTP-level auth/role/tenant/redaction checks: it mounts the real router in Express, signs a dispatcher JWT, asserts 401/403/200 outcomes, asserts exact public keys and checks that the encrypted value is absent. Use `ai.service.cloud-unchanged.test.ts:1-15, 30-49` for process-level mode setup, `node:test` mocks, and unchanged cloud behavior assertions. On the frontend, `ai.api.ts:7-15, 50-58` defines the safe public shape and endpoint wrappers; `useAi.ts:16-25, 41-90` scopes the capability query by session identity and centralizes cloud-vs-local dispatch.

### Project-page autosave (component, queue, hook, tests; event-driven/request-response)

**Analogs:** `SaveQueue`, its focused test suite, and `ProjectPageSession` are the implementation-specific references already present in the worktree.

The page session is keyed by project/page/session identity. Initialize the draft from the post-drain cache snapshot inside an effect, enqueue both config and header patches through one queue, and centralize mutation/cache behavior in `useUpdateProjectPage`. Keep unmount flush best-effort and expose retryable error state; only the newest acknowledged revision can be marked saved.

```tsx
// apps/workspaces/src/app/projects/[id]/pages/[pageId]/page.tsx:27-35, 78-90
const identity = sessionIdentity(user);
return <ProjectPageSession key={`${projectId}:${pageId}:${identity}`} ... />;
useEffect(() => {
  if (!page || seeded) return;
  let cancelled = false;
  void waitForSaveGroup(pageId).then(() => {
    const current = queryClient.getQueryData<ProjectPage>(projectPageQueryKeys.page(pageId, identity)) ?? pageRef.current;
    if (cancelled || !current) return;
    setConfig(isPageConfig(current.config) ? current.config : emptyPageConfig());
    setSeeded(true);
  });
  return () => { cancelled = true; };
}, [page, pageId, identity, queryClient, seeded]);
```

```ts
// apps/workspaces/src/lib/projectPage/saveQueue.ts:25-37, 44-79
export class SaveQueue<T extends object> {
  private pending: T | null = null;
  private running: Promise<void> | null = null;
  private state: SaveState = { revision: 0, savedRevision: 0, status: 'idle' };
  // enqueue increments revision; drain serializes; failure merges failed fields
  // back with newer pending fields and publishes error without advancing savedRevision.
}
```

`saveQueue.test.ts:12-50, 66-85` provides the deferred-promise pattern for stale Saved suppression, coalescing, failed-field retention/retry, and same-page remount serialization. `useProjectPages.ts:10-15, 38-45, 60-78` is the query-key and cache-mutation pattern. The UI status/error/retry states are at `page.tsx:146-167`.

### Parent-page tenant/project validation (service, repository, test; CRUD)

**Analogs:** `projects.service.ts` page methods and `projects.repository.ts::findPageForCompany`; the dedicated service test is direct.

Validate after Zod parsing and before repository writes. Resolve a candidate parent by company-scoped lookup; reject absent, other-tenant, or other-project rows with a non-disclosing 404, and reject self-parent with 400. Preserve explicit `null` to unparent.

```ts
// apps/api/src/domains/projects/projects.service.ts:205-214, 354-360
if (parsed.data.parent_page_id) {
  if (parsed.data.parent_page_id === id) throw new AppError(400, 'A page cannot be its own parent');
  await this.assertPageParent(parsed.data.parent_page_id, companyId, existing.project_id);
}
const updated = await projectsRepository.updatePage(id, existing.project_id, parsed.data);
// assertPageParent: require parent.company_id === companyId and parent.project_id === projectId.
```

```ts
// apps/api/src/domains/projects/projects.repository.ts:375-381
async findPageForCompany(id: string, companyId: string): Promise<ProjectPage | null> {
  const { rows } = await db.query<ProjectPage>(
    `SELECT * FROM project_pages WHERE id = $1 AND company_id = $2`, [id, companyId],
  );
  return rows[0] ?? null;
}
```

The test pattern at `projects.page-parent.test.ts:1-8, 23-60` uses Node's native runner, restores mocks in `afterEach`, stubs repository calls, and verifies rejected writes do not call insert/update. It covers inaccessible/cross-tenant/cross-project, self-parent, valid same-project parent, and explicit-null unparenting.

### Activity cache identity (hook, request-response)

**Analog:** `useProjectActivity()` itself at `apps/workspaces/src/lib/hooks/useProjects.ts:24-45`.

Include every response-shaping argument in the query key. Current query function forwards `{ limit }`, and the key appends the same `limit`; preserve this so 20- and 100-row consumers cannot share cached data.

```ts
// apps/workspaces/src/lib/hooks/useProjects.ts:37-45
export function useProjectActivity(id: string, limit = 20) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk.activity(id), limit],
    queryFn: () => projectsApi.listActivity(id, { limit }),
    enabled: !!user?.company_id && !!id,
  });
}
```

## Shared Patterns

### Auth, tenant boundaries, and public response shaping

**Sources:** `ai.routes.ts:7-13`, `ai.controller.ts:7-20`, `ai.service.ts:20-36`, `projects.service.ts:354-360`. Keep route guards distinct from company scoping; services enforce ownership before mutation; response mapping explicitly selects public properties.

### Validation and errors

**Sources:** `projects.service.ts:189-214` and `ai.service.ts:39-42`. Parse untrusted bodies with Zod `safeParse`; report the first issue using `AppError(400, ...)`; use 404 for scoped resources that are missing or outside the caller's scope.

### Tests

**Sources:** `ai.routes.test.ts:1-8`, `projects.page-parent.test.ts:1-8`, `saveQueue.test.ts:1-12`, and `ControlTower.test.ts:1-4`. Use the repository's native Node test/assert patterns, typed fixtures, deferred promises for races, and repository method mocks restored after tests. Web smoke tests are plain Node/tsx scripts; do not introduce a new test framework for these regressions.

## No Analog Found

None. Every in-scope behavior has a concrete WIP implementation or direct local test pattern.

## Metadata

**Analog search scope:** `apps/workspaces/src/{components,lib,app}` and `apps/api/src/domains/{ai,projects}`.  
**Files scanned:** Phase context/research targets plus nearby type, controller, hook, and test implementations.  
**Pattern extraction date:** 2026-10-07
