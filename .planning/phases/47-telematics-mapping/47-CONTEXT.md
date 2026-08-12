# Phase 47: Telematics & Mapping - Context

**Gathered:** 2026-08-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Real-time map views and automated arrival via Samsara/Geotab webhooks. Map component renders active loads and current known stop positions using Leaflet. Webhooks update stop arrival/departure status automatically.
</domain>

<decisions>
## Implementation Decisions

### Map Scope
- Filtered to current workspace/project (consistent with Workspace Records)

### Geofence Logic
- Webhook provides explicit geofence entry/exit events (simpler backend, relies on provider)

### Source of Truth
- Manual override wins (dispatcher judgement overrides potentially stale/glitchy GPS)

### Map Interactions
- Small popup tooltip with quick info (driver, status, ETA) + link to record detail page

### the agent's Discretion
- Loading skeleton design for the map
- Map marker colors/icons based on status
- Exact layout of the popup tooltip

</decisions>

<specifics>
## Specific Ideas

- Ensure empty states are handled gracefully if there is missing GPS data.
- React-leaflet is already in the stack and should be reused.

</specifics>

<canonical_refs>
## Canonical References

### Roadmap
- `.planning/ROADMAP.md` — Phase 47 Success Criteria and Requirements (EXEC-03, EXEC-04)
- `.planning/PROJECT.md` — Core definitions of records and views, and v7.0 webhook connectors.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- Leaflet and React-leaflet libraries are already in the stack (Marketplace, Workspaces).
- Webhook handling endpoints and generic connector lifecycle exist from v7.0 Phase 41.

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 47-telematics-mapping*
*Context gathered: 2026-08-12*
