---
wave: 1
depends_on: []
files_modified:
  - apps/api/src/domains/connectors/codecs/teltonikaCodec.ts
  - apps/api/src/domains/fleet/telematics.types.ts
  - apps/api/src/domains/fleet/telematics-ingress.service.ts
autonomous: true
---

# 01-BACKEND-COMPLIANCE-ETA-PLAN

## Task 1: Update Telematics Codecs & Types for Tachograph State
Extend the telemetry parsing logic to extract tachograph card presence and mode.

<read_first>
- `apps/api/src/domains/fleet/telematics.types.ts`
- `apps/api/src/domains/connectors/codecs/teltonikaCodec.ts`
- `.planning/phases/91-advanced-compliance-eta-engine/91-CONTEXT.md`
</read_first>

<action>
1. Edit `apps/api/src/domains/fleet/telematics.types.ts`:
   - Add `driver_card_present: boolean | null` and `driver_card_id: string | null` to `TelemetryRecord` interface.
   - Add `tachograph_mode: 'rest' | 'work' | 'drive' | 'available' | null` to `TelemetryRecord`.
2. Edit `apps/api/src/domains/connectors/codecs/teltonikaCodec.ts`:
   - Locate the 1-byte, 2-byte, 4-byte, and variable-length IO parsing blocks.
   - For IO 155 (Tachograph Driver 1 state), map the value: 0 -> 'rest', 1 -> 'available', 2 -> 'work', 3 -> 'drive'.
   - For IO 156 or 205 or variable-length Driver 1 ID (often string/hex), parse it into `driver_card_id`. If the ID is empty or zeroes, set `driver_card_present = false`, otherwise `true`.
   - Ensure the parsed values are included in the returned `TelemetryRecord` objects.
</action>

## Task 2: Implement Missing Driver Card Alerts (ING-02)
Add dwell-filtered alerts for missing driver cards when the vehicle moves.

<read_first>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `apps/api/src/domains/fleet/exceptions.service.ts`
</read_first>

<action>
1. In `telematics-ingress.service.ts`, add a method `processDriverCardCompliance(companyId: string, vehicle: TelematicsVehicle, record: TelemetryRecord, nowMs = Date.now())`.
2. Use an in-memory or Redis-based dwell tracker (e.g., `telemetry:card_missing_dwell:{companyId}:{vehicle.id}`) to track if `record.speed_kmh > 5` and `record.driver_card_present === false`.
3. If movement sustains for >= 15 seconds:
   - Check if the alert is throttled in Redis (key: `telemetry:alert_card_missing:{companyId}:{vehicle.id}`). If not:
     - Check if the vehicle has an active load (use `recordsRepository.findRecords` or equivalent by plate).
     - If assigned to a driver: create `aetr_violation` exception with severity `critical`.
     - If unassigned: create `aetr_violation` exception with severity `warning`.
   - Set the throttle key in Redis with 900s TTL.
   - Clear the dwell tracker.
4. If speed drops below 5 km/h or card is inserted, clear the dwell tracker.
5. Invoke this method inside `handleIngress` after updating live vitals.
</action>

## Task 3: Implement Rest Period Movement & Tampering Detection (ING-03)
Differentiate between minor idling for AC/heating and strict vehicle movement during rest periods.

<read_first>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`
</read_first>

<action>
1. Add a method `processRestPeriodCompliance(companyId: string, vehicle: TelematicsVehicle, record: TelemetryRecord, nowMs = Date.now())`.
2. Check if `record.tachograph_mode === 'rest'`. If so:
   - **Critical Movement**: If `record.speed_kmh > 5`, check throttle `telemetry:alert_rest_violation:{...}`. If not set, create a `critical` exception "AETR Rest Interrupted: Movement detected" and throttle for 900s. (Reset continuous rest tracker if applicable).
   - **Stationary Idling Warning**: If `record.speed_kmh <= 5` and `record.is_idling === true`, track idle duration in rest (e.g., in Redis or memory). If idling > 10 minutes continuously, create a `warning` exception "Prolonged Engine Activity during Rest" (if not throttled).
3. If tachograph mode changes from 'rest' to something else, clear the rest idle trackers.
4. Call this method in `handleIngress`.
</action>

## Task 4: Implement Dynamic ETA with AETR Rest Stacking (ETA-01)
Calculate and persist the dynamic ETA factoring in mandatory breaks based on live speed.

<read_first>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `apps/api/src/domains/fleet/telematics.service.ts` (for `aetrFor`)
</read_first>

<action>
1. Add a method `processDynamicEta(companyId: string, vehicle: TelematicsVehicle, record: TelemetryRecord, activeLoad: RecordRow)`.
2. Compute $V_{\text{eff}} = \min(85, \max(50, record.speed\_kmh))$ or a rolling average.
3. Compute $T_{\text{drive}} = (remaining\_km / V_{\text{eff}}) \times 60$.
4. Get AETR limits from `aetrFor(continuous, daily, weekly)` (you can fetch driver compliance stats or simulate them for the vehicle).
5. Add 45 min for each 270 min block required beyond `remaining_continuous_min`.
6. Add 660 min if $T_{\text{drive}} > remaining\_daily\_min$.
7. Persist to the load (`props.calculated_eta`, `props.eta_aetr_delay_min`, `props.eta_rest_explanation`) and emit `telematics.eta.updated`.
</action>
