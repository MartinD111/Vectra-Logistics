# Phase 62: Project Dashboard & Customer View - Context

**Gathered:** 2026-08-30
**Status:** Ready for planning

<domain>
## Phase Boundary

Uporabniku dati en pregleden command center za projekte, programe in rezultate. Povezati status projektov, izvajanje programov, kakovost metrik (iz Phase 61 data plane), dokazila (brief, plan, run logs, output artifacts) ter akcijske naslednje korake v prilagojene in filtrirane poglede za operaterje in stranke.
</domain>

<decisions>
## Implementation Decisions

### Layout & Surface Structure
- **D-01:** Globalni vs. Projektni Dashboard: Globalni `/dashboard` prikazuje le agregat podatkov čez vse projekte, medtem ko ima posamezni projektni pogled (Overview tab) več podrobnosti.
- **D-02:** Vizualna hierarhija: Na samem projektu si sledijo: najprej glavne metrike (Metric Cards), nato status in izvajanje programov, na koncu pa nedavna dokazila (artifacts).
- **D-03:** High-Priority Top Banner for Blockages: Na vrhu je enoten opozorilni seznam (banner) za blokade (čakanje na odobritev, napake). To je najbolj opazen element.

### Proof & Artifact Navigation
- **D-04:** Slide-over Inspector Drawer: Ob kliku na posamezno blokado (ali napako/odobritev) se odpre 'Slide-over Inspector', s čimer ohranimo kontekst dashboarda in omogočimo hitro reševanje.
- **D-05:** Full Verification Chain Depth: Proof inspector displays brief excerpts, blueprint plan steps, run log timestamps, output files/attachments, source citations, and metric quality semaphores for auditability.

### Filter Bar & Saved Presets
- **D-06:** Comprehensive Multi-Criteria Filter Bar: Globalni dashboard bo imel vse ključne filtre za MVP: Project, Owner, Status, Metric Quality in Time Period.
- **D-07:** Persistence Filtrov: Izbrani filtri se obdržijo ob ponovnem obisku (URL/local persistence).

### Project-Type Tailoring & Customer View
- **D-08:** Operating Model Template Widgets: Core metrics & status layout is shared across all projects, with domain-tailored widget sub-panels loaded automatically based on project operating template.
- **D-09:** Customer View: "Customer View" je strogo "read-only" pogled (samo pregled metrik in končnih rezultatov).
- **D-10:** Prikaz napak v Customer View: Vse napake pri izvajanju programov se prikažejo transparentno (stranka vidi, kaj je šlo narobe), le brez tehničnih stack traceov.

### the agent's Discretion
- Component CSS layout spacing, specific animation transitions for slide-over drawer, and precise React Query key structures for dashboard widgets are left to planner/developer discretion.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core Requirements & Operating Model
- `.planning/PROJECT.md` — Product vision and operating model core definitions.
- `.planning/REQUIREMENTS.md` — Phase 62 requirements (DASH-01, DASH-02, DASH-03).
- `.planning/ROADMAP.md` — Milestone v9.0 phase breakdown and success criteria.
- `.planning/phases/55-product-direction-project-operating-model/55-CONTEXT.md` — Project operating model & terminology decisions.
- `.planning/phases/60-gsd-execute-skill-program-runtime/60-CONTEXT.md` — ProgramRun & ProgramResult execution entities and logs.
- `.planning/phases/61-statistics-metrics-data-plane/61-CONTEXT.md` — Statistics & Metrics Data Plane, `project_metrics` table schema.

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
