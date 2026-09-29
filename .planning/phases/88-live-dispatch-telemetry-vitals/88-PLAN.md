---
name: Live Dispatch Telemetry and Vitals
description: Deliver real-time fuel, RPM, and excessive idle tracking on the active dispatch map and Socket.io stream
depends_on:
  - Phase 87
wave: 1
files_modified:
  - apps/api/src/domains/fleet/telematics.types.ts
  - apps/workspaces/src/lib/api/fleet.api.ts
  - apps/api/src/domains/fleet/telematics-ingress.service.ts
  - apps/api/src/domains/fleet/telematics-ingress.service.test.ts
  - apps/api/src/domains/fleet/telematics.service.ts
  - apps/api/src/domains/fleet/telematics.service.test.ts
  - apps/workspaces/src/components/maps/LoadMarker.tsx
  - apps/workspaces/src/components/maps/LiveTrackingMap.tsx
  - apps/workspaces/src/components/maps/LiveTrackingMap.test.ts
  - apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx
---

# Phase 88: Live Dispatch Telemetry & Vitals

## Task 1: Telemetry Schema Synchronization & Extended Vitals
<read_first>
- `apps/api/src/domains/fleet/telematics.types.ts`
- `apps/workspaces/src/lib/api/fleet.api.ts`
</read_first>
<action>
1. Update `apps/api/src/domains/fleet/telematics.types.ts`:
   - Extend `TelematicsVehicle` interface with:
     ```typescript
     fuel_pct: number | null;
     fuel_rate_lh: number | null;
     rpm: number | null;
     coolant_temp_c: number | null;
     is_idling: boolean;
     idle_duration_min: number;
     odometer_km: number | null;
     ```
2. Update `apps/workspaces/src/lib/api/fleet.api.ts`:
   - Extend `TelematicsVehicle` with the identical fields to maintain full TypeScript type parity between API and frontend.
</action>
<acceptance_criteria>
- `grep -q "fuel_pct: number | null" apps/api/src/domains/fleet/telematics.types.ts`
- `grep -q "fuel_pct: number | null" apps/workspaces/src/lib/api/fleet.api.ts`
- `grep -q "idle_duration_min: number" apps/workspaces/src/lib/api/fleet.api.ts`
</acceptance_criteria>

## Task 2: Ingress-Driven Continuous Idle Tracking & Dispatch Alerting (TELE-03)
<read_first>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `apps/api/src/domains/fleet/exceptions.service.ts`
- `apps/api/src/domains/fleet/telematics-ingress.service.test.ts`
</read_first>
<action>
1. In `apps/api/src/domains/fleet/telematics-ingress.service.ts`:
   - Track continuous idle state in Redis:
     - Key: `telemetry:idle:${companyId}:${vehicleId}`
     - Alert flag key: `telemetry:idle_alerted:${companyId}:${vehicleId}` (TTL 3600s)
   - When processing a mapped vehicle ping:
     - Check `latestRecord.is_idling`:
       - If `true`:
         - If idle key does not exist, set `Date.now()`.
         - Compute `idle_duration_min = Math.floor((Date.now() - idleStartMs) / 60000)`.
         - If `idle_duration_min >= 15` and not yet alerted:
           - Set alerted key in Redis.
           - Emit `telematics.idle.alert` over Socket.io to `company:${companyId}` with `{ vehicleId, licensePlate, idleDurationMin, timestamp }`.
           - Create a `fleet_exceptions` record via `exceptionsService.create(companyId, { kind: 'engine_fault', severity: 'warning', title: \`Excessive idling detected: \${vehicle.license_plate} (\${idle_duration_min} min)\`, detail: { vehicle_id: vehicle.id, plate: vehicle.license_plate, idle_minutes: idle_duration_min, source: 'telematics' } })`.
       - If `false` (`speed_kmh > 0` or ignition off):
         - Clear idle start key and alerted key.
         - `idle_duration_min = 0`.
   - Update `cacheLatestVitals` and `telematics.ping.received` emission to include `idle_duration_min`.
2. In `apps/api/src/domains/fleet/telematics-ingress.service.test.ts`:
   - Add unit tests verifying:
     - Idle start timestamp is recorded when `is_idling = true`.
     - Alert and fleet exception are triggered when idle threshold (>= 15m) is reached.
     - Idle state resets when vehicle moves (`speed_kmh > 0`).
</action>
<acceptance_criteria>
- `grep -q "telematics.idle.alert" apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `grep -q "exceptionsService.create" apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `node --require ts-node/register --test apps/api/src/domains/fleet/telematics-ingress.service.test.ts` passes with exit code 0.
</acceptance_criteria>

## Task 3: Dynamic Synthetic CAN-bus Engine & Snapshot Enrichment (TELE-01, TELE-02)
<read_first>
- `apps/api/src/domains/fleet/telematics.service.ts`
- `apps/api/src/domains/fleet/telematics.service.test.ts`
</read_first>
<action>
1. In `apps/api/src/domains/fleet/telematics.service.ts`:
   - Update `TelematicsVehicle` interface and `demoVehicle` factory:
     - When `driving`:
       - `rpm`: speed-correlated `Math.round(1100 + (speed_kmh / 90) * 520 + (rand() * 40))`.
       - `fuel_rate_lh`: speed-correlated `Number((22 + (speed_kmh / 90) * 9 + rand() * 2).toFixed(1))`.
       - `coolant_temp_c`: `86 + Math.round(rand() * 5)`.
       - `is_idling`: false, `idle_duration_min`: 0.
     - When `!driving`:
       - `rpm`: `650 + Math.round(rand() * 50)`.
       - `fuel_rate_lh`: `Number((2.1 + rand() * 0.5).toFixed(1))`.
       - `coolant_temp_c`: `82 + Math.round(rand() * 3)`.
       - `is_idling`: true.
       - Vehicle index 2: set `idle_duration_min: 18` (simulates excessive idling).
       - Other stopped trucks: `idle_duration_min: 4`.
     - `fuel_pct`: realistic depletion `Math.max(15, Math.round(90 - t * 65))`.
     - `odometer_km`: `185000 + Math.round(t * corridor.km)`.
   - In `getSnapshot()`:
     - For real vehicles, check Redis `telemetry:vitals:${companyId}:${vehicle.id}`. If cached vitals exist, hydrate the vehicle with live `fuel_pct`, `fuel_rate_lh`, `rpm`, `coolant_temp_c`, `is_idling`, `idle_duration_min`, and `odometer_km`.
2. In `apps/api/src/domains/fleet/telematics.service.test.ts`:
   - Add unit tests verifying that `demoVehicle` outputs correct vitals ranges (RPM within 600-1800 rpm, fuel_pct between 0-100, idle_duration_min >= 0).
</action>
<acceptance_criteria>
- `grep -q "idle_duration_min" apps/api/src/domains/fleet/telematics.service.ts`
- `grep -q "fuel_rate_lh" apps/api/src/domains/fleet/telematics.service.ts`
- `node --require ts-node/register --test apps/api/src/domains/fleet/telematics.service.test.ts` passes with exit code 0.
</acceptance_criteria>

## Task 4: Dispatch Map Vitals Overlay & Dual Display (ETA-02, TELE-01, TELE-02, TELE-03)
<read_first>
- `apps/workspaces/src/components/maps/LoadMarker.tsx`
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx`
</read_first>
<action>
1. In `apps/workspaces/src/components/maps/LoadMarker.tsx`:
   - Enhance `VehicleMarker` HTML DivIcon:
     - Add a compact vitals badge attached to the marker:
       - Fuel badge: `[⛽ ${fuel_pct ?? '--'}%]` with color coding (Green > 35%, Amber 15-35%, Red < 15%).
       - RPM badge: `${rpm ?? '--'} RPM`.
     - If `is_idling`:
       - If `idle_duration_min >= 15`: pulsing amber border and badge `[⚠️ IDLE ${idle_duration_min}m]`.
       - If `idle_duration_min < 15`: subtle amber idle status dot.
   - Enhance the Leaflet Popup:
     - Add a "CAN-bus Engine & Vitals" card:
       - Fuel gauge bar: % and current consumption rate (`${fuel_rate_lh} L/h`).
       - Engine vitals: live RPM counter and Coolant Temperature (`${coolant_temp_c} °C`).
       - Idle status: active state and duration (`Idling: ${idle_duration_min} min`).
       - Total Odometer (`${odometer_km?.toLocaleString()} km`).
2. In `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx`:
   - Add a compact fuel and RPM pill to the `VehicleRow` display.
</action>
<acceptance_criteria>
- `grep -q "fuel_pct" apps/workspaces/src/components/maps/LoadMarker.tsx`
- `grep -q "rpm" apps/workspaces/src/components/maps/LoadMarker.tsx`
- `grep -q "idle_duration_min" apps/workspaces/src/components/maps/LoadMarker.tsx`
</acceptance_criteria>

## Task 5: Real-Time Telemetry Socket Streaming & Cache Synchronization (TELE-01, TELE-02)
<read_first>
- `apps/workspaces/src/components/maps/LiveTrackingMap.tsx`
- `apps/workspaces/src/components/maps/LiveTrackingMap.test.ts`
</read_first>
<action>
1. In `apps/workspaces/src/components/maps/LiveTrackingMap.tsx`:
   - Import `useQueryClient` from `@tanstack/react-query`.
   - Subscribe to `telematics.ping.received` via `useSocketEvent`:
     - Update local vehicle states and coordinates smoothly.
     - Call `queryClient.setQueryData<TelematicsSnapshot>(['telematics'], (old) => ...)` to update the cached vehicle vitals (`fuel_pct`, `fuel_rate_lh`, `rpm`, `coolant_temp_c`, `is_idling`, `idle_duration_min`, position, speed) across all workspace views.
   - Subscribe to `telematics.idle.alert` via `useSocketEvent`:
     - Maintain an active idle alerts indicator / banner on the map for dispatcher situational awareness.
2. In `apps/workspaces/src/components/maps/LiveTrackingMap.test.ts`:
   - Add unit test coverage verifying vitals formatting and idle warning calculations.
   - Run tests using `node scripts/test-web.mjs LiveTrackingMap`.
</action>
<acceptance_criteria>
- `grep -q "telematics.ping.received" apps/workspaces/src/components/maps/LiveTrackingMap.tsx`
- `grep -q "telematics.idle.alert" apps/workspaces/src/components/maps/LiveTrackingMap.tsx`
- `node scripts/test-web.mjs LiveTrackingMap` passes with exit code 0.
</acceptance_criteria>
