# Phase 89: Geofencing & Autonomous Stop Progression - Context

**Gathered:** 2026-09-28
**Status:** Ready for planning

<domain>
## Phase Boundary
Delivering geofencing and autonomous load state progression for Milestone v14.0. Correlates Phase 88's live telemetry (CAN-bus + GPS) with route stops and yard locations. Triggers out-of-corridor alerts, yard entry/exit notifications, and manages autonomous (or driver-assisted) "Arrived" and "Departed" load state transitions based on geofence proximity, speed thresholds, time windows, and tachometer states.
</domain>

<decisions>
## Implementation Decisions

### 1. Yard & Stop Geofence Definition (GEO-01)
- **D-01: Circular Geofences:** Instead of complex polygons or requiring 2D yard models, geofences will be defined as a simple circular radius (default 500m) around `logistics_locations` (or whatever table stores the lat/lon of the stops). This ensures compatibility with random unloading locations like ports or arbitrary company storages.

### 2. Planned Route Corridor (GEO-02)
- **D-02: Straight-Line Buffer:** The route corridor is defined dynamically as a straight line between the origin and destination (or next stop) with a wide spatial buffer (e.g., 20km). If the truck's GPS deviates beyond this buffer, an out-of-corridor alert is triggered. This avoids the cost and complexity of a full routing engine API while effectively catching major deviations.

### 3. Arrival/Departure Conditions & Driver PWA (GEO-03, GEO-04)
- **D-03: Time-Window + Tachometer Triggers:**
  - **Arrived:** Speed < 2 km/h for 3 consecutive minutes while inside the destination geofence.
  - **Departed:** Speed > 15 km/h for 1 minute while outside the geofence.
- **D-04: Driver Confirmation & Auto-Approve:**
  - When the telematics thresholds are met, the system flags the stop as "Likely Arrived" (or "Likely Departed").
  - The driver is prompted to confirm the transition via the Driver PWA.
  - If the driver forgets or does not interact, the system will auto-confirm the transition after a configurable timeout (e.g., 30 minutes, based on tenant settings).
  - **Tachometer Integration:** The transition logic will also listen to tachometer states. For example, if the tachometer switches to "Other Work" or "Rest" while inside the geofence, it reinforces the arrival confidence.

### 4. Load State Integration
- **D-05: Event-Driven Mutation:** The telematics service will emit internal domain events (e.g., `telematics.geofence.entered`). The dispatch/load service listens to these events, correlates them with active dispatched loads for that vehicle, and mutates the load state (into the "Suggested" or "Confirmed" states as per D-04) automatically.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing:**

### Project & Requirements
- `.planning/PROJECT.md` — Core vision and system constraints.
- `.planning/REQUIREMENTS.md` — GEO-01, GEO-02, GEO-03, GEO-04 specifications.
- `.planning/ROADMAP.md` — Phase 89 goals and success criteria.

### Prior Phase Foundation
- `.planning/phases/88-live-dispatch-telemetry-vitals/88-CONTEXT.md` — Telemetry vitals and streaming foundation.
- `apps/api/src/domains/fleet/telematics.types.ts` — Vehicle telemetry schemas and states.
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` — Where GPS coordinates and tachometer data stream in.
- `apps/api/src/domains/fleet/exceptions.service.ts` — For out-of-corridor alerts.

### Locations & Projects
- `apps/api/src/domains/ltl/ltl.types.ts` — Route stops and engine routes.
- `database/migrations/062_logistics_core_lifecycle.sql` (or similar) — Load state machine schemas.
</canonical_refs>

<code_context>
## Existing Code Insights
- The system already ingests `lat`, `lng`, and `speed_kmh` via the telemetry pipeline (Phase 87/88).
- CAN-bus payloads can include tachometer states (Work, Drive, Rest), which will be mapped to enhance the arrival logic.
- Redis is currently used for tracking idle duration (`telemetry:idle:...`), which can be adapted to track "time spent < 2km/h inside geofence" using keys like `telemetry:geofence_dwell:{vehicleId}`.
</code_context>

<deferred>
## Deferred Ideas
- Exact routing paths via Mapbox/OSRM (sticking to straight-line buffers for now).
- Polygonal drawing UI for yard management (sticking to radius).
</deferred>
