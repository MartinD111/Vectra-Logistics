# Phase 91: Advanced Compliance & ETA Engine - Context

**Gathered:** 2026-09-29  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Delivering advanced tachograph compliance monitoring, driver card detection, rest period interruption protection, and dynamic regulatory ETA recalculation for Milestone v14.0 (Direct Fleet IoT & CAN-bus Telematics). Building upon the telemetry ingress foundation (Phase 87), live vitals streaming (Phase 88), geofencing engine (Phase 89), and driver behavior & diagnostics (Phase 90), this phase satisfies:
- **ING-02**: System alerts dispatch if vehicle movement is detected without an active tachograph driver card.
- **ING-03**: System alerts dispatch if engine activity occurs while the tachograph is set to "Break/Rest" mode.
- **ETA-01**: System dynamically recalculates load ETAs based on live CAN-bus speed and AETR remaining drive time.

Subsequent phase in Milestone v14.0:
- Phase 92: Mini Program builder telematics data sources, CAN-bus trigger automation, and AI Command Center fleet health widgets (TELE-04, PROG-01 to PROG-03).
</domain>

<decisions>
## Implementation Decisions

### 1. Tachograph Driver Card Detection & Movement Alerts (ING-02)
- **D-01: Ingress Driver Card Ingestion**:
  - Codec & payload normalization maps hardware tachograph card signals into a standardized telemetry representation:
    - **Teltonika**: Codec 8/8E IO ID 156 (Driver 1 ID) / IO ID 205 (Driver 1 Card ID) / variable NX slot data.
    - **Ruptela**: IO 20 / Driver Card ID element.
    - **JSON**: `driver_card_present: boolean`, `driver_card_id: string | null`, `tachograph_mode: 'drive' | 'work' | 'rest' | 'available'`.
  - The latest card ID and card presence flag are cached in Redis (`telemetry:vitals:{companyId}:{vehicleId}`) and persisted in `vehicle_telemetry_readings`.
- **D-02: Movement & Dwell Threshold**:
  - To prevent false alarms from GPS jitter or vehicle repositioning on private lots:
    - Alert triggers when vehicle speed > 5 km/h for $\ge 15$ continuous seconds while `driver_card_present === false` or `driver_card_id` is null/empty.
  - Active Load Driver Verification:
    - The vehicle is correlated with its active load in `collection_records`.
    - If a load is active and a driver is assigned (`props.driver` or `driver_id`):
      - If no card is present: escalate as `critical` exception (`severity: 'critical'`, title: `Movement without driver card: [PLATE] on Load [LOAD#]`).
      - If card is present but does not match the assigned driver's registered tachograph card: flag as `warning` (`severity: 'warning'`, title: `Driver card mismatch: [PLATE] (Card: [CARD] vs Assigned: [DRIVER])`).
    - If no load is active or driver is unassigned:
      - Trigger advisory `warning` exception (`severity: 'warning'`, title: `Unassigned vehicle moving without driver card: [PLATE]`).

### 2. Rest/Break Period Violation & Tampering Detection (ING-03)
- **D-03: Differentiate Movement vs. Idling**:
  - European commercial drivers regularly run the engine while parked to operate auxiliary climate control (heating/AC) during rest breaks.
  - Violation logic differentiates between stationary engine running and unauthorized movement:
    - **Rest Movement Violation (`critical`)**: Any vehicle speed > 5 km/h while tachograph status is `rest` / `break` (Teltonika IO 155 = 0, or JSON `tachograph_mode === 'rest'`).
      - Instantly triggers an operational exception: `kind: 'aetr_violation'`, `severity: 'critical'`, title: `AETR Rest Interrupted: Movement detected while in Break/Rest mode — [PLATE]`.
      - Resets the mandatory rest accumulation counter in the compliance tracker.
    - **Prolonged Idling in Rest Warning (`warning`)**: Stationary engine running (speed $\le 5$ km/h with ignition = true or RPM > 400) for $> 10$ continuous minutes while in `rest` mode.
      - Triggers an operational exception: `kind: 'aetr_violation'`, `severity: 'warning'`, title: `Excessive Engine Idle during Driver Rest (>10 min) — [PLATE]`.

### 3. Dynamic ETA Recalculation Engine with AETR Rest Stacking (ETA-01)
- **D-04: Hybrid CAN-bus Speed Calculation**:
  - Live vehicle speed from CAN-bus is used to calculate remaining drive duration to the load's next stop:
    - If vehicle is actively driving on transit corridors, calculate a rolling average of speed over the last 5 pings.
    - Clamped between 50 km/h and 85 km/h on highway transit to prevent wild spikes caused by temporary stops (toll booths, traffic lights) or high-speed bursts.
    - Raw driving time: $T_{\text{drive\_min}} = \left(\frac{\text{remaining\_km}}{\text{effective\_speed\_kmh}}\right) \times 60$.
- **D-05: AETR Mandatory Regulatory Rest Stacking**:
  - The driver's current compliance state (`remaining_continuous_min` out of 270 min limit, `remaining_daily_min` out of 540 min limit) is factored directly into the ETA:
    - If $T_{\text{drive\_min}} > \text{remaining\_continuous\_min}$:
      - The driver cannot reach the destination without taking a mandatory break.
      - Calculate the required 45-minute pauses:
        $$N_{\text{breaks}} = 1 + \left\lfloor \frac{\max(0, T_{\text{drive\_min}} - \text{remaining\_continuous\_min} - 1)}{270} \right\rfloor$$
      - Total break delay added: $N_{\text{breaks}} \times 45\text{ minutes}$.
    - If accumulated daily driving exceeds the 9-hour (540 min) daily driving limit:
      - The driver must take daily rest (11 hours / 660 min, or reduced 9 hours / 540 min).
      - Add 660 minutes to the projected arrival time.
  - Final Dynamic ETA Formula:
    $$\text{ETA}_{\text{dynamic}} = \text{now} + T_{\text{drive\_min}} + T_{\text{rest\_delays}}$$
- **D-06: Active Load ETA Persistence & Realtime Streaming**:
  - Dynamic ETA recalculation runs during ingress processing for vehicles with active loads.
  - Updates active load in `collection_records`:
    - `props.eta`: ISO timestamp of dynamic arrival.
    - `props.eta_driving_min`: pure driving time in minutes.
    - `props.eta_aetr_delay_min`: regulatory rest delay added in minutes.
    - `props.eta_rest_explanation`: human-readable summary (e.g. `Includes 1x 45m mandatory AETR rest pause`).
  - Emits real-time event `telematics.eta.updated` over Socket.io to `company:${companyId}`.

### 4. Dispatcher Escalation, Throttling & Multi-Surface UI
- **D-07: Alert Throttling in Redis**:
  - Compliance violations (missing card, rest movement, excessive rest idle) are throttled via Redis keys:
    - `telemetry:alert_card_missing:{companyId}:{vehicleId}` (TTL 900s / 15 min).
    - `telemetry:alert_rest_violation:{companyId}:{vehicleId}` (TTL 900s / 15 min).
  - Emits `telematics.compliance.alert` and inserts into `fleet_exceptions` only when throttle key is unset, avoiding notification spam while vehicle remains in violation.
- **D-08: Multi-Surface UI Integration**:
  - **Exception Radar**: Surfaces `aetr_violation` cards with severity badges, countdowns, and direct links to active loads and vehicles.
  - **Live Dispatch Map Drawer & Vehicle Marker**:
    - **Tachograph State Badge**: Pill displaying Drive (Emerald), Work (Amber), Rest (Indigo/Blue), or Available (Gray).
    - **Driver Card Indicator**: Green badge showing `Card: [ID]` when valid card inserted; Flashing red warning pill `Missing Driver Card` when driving without card.
    - **Dynamic ETA Breakdown**: Displays calculated arrival time with an explicit indicator: `16:45 (+45m AETR Rest factored in)`.

### the agent's Discretion
- In-memory dwell tracker for driver card missing: Map `vehicleId -> { firstDetectedMs, lastSpeed }` cleaned up upon card insertion or vehicle stop.
- In-memory rest idle tracker: Map `vehicleId -> restIdleStartMs` cleared when vehicle stops idling or leaves rest mode.
- Demo simulator expansion: Enhance `demoVehicle()` in `telematics.service.ts` so simulated vehicles exhibit realistic card states (one truck with card missing, one truck taking a 45m rest break with rest-stacked ETA).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing:**

### Project & Requirements
- `.planning/PROJECT.md` — Project context and core constraints.
- `.planning/REQUIREMENTS.md` — ING-02, ING-03, ETA-01 requirement specifications.
- `.planning/ROADMAP.md` — Phase 91 goals and success criteria.

### Prior Telematics Context
- `.planning/phases/87-telemetry-ingress-foundation/87-CONTEXT.md` — Telemetry ingress, Redis vitals caching, and codec architecture.
- `.planning/phases/88-live-dispatch-telemetry-vitals/88-CONTEXT.md` — Live dispatch map vitals and streaming.
- `.planning/phases/89-geofencing-autonomous-stop-progression/89-CONTEXT.md` — Geofence arrival/departure and corridor monitoring.
- `.planning/phases/90-driver-behavior-diagnostic-intelligence/90-CONTEXT.md` — Driver scorecards, active load attribution, and DTC diagnostics.

### Implementation Files
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` — Main ingress pipeline where telemetry records are processed and alerts evaluated.
- `apps/api/src/domains/fleet/telematics.service.ts` — AETR calculations (`aetrFor`), demo vehicle generator, and driver compliance queries.
- `apps/api/src/domains/fleet/exceptions.service.ts` — Operational Exception Radar management (`aetr_violation`).
- `apps/api/src/domains/fleet/telematics.types.ts` — Telematics models and record interfaces.
- `apps/api/src/domains/connectors/codecs/teltonikaCodec.ts` — Teltonika Codec 8/8E parser (IO 155 tacho state, IO 156/205 driver card).
- `apps/api/src/domains/connectors/codecs/ruptelaCodec.ts` — Ruptela protocol parser.
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx` — Tachograph ring and vehicle vitals rendering.
- `apps/workspaces/src/components/maps/LoadMarker.tsx` — Map marker popup and vehicle drawer.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `aetrFor(continuous, daily, weekly)` in `apps/api/src/domains/fleet/telematics.service.ts`:
  - Enforces EU EC 561/2006 limits (270 min continuous, 540 min daily, 3360 min weekly).
  - Returns `remaining_continuous_min`, `remaining_daily_min`, `next_rest`, and `status: 'ok' | 'warning' | 'violation'`.
- `exceptionsService.create()` in `apps/api/src/domains/fleet/exceptions.service.ts`:
  - Inserts into `fleet_exceptions` and broadcasts `exception:new` to `company:${companyId}`.
  - Supports `aetr_violation` as defined in `dispatch.types.ts`.
- `recordsRepository`:
  - Retrieves active loads for vehicles to correlate drivers, license plates, origins, destinations, and remaining distances.
- `redisClient`:
  - Key expiration (`setEx`) enables zero-fuss 15-minute alert throttling.

### Established Patterns
- Express controllers with `asyncHandler`, service instances exported as singletons.
- Real-time updates pushed to room `company:${companyId}` using `emitToRoom()`.
- Pure mathematical functions with unit test coverage (`aetrFor`, distance formulas).

### Integration Points
- Ingress Pipeline (`telematics-ingress.service.ts`):
  - Add `processDriverCardCompliance(companyId, vehicle, record)` to check missing card under movement.
  - Add `processRestPeriodCompliance(companyId, vehicle, record)` to check movement/idle during rest.
  - Add `processDynamicEta(companyId, vehicle, record)` to compute and persist AETR-stacked ETA for active loads.
- UI Components:
  - `LoadMarker.tsx` & `FleetTelematicsBlock.tsx`: Display tachograph mode badge, card status indicator, and dynamic ETA with rest breakdown tag.

</code_context>

<specifics>
## Specific Rules & Formulas

### 1. Card Missing Detection Rule
$$\text{Alert if: } \text{speed\_kmh} > 5 \quad \land \quad \Delta t_{\text{movement}} \ge 15\text{ seconds} \quad \land \quad \neg \text{driver\_card\_present}$$
- **Throttle**: Key `telemetry:alert_card_missing:{companyId}:{vehicleId}` for 15 minutes.
- **Severity**: `critical` if active load has assigned driver; `warning` if truck unassigned.

### 2. Rest Period Violation Rule
$$\text{Critical Violation if: } \text{tachograph\_mode} = \text{'rest'} \quad \land \quad \text{speed\_kmh} > 5$$
$$\text{Warning if: } \text{tachograph\_mode} = \text{'rest'} \quad \land \quad \text{speed\_kmh} \le 5 \quad \land \quad \text{is\_idling} \quad \land \quad t_{\text{idle}} \ge 10\text{ minutes}$$
- **Reset**: Any rest movement resets accumulated continuous rest back to 0.

### 3. Dynamic ETA with AETR Rest Stacking Formula
1. **Effective Speed**:
   $$V_{\text{eff}} = \min(85, \max(50, V_{\text{rolling\_avg}})) \quad [\text{km/h}]$$
2. **Driving Time**:
   $$T_{\text{drive}} = \left(\frac{\text{remaining\_km}}{V_{\text{eff}}}\right) \times 60 \quad [\text{minutes}]$$
3. **Mandatory 45m Breaks Required**:
   $$N_{\text{breaks}} = \begin{cases} 0 & \text{if } T_{\text{drive}} \le \text{remaining\_continuous\_min} \\ 1 + \left\lfloor \frac{T_{\text{drive}} - \text{remaining\_continuous\_min} - 1}{270} \right\rfloor & \text{if } T_{\text{drive}} > \text{remaining\_continuous\_min} \end{cases}$$
4. **Daily Rest Required (11h / 660 min)**:
   $$\text{DailyRest} = \begin{cases} 660 & \text{if } T_{\text{drive}} > \text{remaining\_daily\_min} \\ 0 & \text{otherwise} \end{cases}$$
5. **Total Arrival Time**:
   $$\text{ETA} = \text{now} + T_{\text{drive}} + (N_{\text{breaks}} \times 45) + \text{DailyRest}$$

</specifics>

<deferred>
## Deferred Ideas

- Phase 92: Mini Program Builder telematics data source blocks and CAN-bus event triggers (PROG-01, PROG-02).
- Phase 92: AI Command Center Fleet Health Widget summarizing fleet-wide compliance violations and AI chart generation (TELE-04, PROG-03).
- Remote digital tachograph .DDD file download via remote authentication/company card hosting (out of scope for Phase 91 telematics ingestion).

</deferred>

---

*Phase: 91-advanced-compliance-eta-engine*  
*Context gathered: 2026-09-29*
