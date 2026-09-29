---
wave: 1
depends_on: []
files_modified:
  - database/migrations/086_driver_safety_and_diagnostics.sql
  - apps/api/src/domains/fleet/telematics.types.ts
autonomous: true
---

# 01-DB-SCHEMA-PLAN

## Task 1: Create SQL Migration for Safety & Maintenance
Create the SQL migration file to store driver safety events and vehicle maintenance records.

<read_first>
- `database/migrations/086_driver_safety_and_diagnostics.sql` (Will be created)
- `database/migrations/081_vehicle_telemetry_ingress.sql` (For reference to `vehicle_telemetry_readings` table and foreign keys)
</read_first>

<action>
Create `database/migrations/086_driver_safety_and_diagnostics.sql` with the following:
1. `CREATE TABLE IF NOT EXISTS driver_safety_events`:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE`
   - `driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE CASCADE`
   - `vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE`
   - `event_type TEXT NOT NULL` (e.g., 'harsh_braking', 'rapid_acceleration', 'speeding', 'idle_prolonged')
   - `severity_value NUMERIC` (e.g., delta speed, max speed)
   - `occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Index on `(company_id, driver_id, occurred_at)`

2. `CREATE TABLE IF NOT EXISTS vehicle_maintenance_records`:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE`
   - `vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE`
   - `service_type TEXT NOT NULL` (e.g., 'A-Service', 'B-Service', 'C-Service')
   - `target_odometer_km BIGINT NOT NULL`
   - `status TEXT NOT NULL` (e.g., 'upcoming', 'due', 'overdue', 'completed')
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Index on `(company_id, vehicle_id, status)`

Ensure it contains idempotency checks and standard Vectra headers.
</action>

<acceptance_criteria>
- `database/migrations/086_driver_safety_and_diagnostics.sql` contains `CREATE TABLE IF NOT EXISTS driver_safety_events`
- `database/migrations/086_driver_safety_and_diagnostics.sql` contains `CREATE TABLE IF NOT EXISTS vehicle_maintenance_records`
- Both tables include `company_id` with `REFERENCES companies(id) ON DELETE CASCADE`
</acceptance_criteria>

## Task 2: Define Types in API
Update the API types to reflect the new database tables and data structures.

<read_first>
- `apps/api/src/domains/fleet/telematics.types.ts`
</read_first>

<action>
In `apps/api/src/domains/fleet/telematics.types.ts`, add the following types/interfaces:
1. `DriverSafetyEventRow` corresponding to `driver_safety_events`.
2. `VehicleMaintenanceRow` corresponding to `vehicle_maintenance_records`.
3. `DriverSafetyScorecard` interface:
   - `driverId: string`
   - `score: number` (0-100)
   - `eventsCount: { harshBraking: number, rapidAcceleration: number, speeding: number, idleProlonged: number }`
   - `kmDriven: number`
4. Update `TelematicsVehicle` to optionally include `activeDtc?: DtcCode[]` and `safetyScore?: number` and `nextServiceDueKm?: number`.
5. Define `DtcCode` interface: `{ code: string, description: string, severity: 'critical' | 'warning' | 'info' }`.
</action>

<acceptance_criteria>
- `apps/api/src/domains/fleet/telematics.types.ts` exports `DriverSafetyEventRow`
- `apps/api/src/domains/fleet/telematics.types.ts` exports `VehicleMaintenanceRow`
- `apps/api/src/domains/fleet/telematics.types.ts` exports `DriverSafetyScorecard`
- `TelematicsVehicle` in `telematics.types.ts` contains `activeDtc?: DtcCode[]`
</acceptance_criteria>

## Verification
- Run `psql` to execute the migration (if a DB connection is active, or use syntax check).
- Run `tsc --noEmit` to verify type definitions.

## Requirements
SAFE-01, SAFE-02, DIAG-03
