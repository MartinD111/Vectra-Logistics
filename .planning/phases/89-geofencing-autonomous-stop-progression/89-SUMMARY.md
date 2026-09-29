# Phase 89 Summary: Geofencing & Autonomous Stop Progression

Delivered geofencing, corridor deviation detection, and autonomous load state progression for Milestone v14.0 (Direct Fleet IoT & CAN-bus Telematics). Correlates Phase 88's live CAN-bus and GPS telemetry with route stops and yard locations. Automatically detects out-of-corridor route deviations, triggers yard entry and exit alerts, manages autonomous "Arrived" and "Departed" load stop state progression based on dwell time thresholds and tachometer signals, and provides an auto-approve sweeper for driver-assisted workflows (GEO-01, GEO-02, GEO-03, GEO-04).

## Delivered Components

1. **Geospatial Engine (`apps/api/src/domains/fleet/geo.utils.ts`)**:
   - `calculateDistanceMeters(lat1, lng1, lat2, lng2)`: Haversine great-circle distance calculation with sub-meter numerical precision.
   - `distanceToLineSegmentMeters(ptLat, ptLng, startLat, startLng, endLat, endLng)`: Spherical cross-track distance from vehicle coordinate to active route leg segment, clamped to segment endpoints when behind the start or past the destination.
   - `isInsideGeofence(ptLat, ptLng, fenceLat, fenceLng, radiusMeters = 500)`: Circular geofence proximity evaluation (D-01).
   - `isOutsideCorridor(ptLat, ptLng, startLat, startLng, endLat, endLng, corridorBufferMeters = 20000)`: Route corridor buffer deviation detector with 20km standard tolerance (D-02).

2. **Planned Route Corridor Deviation & Exception Radar (GEO-02 / Plan 1)**:
   - Extended `EngineRouteStop` (`apps/api/src/domains/ltl/ltl.types.ts`) with `geofence_radius_m?: number`.
   - Added `'route_deviation'` to `EXCEPTION_KINDS` in `apps/api/src/domains/fleet/exceptions.service.ts`.
   - Implemented `processCorridorDeviation` in `TelematicsIngressService`:
     - Checks live GPS coordinate against active corridor segment.
     - When deviation exceeds 20km:
       - Emits real-time `telematics.corridor.deviation` event over Socket.io to dispatcher room `company:${companyId}`.
       - Automatically creates a `route_deviation` exception record (`severity: 'warning'`) in the dispatcher's Exception Radar.
     - Implements 1-hour Redis cooldown (`telemetry:corridor_alerted:${companyId}:${vehicleId}`) with automatic reset when vehicle returns to the corridor.

3. **Yard Geofence Entry & Exit Telemetry Alerts (GEO-01 / Plan 2)**:
   - Implemented `processGeofenceProgression` in `TelematicsIngressService`:
     - Tracks inside/outside boundary state transitions in Redis (`telemetry:geofence_inside:${companyId}:${vehicleId}`).
     - When vehicle enters geofence: emits `telematics.geofence.entered` with engine running state (`is_idling || rpm > 0`).
     - When vehicle exits geofence: emits `telematics.geofence.exited`.

4. **Autonomous Stop Progression & Tachometer Integration (GEO-03, GEO-04 / Plan 2)**:
   - **Arrival Dwell & Tachometer Reinforcement (GEO-03)**:
     - Tracks dwell time in Redis (`telemetry:geofence_dwell:${companyId}:${vehicleId}`) when inside stop geofence and speed $< 2$ km/h.
     - Transitions stop to `suggested_arrival` when dwelling continuously for $\ge 3$ minutes.
     - Tachometer reinforcement: if incoming CAN-bus payload indicates tachometer 'Rest', 'Break', or 'Work', arrival is triggered immediately without waiting 3 minutes.
     - Emits `telematics.stop.likely_arrived` to driver PWA and dispatcher UI; updates stop record and vehicle `trip_status`.
   - **Departure Speed Resumption (GEO-04)**:
     - Tracks exit duration in Redis (`telemetry:geofence_exit:${companyId}:${vehicleId}`) when outside geofence and speed $> 15$ km/h.
     - Transitions stop to `suggested_departure` when moving continuously $> 15$ km/h for $\ge 1$ minute.
     - Emits `telematics.stop.likely_departed`; updates stop record and vehicle `trip_status`.

5. **Auto-Approve Sweeper & Ingress API Endpoint (Plan 2 Step 4)**:
   - Implemented `checkAndAutoApproveStaleStops(companyId?: string, timeoutMs = 30 * 60 * 1000)`:
     - Scans suggested states and automatically auto-confirms stale suggestions older than 30 minutes.
     - Upgrades `suggested_arrival` $\to$ `arrived`.
     - Upgrades `suggested_departure` $\to$ `departed` (stop) and `in_transit` (load/vehicle).
     - Emits `telematics.stop.auto_confirmed` to room `company:${companyId}`.
   - Exposed authenticated HTTP endpoint `POST /api/v1/telematics/ingress/auto-approve` in `telematics-ingress.routes.ts` with correct Express route registration precedence.

6. **State Machine & Types Synchronization**:
   - Extended `TelematicsVehicle['trip_status']` and `StopStatus` across API backend and workspaces frontend with `'suggested_arrival' | 'suggested_departure'`.
   - Updated `updateVehicleLiveState` in `telematics-ingress.repository.ts` to preserve suggested arrival/departure states during GPS ping ingestion.

## Automated Verification Results

### Fleet Telematics & Geofencing Test Suite:
```bash
node --require ts-node/register --test \
  src/domains/fleet/geo.utils.test.ts \
  src/domains/fleet/geofence-and-corridor.test.ts \
  src/domains/fleet/telematics-ingress.service.test.ts \
  src/domains/fleet/telematics-ingress.routes.test.ts \
  src/domains/fleet/telematics.service.test.ts
```
**Results:**
- **38 tests passing across 19 suites (0 failing)**
- `geo.utils.test.ts`: 6/6 tests passing (Haversine distance, segment distance, corridor deviation, circular geofences).
- `geofence-and-corridor.test.ts`: 9/9 tests passing (corridor deviation alerts, 1h cooldown, geofence enter/exit, dwell time arrival, tachometer reinforcement, speed resumption departure, 30m auto-approve sweeper).
- `telematics-ingress.service.test.ts`: 4/4 tests passing (JSON normalization, unmapped device claims, ingress health diagnostics, continuous idle detection).
- `telematics-ingress.routes.test.ts`: 4/4 tests passing (provider webhooks, health diagnostics, JWT auth, POST `/auto-approve`).
- `telematics.service.test.ts`: 15/15 tests passing (AETR compliance rules, CAN-bus vitals simulation).

### TypeScript Compilation Check:
```bash
npx tsc --noEmit
```
**Results:**
- `apps/api`: **0 errors (100% clean)**

### Frontend Verification:
```bash
node scripts/test-web.mjs LiveTrackingMap
```
**Results:**
- **1 test passing (0 failing)**
