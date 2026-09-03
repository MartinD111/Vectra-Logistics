---
wave: 1
depends_on: []
autonomous: true
requirements:
  - DASH-01
  - DASH-02
  - DASH-03
files_modified:
  - apps/api/src/domains/dashboard/dashboard.controller.ts
  - apps/api/src/domains/dashboard/dashboard.service.ts
  - apps/workspaces/src/lib/api/dashboard.api.ts
  - apps/workspaces/src/lib/hooks/useDashboard.ts
must_haves:
  - Dashboard summary endpoint aggregates data for all projects.
  - Endpoint returns blockages, latest metrics, and run stats.
  - Frontend hooks and API client match the new endpoint.
---

# Phase 62: Project Dashboard & Customer View - Wave 1 API

<task>
  <read_first>
    - apps/api/src/domains/projects/projects.controller.ts
    - apps/api/src/domains/projects/projects.service.ts
  </read_first>
  <action>
    Create `apps/api/src/domains/dashboard/dashboard.controller.ts` and `apps/api/src/domains/dashboard/dashboard.service.ts`.
    Implement `GET /api/v1/dashboard/summary` in the controller.
    The endpoint must accept query parameters for filtering: `projects` (array), `owners` (array), `status` (string), `qualityStatus` (string), and `timePeriod` (string).
    The service method `getDashboardSummary` should process these query parameters to filter and return an array of objects containing project info, latest metrics, run stats, and blockages.
    Blockages should be aggregated by finding program runs with `status='awaiting_approval'` or `status='failed'`, and metrics with `qualityStatus='missing'`.
    Ensure the controller is registered in the relevant module (e.g., `dashboard.module.ts` or `app.module.ts`).
  </action>
  <acceptance_criteria>
    - `apps/api/src/domains/dashboard/dashboard.controller.ts` contains `GET /api/v1/dashboard/summary`
    - `apps/api/src/domains/dashboard/dashboard.controller.ts` extracts query parameters like `projects` and `timePeriod`
    - `apps/api/src/domains/dashboard/dashboard.service.ts` contains `getDashboardSummary`
    - `apps/api/src/domains/dashboard/dashboard.service.ts` contains `status='awaiting_approval'`
    - `apps/api/src/domains/dashboard/dashboard.service.ts` contains `status='failed'`
    - `apps/api/src/domains/dashboard/dashboard.service.ts` contains `qualityStatus='missing'`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/lib/api/projects.api.ts
    - apps/workspaces/src/lib/hooks/useProjects.ts
  </read_first>
  <action>
    Create `apps/workspaces/src/lib/api/dashboard.api.ts`.
    Implement `getDashboardSummary(filters)` which calls `GET /api/v1/dashboard/summary` and passes the filter parameters as a query string.
    Create `apps/workspaces/src/lib/hooks/useDashboard.ts`.
    Implement `useDashboardSummary(filters)` which uses TanStack React Query to call `getDashboardSummary(filters)` with query key `['dashboard', 'summary', filters]`.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/lib/api/dashboard.api.ts` contains `getDashboardSummary`
    - `apps/workspaces/src/lib/hooks/useDashboard.ts` contains `useDashboardSummary`
    - `apps/workspaces/src/lib/hooks/useDashboard.ts` contains `['dashboard', 'summary', filters]`
  </acceptance_criteria>
</task>
