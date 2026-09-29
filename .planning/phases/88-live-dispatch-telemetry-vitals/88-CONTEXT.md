# Phase 88: Live Dispatch Telemetry & Vitals - Context

**Gathered:** 2026-09-28  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Delivering real-time dispatch map telemetry and vehicle vitals visualization for Milestone v14.0 (Direct Fleet IoT & CAN-bus Telematics). Building upon the Phase 87 ingress foundation, this phase equips dispatchers with live visibility into fuel levels, instantaneous consumption rates, engine RPM, and idling status, with proactive alerts when vehicles idle beyond allowable operational thresholds (TELE-01, TELE-02, TELE-03, ETA-02).

Subsequent phases build on this live telemetry layer:
- Phase 89: Geofencing & autonomous stop progression (GEO-01 to GEO-04)
- Phase 90: Driver safety scorecards and DTC engine diagnostics (SAFE-01 to SAFE-03, DIAG-01 to DIAG-03)
- Phase 91: Compliance alerts and dynamic ETA recalculation (ING-02, ING-03, ETA-01)
- Phase 92: Mini Program builder data source & trigger integration (TELE-04, PROG-01 to PROG-03)
</domain>

<decisions>
## Implementation Decisions

### 1. Live Dispatch Map Vitals Display (TELE-01, TELE-02, ETA-02)
- **D-01: Dual Display Architecture**:
  - **Marker Level**: Enhance `VehicleMarker` on the dispatch Leaflet map with a compact vitals pill/badge displaying current Fuel % (color-coded: green > 35%, amber 15-35%, red < 15%) and an RPM indicator badge.
  - **Popup Level**: Expand the vehicle click popup with a dedicated "Live Vitals" section showing:
    - Fuel Gauge: percentage, current fuel rate (L/h), and estimated fuel remaining.
    - Engine Vitals: live RPM gauge/counter, coolant temperature (°C), and odometer.
    - Idle Status: active idle state indicator with duration (e.g. "Idling: 18m").
- **D-02: Enhanced Vehicle Telemetry Schema**:
  - Extend `TelematicsVehicle` in both frontend (`fleet.api.ts`) and backend (`telematics.types.ts`, `telematics.service.ts`) to include:
    - `fuel_pct`: number | null
    - `fuel_rate_lh`: number | null
    - `rpm`: number | null
    - `coolant_temp_c`: number | null
    - `is_idling`: boolean
    - `idle_duration_min`: number
    - `odometer_km`: number | null

### 2. Excessive Engine Idling Detection & Dispatch Alerting (TELE-03)
- **D-03: Ingress-Driven Idle Duration Tracking**:
  - Track continuous idle start timestamps in Redis at key `telemetry:idle:{companyId}:{vehicleId}`.
  - When incoming telemetry indicates `is_idling = true` (speed = 0 km/h and RPM > 400 or ignition on), track elapsed idle minutes. If `speed > 0` or engine off, clear the idle key.
- **D-04: Real-time Alert & Exception Emission**:
  - Configurable threshold (default: 15 minutes continuous idling).
  - Once elapsed idle time crosses the threshold:
    - Emit `telematics.idle.alert` over Socket.io to `company:${companyId}`.
    - Create a `fleet_exceptions` record of kind `engine_fault` / operational delay (`severity: 'warning'`) so it appears in the dispatcher's Exception Radar.
    - Render a pulsing amber warning ring/badge on the vehicle map marker indicating `IDLE > 15m`.

### 3. Real-Time Telematics Streaming & State Synchronization (TELE-01, TELE-02)
- **D-05: Real-Time Socket Stream to TanStack Query Sync**:
  - The API emits `telematics.ping.received` on each valid ingestion ping.
  - In `LiveTrackingMap.tsx` and custom hooks (`useTelematics`), listen for `telematics.ping.received` events.
  - Smoothly update local vehicle marker positions and vitals without triggering full-page rerenders or map flickering.
  - Synchronize updates into the TanStack Query cache (`['telematics']`) so Dispatch, Fleet Management, and Control Tower views remain consistent across tabs.

### 4. Dynamic Synthetic CAN-bus Vitals Simulation
- **D-06: Realistic CAN-bus Demo Simulation**:
  - Extend `telematics.service.ts` demo generator so that in demo mode (no live Teltonika/Ruptela devices connected):
    - Moving vehicles calculate RPM dynamically based on road speed (e.g., idle: 650–750 rpm; moving: 1100–1650 rpm).
    - Fuel consumption rate correlates with speed and engine load (e.g., 26–34 L/100km or 18–32 L/h).
    - At least one demo truck simulates an excessive idling state (> 15 min) to demonstrate the alert radar and visual semaphore.

### the agent's Discretion
- Exact CSS micro-styling and badge iconography for the marker vitals pill.
- Redis key structure and expiration policy for idle tracker entries.
- Smoothing throttle interval (e.g., 1000ms) to ensure 60fps Leaflet marker movement under high ping volume.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing:**

### Project & Requirements
- `.planning/PROJECT.md` — Core vision and system constraints.
- `.planning/REQUIREMENTS.md` — TELE-01, TELE-02, TELE-03, ETA-02 specifications.
- `.planning/ROADMAP.md` — Phase 88 goals and success criteria.

### Prior Phase Foundation
- `.planning/phases/87-telemetry-ingress-foundation/87-SUMMARY.md` — Ingress pipeline, codecs, and database schema.
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` — Live ingestion handler and Socket.io emitter.
- `apps/api/src/domains/fleet/telematics-ingress.repository.ts` — Vitals cache and DB updates.
- `apps/api/src/domains/fleet/telematics.types.ts` — Existing telemetry interfaces.

### Map & Frontend Components
- `apps/workspaces/src/components/maps/LiveTrackingMap.tsx` — Active dispatch tracking map.
- `apps/workspaces/src/components/maps/LoadMarker.tsx` — `VehicleMarker` and popup rendering.
- `apps/workspaces/src/lib/api/fleet.api.ts` — Frontend `TelematicsVehicle` type and client API.
- `apps/workspaces/src/lib/hooks/useFleet.ts` — React Query `useTelematics` hook.

### Alerting & Exceptions
- `apps/api/src/domains/fleet/exceptions.service.ts` — Fleet exception radar and room broadcasting.
- `apps/api/src/domains/notifications/notifications.service.ts` — Dispatcher notification service.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `VehicleMarker` in `LoadMarker.tsx`: Custom HTML DivIcon rendering vehicle plate, motion ping, and Leaflet popup.
- `emitToRoom` in `apps/api/src/core/realtime/bus.ts`: Socket.io event delivery to `company:${companyId}`.
- `useSocketEvent` from `@vectra/data`: Standardized hook for subscribing to WebSocket events in Next.js components.
- `exceptionsService.create()` in `apps/api/src/domains/fleet/exceptions.service.ts`: Records persistent operational alerts.

### Established Patterns
- Client-side Leaflet dynamic import with `ssr: false`.
- Deterministic synthetic PRNG (`mulberry32`) for demo fleets in `telematics.service.ts`.
- React Query cache updating via `queryClient.setQueryData`.

### Integration Points
- Backend:
  - `apps/api/src/domains/fleet/telematics-ingress.service.ts`: Idle state detection logic during ingestion.
  - `apps/api/src/domains/fleet/telematics.service.ts`: Return real vitals from Redis snapshot or synthetic CAN-bus values.
- Frontend:
  - `apps/workspaces/src/components/maps/LoadMarker.tsx`: Render fuel & RPM badge and expanded vitals in popup.
  - `apps/workspaces/src/components/maps/LiveTrackingMap.tsx`: Subscribe to `telematics.ping.received` and `telematics.idle.alert`.
  - `apps/workspaces/src/lib/api/fleet.api.ts` & `apps/api/src/domains/fleet/telematics.types.ts`: Synchronize vehicle schema.

</code_context>

<specifics>
## Specific Ideas

- The `VehicleMarker` DivIcon should feature a clean, compact vitals pill attached below or beside the circular truck icon (e.g. `[⛽ 78% · 1250 RPM]`).
- When a vehicle is in an active idle state, the vitals pill or marker border should shift to amber, and if idle exceeds 15 minutes, animate an amber pulse with text `[IDLE 18m]`.
- Inside the marker popup, introduce a dedicated "CAN-bus Vitals" tab/card showing a fuel gauge bar, current consumption rate (e.g. `2.8 L/h` when idling or `29.4 L/100km` when cruising), RPM tachometer bar, and coolant temp.
- Unit tests should verify that `telematics-ingress.service` accurately tracks idle duration across successive pings and triggers the idle alert when the threshold is reached.

</specifics>

<deferred>
## Deferred Ideas

- Geofencing stop arrival/departure automation — Phase 89 (GEO-01 to GEO-04).
- Driver safety scorecards and DTC engine diagnostics — Phase 90 (SAFE-01 to SAFE-03, DIAG-01 to DIAG-03).
- Tachograph driver card missing alerts and dynamic ETA updates — Phase 91 (ING-02, ING-03, ETA-01).
- Mini Program Data Source & Command Center Fleet Health Widget — Phase 92 (TELE-04, PROG-01 to PROG-03).

</deferred>

---

*Phase: 88-live-dispatch-telemetry-vitals*  
*Context gathered: 2026-09-28*
