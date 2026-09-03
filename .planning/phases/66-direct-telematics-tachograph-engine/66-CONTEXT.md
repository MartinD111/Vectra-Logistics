# Phase 66: Direct Telematics & Tachograph Engine - Context

**Gathered:** 2026-09-03  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Ingesting live vehicle telematics from Samsara and Geotab feeds with polling fallback (TELEM-01), automatically triggering stop arrival and departure events on load stop records from geofence events (TELEM-02), and calculating real-time AETR / EC 561-2006 driver tachograph driving-hour compliance with warnings and violations (TELEM-03). Full interactive Leaflet fleet map is deferred to Phase 67.
</domain>

<decisions>
## Implementation Decisions

### Telematics Ingestion & Connection Handling (TELEM-01)
- **D-01:** Dual-mode telematics ingestion:
  - **Push Webhooks:** Low-latency geofence entry/exit and GPS ping ingestion via `POST /api/v1/connectors/webhooks/:provider` (supporting Samsara and Geotab webhook payloads).
  - **Polling Worker Fallback:** Scheduled BullMQ worker (`apps/api/src/workers/telematics.worker.ts`) polling active vehicle coordinates for connected tenants lacking push webhooks.
  - **Zero-Config Demo Mode:** When no valid provider credentials exist in the `connections` table, serve deterministic synthetic vehicle coordinates and telemetry (`telematicsService.getSnapshot`) so the fleet workspace functions out-of-the-box.
- **D-02:** Decrypt provider credentials using the standard `secretBox` envelope (`extractApiKey`), extracting provider API keys/tokens safely without leaking credentials in logs.

### Geofence Events & Stop Status Synchronization (TELEM-02)
- **D-03:** Geofence arrival and departure synchronization:
  - When a webhook or polling fix reports a vehicle entering a geofence corresponding to an assigned stop, update that stop's status in `collection_records` from `pending` to `arrived` and record `actual_arrival` timestamp.
  - When a geofence exit is received, transition stop status to `departed` (or `delivered` if destination) and record `actual_departure` timestamp.
  - Advance load state (e.g., to `in_transit` or `delivered`) when milestone stops are triggered.
- **D-04:** **Manual Override Precedence:** As established in Phase 52, manual dispatcher stop overrides (`props.manual_override === true` in `collection_records`) strictly take precedence. Webhook handlers and background workers must inspect this flag before mutating stop statuses.
- **D-05:** Emit real-time WebSocket events (`load.location.updated` and `stop.status.updated`) to room `company:${companyId}` so dispatcher views update immediately without full page reloads.

### AETR / EC 561-2006 Tachograph Compliance Engine (TELEM-03)
- **D-06:** Compliance calculation logic based on EU Regulation EC 561-2006:
  - **Continuous Driving Limit:** 4.5 hours (270 minutes). Mandatory 45-minute break required upon reaching limit.
  - **Daily Driving Limit:** 9 hours (540 minutes).
  - **Weekly Driving Limit:** 56 hours (3,360 minutes).
  - **Warning Threshold:** Within 30 minutes of continuous or daily driving limits (`remaining <= 30 min`).
  - **Status States:**
    - `ok`: Driving time within limits with > 30 minutes remaining.
    - `warning`: Remaining continuous or daily driving time <= 30 minutes.
    - `violation`: Continuous driving > 270 min, daily > 540 min, or weekly > 3360 min.
- **D-07:** Calculate and expose tachograph metrics per driver/vehicle:
  - `continuous_drive_min`, `daily_drive_min`, `weekly_drive_min`
  - `remaining_continuous_min`, `remaining_daily_min`
  - `next_rest`: `'break_45min'` vs `'daily_rest'`
  - `status`: `'ok'` | `'warning'` | `'violation'`
- **D-08:** Expose AETR metrics on both `GET /api/v1/fleet/telematics` and dispatch load assignment endpoints so dispatchers can check driver hours before assigning new loads.

### the agent's Discretion
- Exact polling interval in `telematics.worker.ts` (60 seconds recommended).
- Color accents for UI warning/violation status badges (`emerald-500` for OK, `amber-500` for Warning, `rose-500` for Violation).
- Fallback geofence radius calculation when external geofence ID is omitted (e.g., 200-meter proximity buffer around stop latitude/longitude).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project & Requirements
- `.planning/PROJECT.md` — Core value and architecture constraints.
- `.planning/REQUIREMENTS.md` — TELEM-01, TELEM-02, and TELEM-03 specifications.
- `.planning/ROADMAP.md` — Phase 66 goals and success criteria.

### Prior Phase Context
- `.planning/phases/64-logistics-core-records-load-builder/64-CONTEXT.md` — Shipment, load, and stop record schemas in `collection_records`.
- `.planning/phases/65-credit-risk-semaphore-dispatch-guard/65-CONTEXT.md` — Load assignment guard and dispatch workflows.
- `.planning/milestones/v8.0-phases/52-implement-telematics-status/52-CONTEXT.md` — Manual override precedence and driver status snapshot model.

### Telematics & Connectors
- `apps/api/src/domains/fleet/telematics.service.ts` — Existing telematics service, AETR calculations, and demo fleet generator.
- `apps/api/src/domains/connectors/webhooks/index.ts` — Webhook handler and `manual_override` check.
- `apps/api/src/domains/connectors/webhooks/samsara.ts` — Samsara payload validation and normalization.
- `apps/api/src/domains/connectors/webhooks/geotab.ts` — Geotab payload validation and normalization.
- `apps/api/src/workers/telematics.worker.ts` — BullMQ background worker for periodic telematics sync.
- `apps/api/src/domains/records/records.repository.ts` — Collection records persistence for loads and stops.

### Frontend UI & Dispatch
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx` — Telematics widget with trip statuses and AETR pills.
- `apps/workspaces/src/components/dispatch/LoadBuilderDrawer.tsx` — Dispatch load builder where driver AETR compliance is surfaced.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `telematicsService.getSnapshot()`: Produces `TelematicsSnapshot` with driver names, trip status, lat/lng positions, and AETR compliance objects.
- `aetrFor()` helper in `telematics.service.ts`: Implements EC 561-2006 limits (270 min continuous, 540 min daily, 3360 min weekly).
- `validateAndParseSamsara` & `validateAndParseGeotab`: Normalized geofence event parsers.
- `recordsRepository`: Querying and updating load and stop records in PostgreSQL.
- `emitToRoom` in `apps/api/src/core/realtime/bus.ts`: Real-time WebSocket broadcasting.

### Established Patterns
- Webhook signature authentication via headers (`x-samsara-signature`, etc.).
- Credential decryption via `extractApiKey()` using `decryptSecret()`.
- Stop and load data stored in `collection_records` with structured JSONB props.
- Socket rooms keyed on `company:${companyId}`.

### Integration Points
- Backend: `telematics.service.ts`, `connectors/webhooks/index.ts`, `telematics.worker.ts`.
- Frontend: `FleetTelematicsBlock.tsx` and dispatch assignment views in `apps/workspaces/src`.

</code_context>

<specifics>
## Specific Ideas

- When a driver is near their 4.5h continuous driving limit (<= 30 min left), dispatcher should see an amber warning pill indicating mandatory 45-min break is approaching.
- If a stop was manually marked as completed or arrived by the dispatcher, subsequent GPS fixes must not revert the status to in-transit or pending.
- Geofence arrival updates should automatically register the arrival timestamp without requiring manual dispatcher data entry.

</specifics>

<deferred>
## Deferred Ideas

- Interactive Leaflet fleet map with corridor progression and real-time markers — Phase 67 (TELEM-04).
- Carrier EDI exchange engines (EDI 204, 990, 214, 210) — Phases 68–70.
- Outbox event spine integration for dispatch lifecycle events — Phase 71 (DISPATCH-04, EXEC-01).

</deferred>

---

*Phase: 66-direct-telematics-tachograph-engine*  
*Context gathered: 2026-09-03*
