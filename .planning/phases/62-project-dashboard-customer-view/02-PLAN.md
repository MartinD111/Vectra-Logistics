---
wave: 2
depends_on:
  - 01-PLAN.md
autonomous: true
requirements:
  - DASH-01
  - DASH-02
  - DASH-03
files_modified:
  - apps/workspaces/src/components/dashboard/InspectorDrawer.tsx
  - apps/workspaces/src/components/dashboard/FilterBar.tsx
  - apps/workspaces/src/components/dashboard/RoadblocksBanner.tsx
  - apps/workspaces/src/components/dashboard/MetricCardGrid.tsx
  - apps/workspaces/src/components/dashboard/ProjectSummaryGrid.tsx
  - apps/workspaces/src/components/dashboard/CustomerViewToggle.tsx
  - apps/workspaces/src/components/dashboard/OperatingModelWidgets.tsx
must_haves:
  - Components implemented using exact Tailwind classes and design specs.
  - Drill-down inspector drawer opens from right and traps focus.
  - Customer view toggle correctly persists state and conditionally renders elements.
---

# Phase 62: Project Dashboard & Customer View - Wave 2 UI Components

<task>
  <read_first>
    - apps/workspaces/src/components/MetricQualityBadge.tsx
    - apps/workspaces/src/components/projectPage/blocks/SourceCitationViewer.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dashboard/InspectorDrawer.tsx`.
    Implement a fixed right panel (`width: 480px`, full height, right slide-in transition 300ms ease-out) with backdrop `bg-black/30`.
    Include sections: 
    1. Header with Entity name and close (X) button. Screen-reader label must be "Close Inspector".
    2. Brief excerpt.
    3. Blueprint plan steps (ordered list with checkmarks).
    4. Run log timestamps (table: step, started_at, duration, status). Read the view state (`vectra-dashboard-view-mode`). If in "Customer View", strip technical stack traces from errors and show a user-friendly transparent message.
    5. Output files (download links).
    6. Source citations (reuse `SourceCitationViewer`).
    7. Metric quality semaphores (reuse `MetricQualityBadge`).
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dashboard/InspectorDrawer.tsx` contains `width: 480px`
    - `apps/workspaces/src/components/dashboard/InspectorDrawer.tsx` contains `Close Inspector`
    - `apps/workspaces/src/components/dashboard/InspectorDrawer.tsx` reads view state to strip stack traces
    - `apps/workspaces/src/components/dashboard/InspectorDrawer.tsx` imports `SourceCitationViewer`
    - `apps/workspaces/src/components/dashboard/InspectorDrawer.tsx` imports `MetricQualityBadge`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/components/dashboard/InspectorDrawer.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dashboard/FilterBar.tsx`.
    Position sticky below header with `z-10`.
    Implement preset buttons ("Roadblocks & Approvals", "My Active Projects", "Missing Data Remediation", "All Verified").
    Implement filters: Project (multi-select), Owner (multi-select), Status (`active`/`blocked`/`completed`), Quality Semaphore (`exact`/`estimated`/`stale`/`missing`), Time Period (`daily`/`weekly`/`monthly`/`total`).
    Sync filters bidirectionally with URL query params using `useSearchParams()` and `useRouter().replace()`.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dashboard/FilterBar.tsx` contains `useSearchParams`
    - `apps/workspaces/src/components/dashboard/FilterBar.tsx` contains `useRouter`
    - `apps/workspaces/src/components/dashboard/FilterBar.tsx` contains `Roadblocks & Approvals`
    - `apps/workspaces/src/components/dashboard/FilterBar.tsx` contains `Missing Data Remediation`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/components/dashboard/FilterBar.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dashboard/RoadblocksBanner.tsx`.
    If empty, show "All clear — no blockers or pending approvals." with a green checkmark.
    If items exist, show header "Action Required".
    Render items based on conditions: 
    - `status='awaiting_approval'` (Violet left border, "Approve Run" button)
    - `status='failed'` (Red left border, "Retry Run" button)
    - `qualityStatus='missing'` (Amber left border, "Resolve Issue" button)
    The "Retry Run" action must trigger a confirmation showing: "This will re-execute the failed program run. Any previous output will be superseded."
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dashboard/RoadblocksBanner.tsx` contains `Action Required`
    - `apps/workspaces/src/components/dashboard/RoadblocksBanner.tsx` contains `All clear — no blockers or pending approvals.`
    - `apps/workspaces/src/components/dashboard/RoadblocksBanner.tsx` contains `This will re-execute the failed program run`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/components/MetricQualityBadge.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dashboard/ProjectSummaryGrid.tsx`.
    Layout using `grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4`.
    Each card (`.saas-card`) contains: Project name, Progress bar, 3-4 metrics with inline `MetricQualityBadge`, Trend indicator, and a conditional "Recalculate Metrics" link styled in accent color `primary-500` if stale/missing metrics exist. This "Recalculate Metrics" link MUST be hidden when Customer View is active.
    Hover state should add `shadow-lg` and scale 1.01.
    Clicking the card opens the `InspectorDrawer`.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dashboard/ProjectSummaryGrid.tsx` contains `grid-cols-2`
    - `apps/workspaces/src/components/dashboard/ProjectSummaryGrid.tsx` contains `Recalculate Metrics`
    - `apps/workspaces/src/components/dashboard/ProjectSummaryGrid.tsx` contains `shadow-lg`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/components/MetricQualityBadge.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dashboard/MetricCardGrid.tsx`.
    Layout using `grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4`.
    Each card represents a single metric (using `KpiCard` styling).
    Display the metric name, value, inline `MetricQualityBadge`, trend indicator, and a "Recalculate" button. This "Recalculate" button MUST be hidden when Customer View is active.
    Clicking the card opens the `InspectorDrawer` for that specific metric.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dashboard/MetricCardGrid.tsx` contains `grid-cols-2`
    - `apps/workspaces/src/components/dashboard/MetricCardGrid.tsx` contains `MetricQualityBadge`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/components/dashboard/ProjectSummaryGrid.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dashboard/CustomerViewToggle.tsx`.
    Positioned in header. Implement as a segmented control: "Operator View" and "Customer View".
    Persist selection to `localStorage` under key `vectra-dashboard-view-mode`.
    Logic inside this toggle or via a hook should allow child components to read the view state.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dashboard/CustomerViewToggle.tsx` contains `Operator View`
    - `apps/workspaces/src/components/dashboard/CustomerViewToggle.tsx` contains `Customer View`
    - `apps/workspaces/src/components/dashboard/CustomerViewToggle.tsx` contains `vectra-dashboard-view-mode`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/components/dashboard/MetricCardGrid.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dashboard/OperatingModelWidgets.tsx`.
    Render conditionally based on `project.type`:
    - `'logistics'`: Render LTL load assignment summary widget
    - `'generic'`: Render Program execution queue widget
    - Default: Return null (core metrics only).
    Style the container using `.saas-card` with top-border accent.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dashboard/OperatingModelWidgets.tsx` contains `project.type === 'logistics'`
    - `apps/workspaces/src/components/dashboard/OperatingModelWidgets.tsx` contains `project.type === 'generic'`
  </acceptance_criteria>
</task>
