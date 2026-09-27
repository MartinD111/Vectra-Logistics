# Phase 77: Interactive Consolidation Hub & Route Preview in Dispatch - Context

**Gathered:** 2026-09-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Dedicated dispatch UI with capacity gauges, profit margins, and Leaflet route detour previews, enabling multi-shipment consolidation.
</domain>

<decisions>
## Implementation Decisions

### Layout & UX Flow
- **D-01:** Right-side Drawer (Slides over the board, keeps context but saves space)

### Interactive Map Preview
- **D-02:** Overlay on Main Dispatch Map (Reuses existing map, keeps all data centralized)

### Capacity Utilization Visuals
- **D-03:** Horizontal Progress Bars (Compact, fits easily in list items/cards)

### Bundle Review & Editing
- **D-04:** Inline Drag-and-Drop within the Drawer (Seamless flow, keeps user in the Hub)

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

No external specs — requirements fully captured in decisions above.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/workspaces/src/components/dispatch`: Existing dispatch board and map components can be extended for the Consolidation Hub drawer and map overlays.
- `apps/workspaces/src/components/maps`: Existing map infrastructure to reuse for the interactive preview.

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

*Phase: 77-interactive-consolidation-hub-route-preview-in-dispatch*
*Context gathered: 2026-09-27*
