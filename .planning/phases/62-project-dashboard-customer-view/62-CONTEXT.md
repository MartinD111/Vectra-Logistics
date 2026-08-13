# Phase 62: Project Dashboard & Customer View - Context

**Gathered:** 2026-08-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Uporabniku dati en pregleden command center za projekte, programe in rezultate. Povezati status projektov, izvajanje programov, kakovost metrik (iz Phase 61 data plane), dokazila (brief, plan, run logs, output artifacts) ter akcijske naslednje korake v prilagojene in filtrirane poglede za operaterje in stranke.

</domain>

<decisions>
## Implementation Decisions

### Layout & Surface Structure
- **D-01:** Dual-Surface Placement: Command center UI available both as the primary Command Center tab on global `/dashboard` (cross-project overview) and as an Overview tab inside `/projects/[id]` pages.
- **D-02:** High-Priority Top Banner for Blockages: Dedicated "Action Required / Roadblocks" banner section displaying pending human approvals, failed program runs, over-limit credit risks, and missing metric remediation alerts with direct one-click resolution buttons.
- **D-03:** Metric Cards Grid: Structured metric cards featuring progress bar %, 4-state Quality Badges (`exact`/`estimated`/`stale`/`missing` from Phase 61), trend indicators, and recalculate triggers.

### Proof & Artifact Navigation
- **D-04:** Slide-over Inspector Drawer: Clicking any result, metric, program run, or proof document opens a right slide-over inspector panel showing step logs, proof documents, and source citations without navigating away from dashboard context.
- **D-05:** Full Verification Chain Depth: Proof inspector displays brief excerpts, blueprint plan steps, run log timestamps, output files/attachments, source citations, and metric quality semaphores for auditability.

### Filter Bar & Saved Presets
- **D-06:** Comprehensive Multi-Criteria Filter Bar: Top sticky filter toolbar supporting multi-select filters by Project, Owner, Project Status (`active`/`blocked`/`completed`), Metric Quality Semaphore (`exact`/`estimated`/`stale`/`missing`), and Time Period (`daily`/`weekly`/`monthly`/`total`).
- **D-07:** URL Query Param Sync & Quick Presets: Filter selections sync bidirectionally with URL search parameters for shareable deep links, accompanied by quick preset buttons ('Roadblocks & Approvals', 'My Active Projects', 'Missing Data Remediation', 'All Verified').

### Project-Type Tailoring & Customer View
- **D-08:** Operating Model Template Widgets: Core metrics & status layout is shared across all projects, with domain-tailored widget sub-panels loaded automatically based on project operating template (e.g., LTL load assignment radar for logistics, program execution queue for AI automation, document intake pipeline for intake projects).
- **D-09:** Executive / Customer View Toggle: Header mode toggle switching between Full Operator Mode (raw execution logs, worker retries, internal IDs) and Clean Customer View (polished high-level milestones, verified metrics, brief/plan status, proof document downloads).

### the agent's Discretion
- Component CSS layout spacing, specific animation transitions for slide-over drawer, and precise React Query key structures for dashboard widgets are left to planner/developer discretion.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core Requirements & Operating Model
- `.planning/PROJECT.md` — Product vision and operating model core definitions.
- `.planning/REQUIREMENTS.md` — Phase 62 requirements (DASH-01, DASH-02, DASH-03, DASH-04).
- `.planning/ROADMAP.md` — Milestone v9.0 phase breakdown and success criteria.
- `.planning/phases/55-product-direction-project-operating-model/55-CONTEXT.md` — Project operating model & terminology decisions.
- `.planning/phases/60-gsd-execute-skill-program-runtime/60-CONTEXT.md` — ProgramRun & ProgramResult execution entities and logs.
- `.planning/phases/61-statistics-metrics-data-plane/61-CONTEXT.md` — Statistics & Metrics Data Plane, `project_metrics` table schema, and 4-state Metric Quality Semaphore.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` & `DashboardTab.tsx`: Workspace dashboard page and tab structure.
- `apps/workspaces/src/app/projects/[id]/page.tsx`: Individual project page view.
- `apps/workspaces/src/components/MetricQualityBadge.tsx`: 4-state visual semaphore for metrics quality (`exact`, `estimated`, `stale`, `missing`).
- `apps/workspaces/src/components/miniProgram/ProgramResultViewer.tsx` & `ProgramRunnerModal.tsx`: Step logs and output file inspection components.
- `apps/workspaces/src/components/projectPage/blocks/OmniDocsBlock.tsx` & `SourceCitationViewer.tsx`: Citation and proof document viewers.

### Established Patterns
- Next.js App Router sub-components under `apps/workspaces/src/app/` and `apps/workspaces/src/components/`.
- TanStack React Query hooks with query key factories under `apps/workspaces/src/lib/hooks/`.
- REST API client under `apps/workspaces/src/lib/api/`.

### Integration Points
- Backend API: `apps/api/src/domains/projects/`, `apps/api/src/domains/programs/`, `apps/api/src/domains/kpi/`.
- Frontend API client & hooks: `apps/workspaces/src/lib/api/projects.api.ts`, `apps/workspaces/src/lib/hooks/useProjects.ts`, `useMetrics.ts`.

</code_context>

<specifics>
## Specific Ideas

- Roadblocks Banner: Highlight pending approvals and missing data with instant action triggers.
- Slide-over Inspector Drawer: Show execution logs, proof files, and citations in a slide-over panel.
- Customer View Toggle: Hide internal system logs/worker retry stats for external client presentations.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed strictly within phase scope.

</deferred>

---

*Phase: 62-project-dashboard-customer-view*
*Context gathered: 2026-08-13*
