# Phase 88: Live Dispatch Telemetry & Vitals - Research

## 1. Domain & Requirements Overview
Phase 88 delivers real-time visibility into vehicle CAN-bus vitals directly on the active dispatch tracking map, backed by low-latency Socket.io events and server-side idle detection:
- **TELE-01**: System streams real-time fuel level (%) and instantaneous consumption rates (L/h).
- **TELE-02**: Dispatch map displays live engine RPM tracking.
- **TELE-03**: System triggers an alert when the engine is idling beyond a configured threshold (default 15 minutes).
- **ETA-02**: Dispatch map overlays live vehicle vitals (Fuel, RPM, Score/Status) onto the active route view.

## 2. Ingress & State Architecture (Backend)

### Redis Caching & Ingress Idle State Tracking
- **Vitals Snapshot**: In `telematics-ingress.service.ts`, incoming readings are cached in Redis at `telemetry:vitals:{companyId}:{vehicleId}` (TTL: 86400s) on every valid ping.
- **Continuous Idle Tracking**:
  - Speed = 0 km/h and (RPM > 400 or ignition = true) classifies a vehicle as idling (`is_idling = true`).
  - Redis key `telemetry:idle:{companyId}:{vehicleId}` stores the idle start timestamp (`Date.now()`).
  - If a vehicle moves (`speed_kmh > 0`) or the engine stops (`rpm === 0` and `!ignition`), the idle key and alert flag are cleared (`DEL telemetry:idle:...`, `DEL telemetry:idle_alerted:...`).
  - If `is_idling` persists: `idle_duration_min = Math.floor((Date.now() - idleStartMs) / 60000)`.
  - When `idle_duration_min >= 15` and `telemetry:idle_alerted:...` is not set:
    1. Set `telemetry:idle_alerted:{companyId}:{vehicleId}` with 1-hour TTL.
    2. Broadcast `telematics.idle.alert` via Socket.io to `company:${companyId}`.
    3. Call `exceptionsService.create()` to record a warning in `fleet_exceptions` (`kind: 'engine_fault'`).

### Telemetry Vehicle Schema Extensions
Synchronize `TelematicsVehicle` in:
- `apps/api/src/domains/fleet/telematics.types.ts`
- `apps/api/src/domains/fleet/telematics.service.ts`
- `apps/workspaces/src/lib/api/fleet.api.ts`
Fields to add:
```typescript
fuel_pct: number | null;
fuel_rate_lh: number | null;
rpm: number | null;
coolant_temp_c: number | null;
is_idling: boolean;
idle_duration_min: number;
odometer_km: number | null;
```

### Synthetic Demo CAN-bus Engine
In `telematics.service.ts`:
- In `getSnapshot()`, read live vitals from Redis for mapped fleet vehicles.
- When generating demo vehicles (`demoVehicle`):
  - When driving (`speed_kmh > 0`):
    - `rpm`: 1100–1650 rpm correlated with vehicle speed.
    - `fuel_rate_lh`: 22.0–32.0 L/h.
    - `is_idling`: false, `idle_duration_min`: 0.
    - `coolant_temp_c`: 86–92 °C.
  - When stopped (`speed_kmh === 0`):
    - `rpm`: 650–720 rpm (idling).
    - `fuel_rate_lh`: 2.0–2.8 L/h.
    - `is_idling`: true.
    - Truck index 2 simulates excessive idling (`idle_duration_min = 18`) to immediately exercise the amber alert semaphore.
    - Other stopped demo trucks have `idle_duration_min = 4`.
  - Realistic fuel depletion over the route loop (`fuel_pct`: 85% down to 15%).

## 3. Dispatch Map Visualization (Frontend)

### Dual Display on `VehicleMarker` (`LoadMarker.tsx`)
1. **Marker DivIcon Pill**:
   - Compact pill positioned directly on/beside the truck marker.
   - Shows Fuel % badge (color-coded: Emerald > 35%, Amber 15–35%, Rose < 15%) and RPM indicator (e.g. `⛽ 74% · 1280 RPM`).
   - If `is_idling && idle_duration_min >= 15`: pulsing amber border and warning tag `[IDLE 18m]` with warning icon.
2. **Vehicle Popup Telemetry Card**:
   - Comprehensive CAN-bus vitals section:
     - Fuel Level progress bar with percentage and current consumption rate (L/h).
     - Engine RPM gauge/counter and Coolant Temperature (°C).
     - Idling duration and odometer reading.

### Real-Time Socket Stream & TanStack Cache Sync (`LiveTrackingMap.tsx`)
- Subscribe to `telematics.ping.received`:
  - Update local state smoothly with high-frequency updates.
  - Synchronize the `@tanstack/react-query` cache for `['telematics']` via `queryClient.setQueryData`.
- Subscribe to `telematics.idle.alert`:
  - Show live notification / alert pill on the dispatch map.

### Project Page Widget (`FleetTelematicsBlock.tsx`)
- Display the live fuel % and RPM badge on vehicle rows alongside existing tachograph ring and route progress.

## 4. Test Strategy
- **Backend Tests** (`apps/api/src/domains/fleet/telematics-ingress.service.test.ts`):
  - Test idle duration tracking across successive pings.
  - Test threshold triggering (alert emitted and exception created when idle >= 15m).
  - Test clearing idle state when truck resumes driving.
- **Backend Tests** (`apps/api/src/domains/fleet/telematics.service.test.ts`):
  - Test synthetic CAN-bus calculation values (RPM ranges, fuel consumption, idle durations).
- **Frontend Tests** (`apps/workspaces/src/components/maps/LiveTrackingMap.test.ts`):
  - Test vitals formatting and status calculation helpers.
