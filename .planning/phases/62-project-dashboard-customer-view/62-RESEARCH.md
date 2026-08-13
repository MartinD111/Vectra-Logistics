# Phase 62: Project Dashboard & Customer View — Research

## 1. Existing Dashboard Surface

**Current global dashboard** (`apps/workspaces/src/app/(workspace)/dashboard/page.tsx`):
- Shipment-centric KPI cards (active shipments, fleet utilisation, pending actions, est. revenue)
- Recent shipments table
- Uses `marketplaceApi.getShipments()` and `fleetApi.getVehicles()` — entirely logistics domain
- No project/program/metric awareness at all
- **This page needs to be reworked into a project command center**

**Current project detail page** (`apps/workspaces/src/app/projects/[id]/page.tsx`):
- Three tabs: `overview | dashboard | pages`
- Overview tab: KPI cards (Programs count, Total events, Last 7d events), program listing
- Dashboard tab: Renders the default `ProjectPage` via `PageView` component
- Pages tab: CRUD for project pages
- Uses `useProject`, `useProjectStats`, `usePrograms`, `useProjectPages` hooks
- **Overview tab has basic stats but no metrics integration, no blockage alerts, no customer view**

## 2. Backend API Surface

### Projects Domain (`apps/api/src/domains/projects/`)
- `GET /api/v1/projects` — list all projects (returns `ProjectWithCounts`)
- `GET /api/v1/projects/:id` — single project
- `GET /api/v1/projects/:id/stats` — event-spine stats (`program_count`, `total_events`, `events_last_7d`, `by_verb`)
- `GET /api/v1/projects/:id/activity` — activity events
- `GET /api/v1/projects/:projectId/runs` — list program runs
- `POST /api/v1/projects/:projectId/metrics` — create project metric (legacy/simple)

### Metrics Domain (`apps/api/src/domains/metrics/`)
- `GET /api/v1/projects/:projectId/metrics` — typed project metrics (Phase 61)
- `GET /api/v1/projects/:projectId/metrics/history` — snapshots
- `POST /api/v1/projects/:projectId/metrics/recalculate` — trigger recalc
- `POST /api/v1/projects/:projectId/metrics/reported` — save reported metric

**Missing API endpoints needed for dashboard:**
- Cross-project dashboard summary (all projects + their metrics in one call)
- Project blockages/actions aggregation
- Program run summary per project (success rate, recent failures)

### Types Already Available
- `ProjectMetricRow/Public` in `metrics.types.ts` — full metric contract with quality semaphore
- `CoreOperationalMetrics` — `totalRuns`, `successRatePct`, `failureRatePct`, `avgDurationMs`, `humanApprovalsCount`, `retryCount`, `delayCount`
- `ProgramRun` in `projects.types.ts` — run status including `awaiting_approval`
- `Project.type` — `'generic' | 'logistics' | 'ltl'` — used for operating model template widgets
- `Project.status` / `Project.owner_id` — for filter bar

## 3. Frontend Hooks & Components

### Existing hooks
- `useProjects()` — lists projects
- `useProject(id)` — single project
- `useProjectStats(id)` — event spine stats
- `useProjectMetrics(projectId)` — Phase 61 metrics with socket invalidation
- `useRecalculateMetrics(projectId)` — trigger recalc mutation
- `usePrograms(projectId?)` — programs listing

### Existing components to reuse
- `MetricQualityBadge` — 4-state semaphore badge (exact/estimated/stale/missing)
- `ProgramResultViewer` — step logs and output inspection
- `ProgramRunnerModal` — run execution UI
- `SourceCitationViewer` — citation and proof viewer
- `PageView` — renders block-based project pages
- `Breadcrumbs` — navigation breadcrumbs
- `KpiCard` pattern — in current dashboard (can be extracted)

### Query key factories
- `qkMetrics.projectMetrics(projectId)` — `['projects', projectId, 'metrics']`
- Projects qk: `['projects']`, `['projects', id]`, `['projects', id, 'stats']`

## 4. Navigation & Routing

**Sidebar** (`WorkspaceSidebar.tsx`):
- Dashboard always visible at `/dashboard`
- No module gate for dashboard — always on
- Projects accessible via folder tree (left sidebar)

**Phase 62 routing plan:**
- `/dashboard` — rework into project command center (cross-project overview)
- `/projects/[id]` — add Overview tab with metrics integration (project-level command center)
- No new routes needed; both surfaces are tab-based within existing pages

## 5. Key Integration Points

### Real-time
- Socket.io `project:metrics:updated` event already wired in `useProjectMetrics` hook
- Can add `project:run:status` event for run completion notifications

### Filter & URL Sync
- Next.js `useSearchParams()` + `useRouter().replace()` for bidirectional URL filter sync
- Pattern already used in projects list page with `?new=1` query param

### Slide-over Inspector
- No existing slide-over/drawer component in the codebase
- Will need a new `InspectorDrawer` component (right panel overlay)
- Should use `createPortal` and `framer-motion` or CSS transitions for animation

### Customer View Toggle
- Can be stored as local `useState` or persisted in `localStorage`
- Affects which data fields are shown, not the API calls themselves

## 6. Gap Analysis — What Needs Building

### Backend (New API endpoints)
1. **Dashboard summary endpoint** — `GET /api/v1/dashboard/summary` — returns all projects with latest metrics, run stats, and blockages in one payload
2. **Blockages aggregation** — runs with `status='awaiting_approval'` or `status='failed'`, metrics with `qualityStatus='missing'`

### Frontend (New components)
1. **CommandCenterDashboard** — replaces current dashboard page content
2. **FilterBar** — sticky multi-criteria filter (project, owner, status, quality, period)
3. **RoadblocksBar** — action-required banner with resolution buttons
4. **MetricCardGrid** — project metric cards with quality badges and trend indicators
5. **InspectorDrawer** — right slide-over panel for drill-down
6. **CustomerViewToggle** — operator/customer mode switch
7. **OperatingModelWidgets** — template-specific sub-panels by project type
8. **ProjectCommandCenter** — per-project Overview tab with metrics integration

### Frontend (Hooks)
1. **useDashboardSummary** — fetches cross-project dashboard data
2. **useProjectBlockages** — aggregates blockages for a project

## 7. Validation Architecture

### Structural Verification
- All new components render without console errors
- TypeScript compilation passes
- API endpoints return expected shapes

### Functional Verification
- Filter bar correctly updates URL params and re-fetches data
- MetricQualityBadge renders correctly for all 4 states
- InspectorDrawer opens/closes with correct content
- Customer view toggle hides internal fields
- Recalculate button triggers mutation and invalidates cache
- Socket.io events trigger real-time metric updates

### Data Integrity
- No hardcoded statistics — all values from API
- Metric quality semaphore reflects backend `qualityStatus`
- Blockages reflect actual `awaiting_approval` and `failed` run statuses

## RESEARCH COMPLETE
