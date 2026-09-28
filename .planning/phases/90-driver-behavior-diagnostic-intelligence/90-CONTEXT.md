# Phase 90: Driver Behavior & Diagnostic Intelligence - Context

**Gathered:** 2026-09-28  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Delivering driver behavior analysis, safety scorecards, automated vehicle maintenance tracking, and CAN-bus engine diagnostic intelligence for Milestone v14.0 (Direct Fleet IoT & CAN-bus Telematics). Building upon the telemetry ingress (Phase 87), live vitals streaming (Phase 88), and geofencing engine (Phase 89), this phase satisfies:
- **SAFE-01**: System detects and logs harsh braking events from CAN-bus data.
- **SAFE-02**: System detects and logs rapid acceleration events from CAN-bus data.
- **SAFE-03**: System generates a driver safety scorecard based on aggregated CAN-bus events.
- **DIAG-01**: System reads and decodes Diagnostic Trouble Codes (DTCs) from the engine.
- **DIAG-02**: System triggers high-priority alerts to dispatchers for severe engine warnings.
- **DIAG-03**: System automatically logs maintenance records based on odometer readings.

Subsequent phases in Milestone v14.0:
- Phase 91: Advanced compliance (tachograph driver cards, rest period violations) and dynamic ETA engine (ING-02, ING-03, ETA-01).
- Phase 92: Mini Program builder data sources, trigger automation, and AI Command Center fleet health widgets (TELE-04, PROG-01 to PROG-03).
</domain>

<decisions>
## Implementation Decisions

### 1. Harsh Driving Event Ingress & Detection (SAFE-01, SAFE-02)
- **D-01: Ingress Event Detector**:
  - Telematics ingress evaluates consecutive speed readings and hardware IO indicators during ingestion:
    - **Harsh Braking (SAFE-01)**: Speed drop rate > 15 km/h per second (or deceleration > 4.2 m/s²), or hardware event IO (e.g. Teltonika Eco Driving IO 253 = 2).
    - **Rapid Acceleration (SAFE-02)**: Speed increase rate > 12 km/h per second (or acceleration > 3.3 m/s²), or hardware event IO (e.g. Teltonika Eco Driving IO 253 = 1).
    - **Speeding Violation**: Instantaneous speed exceeding the European heavy commercial vehicle limit (> 90 km/h).
  - Detected events are persisted in `driver_safety_events` table and broadcast over Socket.io (`telematics.safety.event`) to `company:${companyId}`.

### 2. Driver Attribution & Safety Scorecard Calculation (SAFE-03)
- **D-02: Active Load Driver Attribution**:
  - Incoming vehicle telemetry is correlated with active loads assigned to the vehicle (`props.tractor_plate` or `props.vehicle_plate`).
  - If a driver is assigned to that load (`props.driver` or relation `driver_id`), the safety event is linked to that specific driver.
  - If no load is active or driver is unassigned, the event is recorded at the vehicle level and tagged as `unassigned_driver`.
- **D-03: Normalized 0–100 Safety Scorecard**:
  - Base score starts at 100.
  - Events are normalized per 100 km driven:
    - Braking sub-score (35% weight): Penalizes harsh braking events per 100 km.
    - Acceleration sub-score (25% weight): Penalizes rapid acceleration events per 100 km.
    - Speed compliance sub-score (25% weight): Penalizes duration or events above 90 km/h.
    - Idling efficiency sub-score (15% weight): Penalizes excessive idling (>15 min) per 100 km.
  - Score Tiers:
    - 90–100: **Excellent** (Emerald / Green)
    - 75–89: **Good** (Blue / Teal)
    - 60–74: **Fair** (Amber / Warning)
    - < 60: **High Risk** (Rose / Red)

### 3. Engine DTC Decoding & Severe Alarm Escalation (DIAG-01, DIAG-02)
- **D-04: J1939 & OBD-II Diagnostic Dictionary (DIAG-01)**:
  - Standard European commercial dictionary translating J1939 (SPN / FMI) and OBD-II (P-codes) into human-readable descriptions, subsystem categories (Engine, Emissions, Brakes, Transmission, Electrical), and severity tiers:
    - `critical`: Low oil pressure (SPN 100 FMI 1), coolant over-temperature (P0217 / SPN 110), brake system failure (SPN 1087), low fuel rail pressure (P0087).
    - `warning`: Random cylinder misfire (P0300), DEF tank level low (SPN 1761), low coolant level (SPN 111), catalyst efficiency (P0420).
    - `info`: Non-critical sensor advisory, thermostat slow warm-up (P0128).
- **D-05: Real-time Escalation & Exception Radar (DIAG-02)**:
  - Any incoming `critical` DTC automatically:
    - Creates a `fleet_exceptions` record of kind `engine_fault` (`severity: 'critical'`).
    - Emits `exception:new` and `telematics.dtc.alert` to `company:${companyId}`.
    - Displays a high-priority alarm notification banner in the Workspaces Dispatch view.

### 4. Automated Odometer Maintenance Tracking (DIAG-03)
- **D-06: Milestone Service Cycles & Automated Log Generation**:
  - Standard heavy-vehicle maintenance milestone schedule:
    - **A-Service** (Oil, filters, fluid top-up): Every 40,000 km.
    - **B-Service** (Brakes, air dryer, transmission & differential fluids): Every 80,000 km.
    - **C-Service** (Major overhaul, timing, DPF filter, valve adjustment): Every 150,000 km.
  - Tracking & Automated Logging:
    - Proactive Warning: Triggered when vehicle odometer reaches 90% of milestone (e.g. within 4,000 km of A-Service).
    - Auto Log Entry: When vehicle crosses or exceeds the milestone threshold, system automatically inserts a record into `vehicle_maintenance_records` (`status: 'due'`).
    - Dispatcher alert and visual indicator displayed on the vehicle card / map drawer.

### 5. Multi-Surface UI Integration
- **D-07: Workspaces Surface Exposure**:
  - **Live Dispatch Map Drawer & Marker Popup**: Displays the driver's current safety score badge (0–100), active DTC status pills with severity color, and next service due mileage.
  - **Fleet Management - Diagnostics & Safety Tab**: Dedicated view featuring:
    - Driver Safety Scorecards Leaderboard with sub-score breakdowns.
    - Active & Historical DTC Fault Log with decoded definitions and recommended actions.
    - Odometer Maintenance Schedule with upcoming and overdue services.
  - **Exception Radar**: Surfaces critical engine faults alongside border delays and route deviations.

### the agent's Discretion
- Database schema naming: `driver_safety_events`, `vehicle_maintenance_records`, and `dtc_dictionary`.
- Mathematical rate decay for safety scores over older historical windows (e.g., 30-day rolling evaluation window).
- Demo simulation fleet data in `telematics.service.ts` to include realistic driver scores, intermittent DTC codes (both warning and critical), and varied odometer readings approaching maintenance intervals.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing:**

### Project & Requirements
- `.planning/PROJECT.md` — Project context and constraints.
- `.planning/REQUIREMENTS.md` — SAFE-01, SAFE-02, SAFE-03, DIAG-01, DIAG-02, DIAG-03 specifications.
- `.planning/ROADMAP.md` — Phase 90 goals and success criteria.

### Ingress & Fleet Foundation
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` — Ingress pipeline where speed, odometer, and DTC readings are processed.
- `apps/api/src/domains/fleet/telematics-ingress.repository.ts` — Vitals cache and vehicle live state updates.
- `apps/api/src/domains/fleet/telematics.types.ts` — Telematics models and record interfaces.
- `apps/api/src/domains/fleet/exceptions.service.ts` — Fleet exception radar and room broadcasting.
- `apps/api/src/domains/fleet/dispatch.service.ts` — Active load assignments linking vehicles to drivers.

### Codecs
- `apps/api/src/domains/connectors/codecs/teltonikaCodec.ts` — Codec 8/8E parsing (IO 253 Green Driving, IO 87 Odometer, IO 241 DTC).
- `apps/api/src/domains/connectors/codecs/ruptelaCodec.ts` — Ruptela HCV5 parsing.

### Database Migrations
- `database/migrations/081_vehicle_telemetry_ingress.sql` — Telemetry readings and unmapped devices tables.
- `database/migrations/014_dispatcher_widgets.sql` — Fleet exceptions table definition.
- `database/init.sql` — Vehicles, drivers, and companies tables.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `vehicle_telemetry_readings`: Already records `odometer_km BIGINT`, `speed_kmh INT`, and `dtc_codes JSONB`.
- `exceptionsService.create()`: Supports `kind: 'engine_fault'`, `severity: 'critical' | 'warning' | 'info'`, and broadcasts `exception:new` to `company:${companyId}`.
- `emitToRoom()` in `core/realtime/bus.ts`: Socket broadcasting to `company:${companyId}`.
- `recordsRepository`: Access to `Loads` collection to determine active assigned driver for a vehicle plate.
- `TachographRing` & `VehicleRow` in `FleetTelematicsBlock.tsx`: Existing vehicle vitals display patterns.

### Integration Points
- Ingress Service (`telematics-ingress.service.ts`):
  - Detect acceleration and deceleration deltas between successive pings.
  - Decode incoming `dtc_codes` array/object using diagnostic dictionary.
  - Check vehicle `odometer_km` against maintenance milestones.
- New Database Migration (`086_driver_safety_and_diagnostics.sql`):
  - `driver_safety_events` table (recording harsh braking, rapid acceleration, speeding).
  - `vehicle_maintenance_records` table (tracking milestone services, status, odometer readings).
  - Indexing on `(company_id, driver_id, created_at)` and `(company_id, vehicle_id)`.
- Fleet Service & API:
  - Endpoints to fetch driver safety scorecards, DTC status, and maintenance schedule.
- Frontend:
  - Vehicle details popup / drawer in `LoadMarker.tsx` and `FleetTelematicsBlock.tsx`.
  - Fleet diagnostics & safety tab / view.

</code_context>

<specifics>
## Specific Rules & Formulas

### 1. Safety Event Detection Parameters
- **Harsh Braking**: $\Delta \text{speed} < -15\text{ km/h in } \le 1\text{ second}$ (or deceleration $\ge 4.2\text{ m/s}^2$).
- **Rapid Acceleration**: $\Delta \text{speed} > 12\text{ km/h in } \le 1\text{ second}$ (or acceleration $\ge 3.3\text{ m/s}^2$).
- **Speeding**: $\text{speed} > 90\text{ km/h}$ for $> 10\text{ seconds}$.

### 2. Scorecard Formula
$$\text{Score} = 100 - \min(100, (w_b \cdot E_b + w_a \cdot E_a + w_s \cdot E_s + w_i \cdot E_i) \times \frac{100}{\max(10, \text{km\_driven})})$$
Where:
- $E_b$ = Harsh braking event count (penalty weight $w_b = 3.5$)
- $E_a$ = Rapid acceleration event count (penalty weight $w_a = 2.5$)
- $E_s$ = Speeding violation count (penalty weight $w_s = 2.5$)
- $E_i$ = Prolonged idle (>15 min) event count (penalty weight $w_i = 1.5$)

### 3. Maintenance Milestones
- **A-Service**: 40,000 km (Oil & Filter change, fluid levels, light & tire inspection).
- **B-Service**: 80,000 km (Brake pads & discs, air dryer filter cartridge, driveline inspection).
- **C-Service**: 150,000 km (Major overhaul, coolant replacement, transmission & differential fluid, DPF cleaning).
- **Alert trigger**: At $90\%$ of interval ($\ge 36,000\text{ km}$, $\ge 72,000\text{ km}$, etc.) $\rightarrow$ status `upcoming`. At $\ge 100\%$ $\rightarrow$ status `due`. At $> +2,000\text{ km}$ past due $\rightarrow$ status `overdue`.

</specifics>

<deferred>
## Deferred Ideas

- Tachograph card missing alerts & dynamic ETA recalculation — Phase 91 (ING-02, ING-03, ETA-01).
- Mini Program Data Source Block & Command Center Fleet Health Widget — Phase 92 (TELE-04, PROG-01 to PROG-03).
- Remote OBD-II DTC clearing / engine reset commands (out of scope for safety and liability reasons).

</deferred>

---

*Phase: 90-driver-behavior-diagnostic-intelligence*  
*Context gathered: 2026-09-28*
