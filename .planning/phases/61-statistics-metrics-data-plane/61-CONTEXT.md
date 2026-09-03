# Phase 61: Statistics & Metrics Data Plane - Context

**Gathered:** 2026-08-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Zagotoviti, da vsak projekt in program dosledno beleži napredek, rezultate, kakovost in napake ter da dashboard in razlaga rezultatov ne prikazujeta ročnih ali demo številk, ampak verificirane podatke iz dejanskih projektnih in programskih dogodkov (`Project`, `Program`, `ProgramRun`, `ProgramResult`, `Metric`).

</domain>

<decisions>
## Implementation Decisions

### Metric Schema & Persistence Model
- **D-01:** Dedicated `project_metrics` SQL table with typed domain API endpoints + read-adapter sync to Records views for custom grid displays.
- **D-02:** Standardized Metric Metadata Contract: Every metric includes `metricId`, `projectId`, `programId`, `name`, `value`, `unit`, `source` (`'calculated'` | `'reported'` | `'estimated'` | `'missing'`), `qualityStatus` (`'exact'` | `'estimated'` | `'stale'` | `'missing'`), `owner` (`userId` or `'system'`), `period` (`'daily'` | `'weekly'` | `'monthly'` | `'total'`), and `updatedAt`.

### Aggregation & Computation Engine
- **D-03:** Dual-mode computation engine: Event-driven updates triggered automatically on `program:run:completed` and `program:run:failed` events (via Socket.io/Outbox event bus) + an explicit manual recalculation API endpoint (`POST /api/v1/projects/:id/metrics/recalculate`).
- **D-04:** Historical trend preservation: Dedicated `project_metric_snapshots` SQL table capturing point-in-time values on every program run completion and at defined period boundaries (`daily`/`weekly`/`monthly`) to power time-series charts.

### Data Quality Classification & Missing Data Handling
- **D-05:** 4-State Quality Semaphore: Tag every metric with visual/API quality status:
  - `exact` — verified from completed, automated program run results.
  - `estimated` — calculated from partial/extrapolated data.
  - `stale` — metric period is outdated.
  - `missing` — no run or reported data available yet.
- **D-06:** Explicit Missing State with Fallback Remediation: Return `source: 'missing'`, `qualityStatus: 'missing'`, `value: null`, alongside actionable UI remediation hints (e.g., "Run Program X to generate this metric").

### Operational Audit & Execution Metrics Suite
- **D-07:** Core Operational Metrics Suite automatically tracked across all projects and programs: Total Runs, Success Rate %, Failure Rate %, Average Duration (ms), Human Approvals Count, Retry Count, and Execution Delays.
- **D-08:** Real-time WebSockets integration: Emit `project:metrics:updated` events via Socket.io to project rooms whenever run completions or recalculations update project statistics.

### the agent's Discretion
- Database collection naming, Redis caching TTLs for read queries, and exact chart payload aggregation helper routines are left to planner/developer discretion.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core Requirements & Product Model
- `.planning/PROJECT.md` — Product vision and operating model core definitions.
- `.planning/REQUIREMENTS.md` — Phase 61 requirements (STAT-01, STAT-02, STAT-03).
- `.planning/ROADMAP.md` — Milestone v9.0 phase breakdown and success criteria.
- `.planning/phases/55-product-direction-project-operating-model/55-CONTEXT.md` — Project operating model & terminology decisions.
- `.planning/phases/60-gsd-execute-skill-program-runtime/60-CONTEXT.md` — Upstream ProgramRun & ProgramResult entities and execution logs.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/domains/kpi/`: KPI calculation and evaluation patterns (`kpi.service.ts`, `kpi.repository.ts`, `kpi.types.ts`).
- `apps/api/src/core/events/outbox.ts` & `activityLog.ts`: Event publishing and activity log storage.
- `apps/api/src/core/realtime/bus.ts`: Socket.io WebSocket event dispatcher for live updates.
- `apps/workspaces/src/lib/api/records.api.ts`: DB API client for saving and querying Records collections.
- `apps/workspaces/src/lib/miniProgram/runtime.tsx`: Mini Program execution runtime emitting run state and steps.

### Established Patterns
- Express domain routes and services under `apps/api/src/domains/`.
- React Query hooks under `apps/workspaces/src/lib/hooks/` with query key factories.

### Integration Points
- Backend: `apps/api/src/domains/kpi/` or new `apps/api/src/domains/metrics/` domain router.
- Frontend: `apps/workspaces/src/lib/api/metrics.api.ts` and `apps/workspaces/src/lib/hooks/useMetrics.ts`.

</code_context>

<specifics>
## Specific Ideas

- Metric Semaphore Component: Color-coded UI badge displaying quality status (`exact` = green, `estimated` = blue, `stale` = amber, `missing` = gray with link to launch program).
- Recalculate Button: Trigger on-demand recalculation with spinning loader and instant cache invalidation.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed strictly within phase scope.

</deferred>

---

*Phase: 61-statistics-metrics-data-plane*
*Context gathered: 2026-08-13*
