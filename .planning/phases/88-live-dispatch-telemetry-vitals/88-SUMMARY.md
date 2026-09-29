# Phase 88 Summary: Live Dispatch Telemetry & Vitals

Delivered real-time dispatch map telemetry, vehicle vitals visualization, and server-side idle state tracking for Milestone v14.0 (Direct Fleet IoT & CAN-bus Telematics). Dispatchers now have live visibility into engine RPM, fuel percentage, instantaneous consumption rate (L/h), and active idling duration across all map markers, popup inspectors, and fleet widgets, with real-time alerting when continuous idling exceeds 15 minutes (TELE-01, TELE-02, TELE-03, ETA-02).

## Delivered Components

1. **Telemetry Schema Synchronization (`apps/api/src/domains/fleet/telematics.types.ts`, `apps/workspaces/src/lib/api/fleet.api.ts`)**:
   - Extended `TelematicsVehicle` and `TelemetryRecord` with standardized CAN-bus fields:
     - `fuel_pct`: number | null
     - `fuel_rate_lh`: number | null
     - `rpm`: number | null
     - `coolant_temp_c`: number | null
     - `is_idling`: boolean
     - `idle_duration_min`: number
     - `odometer_km`: number | null
   - Guaranteed type consistency across backend services and Next.js frontend apps.

2. **Ingress Continuous Idle Tracking & Dispatch Alerting (`telematics-ingress.service.ts`)**:
   - Tracks continuous idle sessions in Redis at `telemetry:idle:{companyId}:{vehicleId}`.
   - Computes elapsed idle minutes from consecutive incoming AVL pings when speed is 0 km/h and engine is running (`is_idling = true`).
   - Automatically clears idle keys when vehicle movement resumes (`speed_kmh > 0`) or engine is turned off.
   - When idle duration crosses 15 minutes:
     - Emits `telematics.idle.alert` over Socket.io to room `company:${companyId}`.
     - Automatically creates a `fleet_exceptions` record of kind `engine_fault` (`severity: 'warning'`) in the dispatcher's Exception Radar.
   - Enriches vitals snapshot and `telematics.ping.received` events with `idle_duration_min`.

3. **Dynamic Synthetic CAN-bus Engine & Snapshot Enrichment (`telematics.service.ts`)**:
   - Updated `getSnapshot()` to hydrate real company fleet vehicles directly from Redis vitals cache (`telemetry:vitals:${companyId}:${vehicle.id}`).
   - Enhanced `demoVehicle` to simulate realistic speed-correlated CAN-bus dynamics in demo mode:
     - Cruising trucks: 1100–1650 RPM, 22–32 L/h fuel consumption, 86–92 °C coolant temp.
     - Stopped trucks: 650–700 RPM idle, 2.1–2.6 L/h consumption, 82–85 °C coolant temp.
     - Configured demo truck index 2 to simulate excessive idling (18 min) for out-of-the-box visual verification of alert semaphores.

4. **Dispatch Map Vitals Overlay & Dual Display (`LoadMarker.tsx`, `tracking.utils.ts`, `FleetTelematicsBlock.tsx`)**:
   - **Compact DivIcon Marker Badge**: Added a clean vitals pill directly below the truck circle displaying Fuel % (emerald > 35%, amber 15–35%, rose < 15%) and live RPM (`[⛽ 74% · 1280 RPM]`).
   - **Pulsing Idle Warning**: Animate an amber pulse ring and `[⚠️ IDLE 18m]` warning tag when idle duration reaches or exceeds 15 minutes.
   - **Expanded Popup**: Embedded a "CAN-bus Engine & Vitals" card inside the Leaflet vehicle popup with a fuel gauge progress bar, consumption rate (L/h), RPM gauge, coolant temp (°C), and odometer.
   - **Fleet Block Integration**: Displayed fuel % and RPM badges in `FleetTelematicsBlock.tsx` vehicle rows.

5. **Real-Time Telemetry Socket Streaming & Cache Sync (`LiveTrackingMap.tsx`)**:
   - Subscribed `LiveTrackingMap` to `telematics.ping.received` via `useSocketEvent`.
   - Updated local coordinates and vehicle vitals smoothly without triggering map container re-renders.
   - Synchronized updates into the TanStack Query cache (`['telematics']`) via `queryClient.setQueryData` so Dispatch, Fleet Management, and Control Tower views update simultaneously.
   - Subscribed to `telematics.idle.alert` with an interactive, dismissible real-time warning banner over the map canvas.

6. **Automated Test Coverage**:
   - `telematics-ingress.service.test.ts`: Verified idle duration tracking, alert triggering at $\ge 15$ min, and state reset on movement.
   - `telematics.service.test.ts`: Verified CAN-bus vitals generation and excessive idle simulation.
   - `LiveTrackingMap.test.ts`: Verified fuel color scale, excessive idle checks, and real-time socket payload merging.

## Verification Results

### Backend Unit & Integration Tests:
```bash
node --require ts-node/register --test \
  src/domains/fleet/telematics-ingress.service.test.ts \
  src/domains/fleet/telematics.service.test.ts \
  src/domains/fleet/telematics-ingress.routes.test.ts \
  src/domains/connectors/codecs/teltonikaCodec.test.ts \
  src/domains/connectors/codecs/ruptelaCodec.test.ts
```
Output:
- 29 tests passing across 14 suites (0 failing)
- TypeScript compilation (`npx tsc --noEmit` in `apps/api`): 0 errors

### Frontend Unit Tests:
```bash
node scripts/test-web.mjs LiveTrackingMap
```
Output:
- 1 test passing (0 failing)
- Verified `filterValidLoads`, `getFuelStatusColor`, `isExcessiveIdle`, and telematics ping state merging.
