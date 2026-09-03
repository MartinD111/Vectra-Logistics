# Phase 63: Coming Soon Surface & Market Pilot — Research

## 1. Executive Summary

Phase 63 closes Milestone v9.0 by drawing an unmistakable product boundary around Vectra's first market offer:
**`Customer input + attachments → AI discuss → AI plan → approved mini program → runtime execute → result + metrics → dashboard`**

All other modules and vertical slices (dispatching, routes, live GPS, telematics, warehouse marketplace, air/sea freight, EDI/SFTP) are clearly marked as `Coming Soon` with zero pseudo-execution paths. In parallel, the canonical flow is validated through an end-to-end automated pilot test fixture and backed by standard operating procedures for pilot onboarding, audit/recovery, and feedback collection.

---

## 2. Coming Soon UI Surface (UX-01, UX-02)

### 2.1 Sidebar Navigation (`apps/workspaces/src/components/layout/WorkspaceSidebar.tsx`)
- Current sidebar defines `ITEMS: SidebarItem[]`.
- `SidebarItem` currently supports `name`, `href`, `icon`, `module`, `external`.
- We need to add `comingSoon?: boolean` to `SidebarItem`.
- Delayed modules:
  - `My Fleet` (`/fleet`)
  - `Marketplace Intelligence` (`/marketplace`)
  - `Dispatching` (`/dispatch`)
  - `Routes` (`/routes`)
- Visual treatment:
  - Text & icon styled with subtle muted palette (`opacity-60`).
  - Small uppercase badge: `Coming Soon` (`text-[9px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-slate-700`).
  - Clicking navigates to the dedicated placeholder explaining roadmap availability rather than broken mock screens.

### 2.2 Route Guarding & Placeholder Views (`UX-02`)
- Existing prototype pages in `apps/workspaces/src/app/`:
  - `(routes)/dispatch/page.tsx` — drag-and-drop dispatching prototype.
  - `routes/page.tsx` — route catalog prototype.
  - `marketplace/page.tsx` — marketplace shipments prototype.
  - `(fleet)/management/page.tsx` — fleet vehicle management prototype.
- Requirement `UX-02` dictates: "Coming Soon funkcije nimajo navideznega ali delno delujočega execution toka."
- Solution: A reusable `ComingSoonPlaceholder.tsx` component that:
  - Displays module title and icon.
  - Explains that the capability is scheduled in future milestone releases.
  - Explicitly states: "No mock actions or partial workflows are active in this release."
  - Provides a primary action: "Back to Command Center" (`/dashboard`) and "Browse Projects" (`/projects`).

### 2.3 Mini Programs & Template Catalogue (`templates.ts`)
- `STARTERS` in `apps/workspaces/src/lib/miniProgram/templates.ts` includes active starters: `blank`, `extractor`, `generator`, `manager`.
- Adding future logistics templates (e.g. `carrier-edi`, `gps-telematics`, `route-optimizer`) tagged with `comingSoon: true` will showcase the platform's vision in the builder while disabling creation until milestone v10.0.

---

## 3. Market Pilot Architecture (PILOT-01)

### 3.1 Canonical End-to-End Pipeline
The pilot tenant exercises the entire chain built across phases 55-62:
1. **Intake & Context:** Project creation with attachments (Phase 57).
2. **AI Discuss & Plan:** Structured discovery questions & validated blueprint (Phases 58-59).
3. **Runtime Execution:** Block evaluation, human-in-the-loop approval gates, error diagnostics (Phase 60).
4. **Data Plane Persistence:** Point-in-time snapshots and quality classification (`exact`, `estimated`, `stale`, `missing`) in `project_metrics` (Phase 61).
5. **Command Center:** Summary aggregation via `GET /api/v1/dashboard/summary` with active metrics, roadblock detection, and drill-down inspector (Phase 62).

### 3.2 Automated Pilot Flow Test (`verify-pilot-flow.test.ts`)
- Script/test will execute against domain services:
  - Creates tenant and project.
  - Triggers intake/program blueprint creation.
  - Executes program run and captures run output.
  - Triggers metric recalculation.
  - Asserts dashboard summary contains expected metrics, zero spurious blockages, and exact quality semaphores.

---

## 4. Operational Documentation Suite (PILOT-02)

### 4.1 Onboarding Guide (`PILOT-ONBOARDING.md`)
- Tenant setup and workspace configuration.
- Inviting operators and customers.
- Setting up the first AI-assisted project.
- Attaching source documents (invoices, manifests, rate sheets).

### 4.2 Audit & Recovery Runbook (`PILOT-AUDIT-RECOVERY.md`)
- How to inspect `program_runs` and `activity_events` logs.
- Handling `awaiting_approval` gates.
- Diagnosing and retrying `failed` runs.
- Resolving `missing` or `stale` metrics.

### 4.3 Feedback & v10.0 Backlog (`PILOT-FEEDBACK.md`)
- Qualitative feedback questions for pilot participants.
- Quantitative tracking (time saved, run success rate, UI confusion points).
- Roadmap backlog prioritization for Milestone v10.0 (Carrier APIs, dispatch vertical slice, external ERP integration).
