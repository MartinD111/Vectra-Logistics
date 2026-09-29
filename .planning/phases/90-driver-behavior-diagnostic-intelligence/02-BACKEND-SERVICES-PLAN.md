---
wave: 2
depends_on: ["01-DB-SCHEMA-PLAN.md"]
files_modified:
  - apps/api/src/domains/fleet/telematics-ingress.service.ts
  - apps/api/src/domains/fleet/telematics.api.ts
  - apps/api/src/domains/fleet/telematics.controller.ts
  - apps/api/src/domains/fleet/telematics.routes.ts
autonomous: true
---

# 02-BACKEND-SERVICES-PLAN

## Task 1: Ingress Safety Event Detection
Implement harsh braking, acceleration, and speeding detection inside `telematics-ingress.service.ts`.

<read_first>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `apps/api/src/domains/fleet/exceptions.service.ts`
- `apps/api/src/domains/projects/records.repository.ts` (to find active driver for a vehicle)
</read_first>

<action>
Modify `apps/api/src/domains/fleet/telematics-ingress.service.ts` `processPayload`:
1. **Determine Active Driver**: Query the `recordsRepository` (Loads collection where `assigned_vehicle_id` matches the incoming vehicle) to find the current `driver_id`. If no active driver, skip safety event logging but still process vitals.
2. **Speeding Detection**:
   - Track consecutive pings where `speed_kmh > 90`. If duration exceeds 10s, insert a `speeding` event into `driver_safety_events`.
3. **Harsh Braking & Acceleration**:
   - Compare `speed_kmh` with the previous ping's speed in the cache (`telematicsIngressRepository.getVitals`).
   - If $\Delta \text{speed} < -15\text{ km/h in } \le 1\text{ second}$ (or proportional over time delta), log `harsh_braking`.
   - If $\Delta \text{speed} > 12\text{ km/h in } \le 1\text{ second}$, log `rapid_acceleration`.
4. Add simple insertion logic using `db.query` for the events.
</action>

<acceptance_criteria>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` contains `INSERT INTO driver_safety_events`
- `telematics-ingress.service.ts` handles speeding, harsh braking, and rapid acceleration logic
</acceptance_criteria>

## Task 2: DTC Dictionary & Exception Radar Escalation
Process incoming DTC codes and escalate critical ones.

<read_first>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `apps/api/src/domains/fleet/exceptions.service.ts`
</read_first>

<action>
In `apps/api/src/domains/fleet/telematics-ingress.service.ts`:
1. Add a hardcoded mapping or helper function for common DTCs (e.g., `SPN 100 FMI 1` or `P0087` -> critical, `P0300` -> warning). 
2. In `processPayload`, when `dtc_codes` are present in the payload:
   - Map them to `DtcCode` objects.
   - If any mapped DTC is `critical`, call `exceptionsService.create` with `kind: 'engine_fault'`, `severity: 'critical'`, `vehicleId`, and a descriptive message.
   - Emit a real-time event to `company:${companyId}` using `bus.emitToRoom('telematics.dtc.alert', data)`.
3. Save the mapped `DtcCode[]` array onto the `TelematicsVehicle` vitals cache.
</action>

<acceptance_criteria>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` contains a call to `exceptionsService.create`
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` contains `bus.emitToRoom` for DTC alerts
- `dtc_codes` are parsed and categorised into severities
</acceptance_criteria>

## Task 3: Maintenance Odometer Tracking
Track odometer readings against maintenance schedules.

<read_first>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`
</read_first>

<action>
In `apps/api/src/domains/fleet/telematics-ingress.service.ts` `processPayload`:
1. Check `payload.odometer_km` against milestones: A-Service (40k), B-Service (80k), C-Service (150k).
2. For each milestone $M$, let remainder $R = \text{odometer\_km} \pmod M$. 
   - If $R > M \times 0.9$ (i.e. within 10% of milestone), the service is `upcoming`.
   - If $R$ is close to 0 but slightly past (e.g., just crossed $M$), status is `due`.
3. If a new milestone threshold is crossed, execute an `INSERT` into `vehicle_maintenance_records` if one doesn't exist for this milestone cycle.
4. Attach `nextServiceDueKm` to the vehicle vitals cache.
</action>

<acceptance_criteria>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` contains `INSERT INTO vehicle_maintenance_records`
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` calculates A, B, and C service milestones
</acceptance_criteria>

## Task 4: Expose APIs for Frontend
Add endpoints to fetch driver scorecards and vehicle DTC/maintenance details.

<read_first>
- `apps/api/src/domains/fleet/telematics.controller.ts`
- `apps/api/src/domains/fleet/telematics.routes.ts`
</read_first>

<action>
1. Create `getDriverScorecard` in `telematics.controller.ts` which runs a `db.query` to aggregate `driver_safety_events` in the last 30 days and calculates the score using the formula:
   $Score = 100 - \min(100, (3.5 \cdot E_b + 2.5 \cdot E_a + 2.5 \cdot E_s + 1.5 \cdot E_i) \times \frac{100}{\max(10, km\_driven)})$
2. Expose `GET /drivers/:id/scorecard` in `telematics.routes.ts`.
3. Create `getVehicleDiagnostics` in `telematics.controller.ts` to fetch maintenance records and current DTCs.
4. Expose `GET /vehicles/:id/diagnostics` in `telematics.routes.ts`.
</action>

<acceptance_criteria>
- `apps/api/src/domains/fleet/telematics.controller.ts` contains `getDriverScorecard` function
- `apps/api/src/domains/fleet/telematics.routes.ts` registers `GET /drivers/:id/scorecard`
- Formula multipliers (3.5, 2.5, 1.5) are present in the SQL or JS logic
</acceptance_criteria>

## Requirements
SAFE-01, SAFE-02, DIAG-01, DIAG-02, DIAG-03
