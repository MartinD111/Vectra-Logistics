# Phase 50: Implement Carrier & Driver Dispatching - Context

**Gathered:** 2026-08-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Carrier/driver assignment and load stop sequence management (creation and reordering) for existing loads.

</domain>

<decisions>
## Implementation Decisions

### Assignment Structure
- **D-01:** Relation properties to separate Carrier and Driver collection records (More robust, aligns with Phase 43 decision for Shipments)

### Stop Sequence Modeling
- **D-02:** Separate Stop collection records (Allows standard views, relations to loads, and individual stop statuses)

### Reordering UI
- **D-03:** Standard collection view drag-and-drop (Reuses existing v4 Workspace Records UI, consistent with the rest of the app)

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core System & Domain References
- `.planning/PROJECT.md` — Core definitions of records and views, and v8.0 objectives
- `.planning/ROADMAP.md` — Phase 50 (close Phase 44 gaps for CORE-03, CORE-04)
- `.planning/REQUIREMENTS.md` — CORE-03 (assign carriers/drivers), CORE-04 (sequence of stops)
- `.planning/phases/43-logistics-core-models/43-CONTEXT.md` — Prior decisions on strict schema properties, explicit relations, and standard collection UI

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/workspaces/src/components/views/board/BoardView.tsx` (and `TableView.tsx`): Existing v4 workspace records UI components supporting drag-and-drop ordering

### Established Patterns
- Relation properties using array of record IDs (from Phase 43 Shipments decision)
- All load data resides entirely within strict schema properties (no rich canvas)

### Integration Points
- Backend: Schema definitions via SQL migrations for `data_collections`
- Frontend: Generic `collection-view` components

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 50-implement-carrier-driver-dispatching*
*Context gathered: 2026-08-12*
