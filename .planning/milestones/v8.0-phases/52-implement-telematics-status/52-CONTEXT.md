# Phase 52: Implement Telematics Status - Context

**Gathered:** 2026-08-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Implementation of driver status visibility and manual stop status overrides (EXEC-01, EXEC-02), closing gaps from missing Phase 46.

</domain>

<decisions>
## Implementation Decisions

### Driver Status Snapshot (EXEC-01)
- **D-01:** Maintain driver status strictly within the telematics service snapshot endpoint (`GET /api/v1/fleet/telematics`), reflecting driver states (`dispatched`, `arrived`, `loaded`, `in_transit`, `delivered`) and truck positions without duplicating state into extra standalone schemas.

### Manual Stop Status Override UI (EXEC-02)
- **D-02:** Provide inline status override actions on Stop Collection records (in collection board/table views and stop detail drawers). Dispatchers can explicitly set stop statuses (e.g., mark as `arrived`, `loaded`, `in_transit`, `delivered`) with a clear visual badge indicating a manual override.

### Override Persistence & Webhook Interaction
- **D-03:** Persist `manual_override` flags and overridden status values directly within PostgreSQL `collection_records` props JSONB. Webhook handlers for Samsara/Geotab check this persisted state so dispatcher manual overrides survive server restarts and take precedence over automated geofence updates.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core System & Domain References
- `.planning/PROJECT.md` — Overall CRM rework and Logistics OS vision
- `.planning/ROADMAP.md` — Phase 52 (EXEC-01, EXEC-02)
- `.planning/REQUIREMENTS.md` — EXEC-01 (driver status visibility) and EXEC-02 (manual stop status override)
- `apps/api/src/domains/fleet/telematics.service.ts` — Existing telematics service and snapshot engine
- `apps/api/src/domains/connectors/webhooks/index.ts` — Samsara/Geotab webhook ingestion & manual override checks
- `apps/api/src/domains/records/records.repository.ts` — Collection records storage for stops and loads

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/domains/fleet/telematics.service.ts`: Snapshot service returning vehicle positions, trip status, driver names, and route ETAs.
- `apps/api/src/domains/connectors/webhooks/index.ts`: Geofence webhook handler emitting `load.location.updated` socket events.
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx`: Frontend telematics widget.
- `apps/workspaces/src/components/views/`: Collection views (table/board) for managing stop/load records.

### Established Patterns
- Record props stored as JSONB in `collection_records`.
- Socket.io broadcasts to company room `company:${companyId}` for live UI updates.

### Integration Points
- Backend: `telematics.service.ts` & `connectors/webhooks/index.ts`
- Frontend: Collection views and Fleet Telematics block in `apps/workspaces/src`

</code_context>

<specifics>
## Specific Ideas

- Dispatchers should see a visual indicator (badge or tag) when a stop status has been manually overridden vs. automatically updated by telematics.
- Webhook events will check the stop record's `manual_override` prop in DB before updating status automatically.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 52-implement-telematics-status*
*Context gathered: 2026-08-12*
