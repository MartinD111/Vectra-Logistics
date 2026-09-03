---
wave: 3
depends_on:
  - 02-PLAN.md
autonomous: true
requirements:
  - DASH-01
  - DASH-02
  - DASH-03
files_modified:
  - apps/workspaces/src/app/(workspace)/dashboard/page.tsx
  - apps/workspaces/src/app/projects/[id]/page.tsx
must_haves:
  - Global dashboard integrates CommandCenterDashboard components and drops logistics-centric queries.
  - Project Overview tab renders ProjectCommandCenter with scoped components.
---

# Phase 62: Project Dashboard & Customer View - Wave 3 Pages Integration

<task>
  <read_first>
    - apps/workspaces/src/app/(workspace)/dashboard/page.tsx
  </read_first>
  <action>
    Update `apps/workspaces/src/app/(workspace)/dashboard/page.tsx`.
    Replace existing shipment-centric KPI cards (`marketplaceApi.getShipments`, `fleetApi.getVehicles`).
    Implement the `CommandCenterDashboard` layout:
    - Header: "Command Center" title + System Online indicator + `<CustomerViewToggle />`
    - `<FilterBar />` (sticky)
    - `<RoadblocksBanner />`
    - `<ProjectSummaryGrid />`
    - Render `<InspectorDrawer />` appropriately.
    Ensure page integrates with `useDashboardSummary`.
    If "Customer View" is active, conditionally hide `RoadblocksBanner`.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` imports `CustomerViewToggle`
    - `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` imports `FilterBar`
    - `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` imports `RoadblocksBanner`
    - `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` imports `ProjectSummaryGrid`
    - `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` imports `InspectorDrawer`
    - `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` contains `Command Center`
    - `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` does NOT contain `marketplaceApi.getShipments`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/app/projects/[id]/page.tsx
  </read_first>
  <action>
    Update `apps/workspaces/src/app/projects/[id]/page.tsx`.
    Modify the existing Overview tab to render a `ProjectCommandCenter` view.
    Integrate `<RoadblocksBanner />` (scoped to this project), `<MetricCardGrid />` (all metrics for this project), `<OperatingModelWidgets project={project} />`, and `<InspectorDrawer />`.
    Keep the existing tab structure (`overview | dashboard | pages`) but enhance the `overview` tab content.
    If "Customer View" is active, conditionally hide `RoadblocksBanner`.
    Ensure `<CustomerViewToggle />` is rendered in the project page header.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/app/projects/[id]/page.tsx` imports `OperatingModelWidgets`
    - `apps/workspaces/src/app/projects/[id]/page.tsx` imports `MetricCardGrid`
    - `apps/workspaces/src/app/projects/[id]/page.tsx` imports `RoadblocksBanner`
    - `apps/workspaces/src/app/projects/[id]/page.tsx` imports `CustomerViewToggle`
  </acceptance_criteria>
</task>
