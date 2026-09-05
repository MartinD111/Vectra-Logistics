# Phase 64: Logistics Core Records & Load Builder - Context

**Gathered:** 2026-09-03  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Establishing Shipments, Loads, and Stops as first-class entities in `collection_records`, supporting complete lifecycle states (`draft`, `assigned`, `dispatched`, `in_transit`, `delivered`, `completed`, `cancelled`) and providing an operational Load Builder interface for stop sequencing, reordering, and manual status overrides.
</domain>

<decisions>
## Implementation Decisions

### Entity & Collection Architecture
- **D-01:** Reuse `data_collections` and `collection_records` tables without creating bespoke redundant database tables, adhering to established architecture in `milestones/v8.0-phases/43-logistics-core-models`.
- **D-02:** Seed and guarantee complete schema property definitions for `Shipments`, `Loads`, and `Stops` across all companies via idempotent migration `062_logistics_core_lifecycle.sql`.
- **D-03:** Support relations: `Loads.shipments` (relation to Shipments), `Loads.stops` (relation to Stops), `Loads.carrier` (relation to Carriers), `Loads.driver` (relation to Drivers), `Shipments.load` (relation to Loads), `Stops.load` (relation to Loads).

### Lifecycle States
- **D-04:** Shipments & Loads lifecycle states: `draft` → `assigned` → `dispatched` → `in_transit` → `delivered` → `completed` (or `cancelled`).
- **D-05:** Stop states: `pending` → `arrived` → `departed` → `completed`.
- **D-06:** Manual status override: When a dispatcher manually overrides a stop's status in the UI, flag `manual_override: true` and record the override timestamp.

### Load Builder UI & Dispatch Workspace
- **D-07:** Replace `ComingSoonPlaceholder` on `/dispatch` with the operational Dispatch Workspace featuring tabbed views for Loads and Shipments, quick filtering, and a slide-over `LoadBuilderDrawer`.
- **D-08:** Stop sequence reordering: interactive sequence editor allowing dispatchers to move stops up/down, update sequence indexes, and persist immediately.
</decisions>

<canonical_refs>
## Canonical References

- `.planning/PROJECT.md` — Core value and Milestone v10.0 definition.
- `.planning/REQUIREMENTS.md` — Scoped requirements (DISPATCH-01, DISPATCH-02).
- `.planning/ROADMAP.md` — Phase 64 roadmap and success criteria.
- `database/migrations/036_logistics_collections.sql` & `038_phase_50_carrier_driver_relations.sql` — Earlier logistics collections migrations.
- `apps/workspaces/src/lib/hooks/useRecords.ts` & `apps/workspaces/src/lib/api/records.api.ts` — Shared records client.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `recordsRepository`: Complete repository for querying and mutating `data_collections` and `collection_records`.
- `invoicingService.assertCreditOk`: Prepared credit check method to be leveraged in Phase 65.
- `apps/workspaces/src/components/common/`: Shared UI components (Button, Input, Drawer, Modal, Breadcrumbs).

### Established Patterns
- Express domain routes with `asyncHandler`, `requireCompany`, and Zod schema validations.
- React Query hooks (`useQuery`, `useMutation`) with query key factories.
</code_context>

<specifics>
## Specific Requirements

1. Migration `062_logistics_core_lifecycle.sql` ensures:
   - `Shipments` has select options: `draft`, `assigned`, `dispatched`, `in_transit`, `delivered`, `completed`, `cancelled`.
   - `Loads` has select options: `draft`, `assigned`, `dispatched`, `in_transit`, `delivered`, `completed`, `cancelled`.
   - `Stops` has select options: `pending`, `arrived`, `departed`, `completed`, plus `sequence_index` (number) and `manual_override` (boolean).
2. Backend dispatch service / helpers for stop reordering and status updates.
3. Functional `/dispatch` UI with Load Builder drawer and Stop Sequencing editor.
</specifics>
