-- Fleet overview evidence provenance. Historical data is deliberately unverified.
ALTER TABLE vehicle_telemetry_readings
  ADD COLUMN IF NOT EXISTS source_provenance TEXT NOT NULL DEFAULT 'unverified';

ALTER TABLE driver_safety_events
  ADD COLUMN IF NOT EXISTS source_provenance TEXT NOT NULL DEFAULT 'unverified';

UPDATE vehicle_telemetry_readings
SET source_provenance = 'unverified'
WHERE source_provenance IS NULL OR source_provenance NOT IN ('verified_live', 'demo', 'unverified');

UPDATE driver_safety_events
SET source_provenance = 'unverified'
WHERE source_provenance IS NULL OR source_provenance NOT IN ('verified_live', 'demo', 'unverified');

ALTER TABLE vehicle_telemetry_readings
  DROP CONSTRAINT IF EXISTS vehicle_telemetry_readings_source_provenance_check;
ALTER TABLE vehicle_telemetry_readings
  ADD CONSTRAINT vehicle_telemetry_readings_source_provenance_check
  CHECK (source_provenance IN ('verified_live', 'demo', 'unverified'));

ALTER TABLE driver_safety_events
  DROP CONSTRAINT IF EXISTS driver_safety_events_source_provenance_check;
ALTER TABLE driver_safety_events
  ADD CONSTRAINT driver_safety_events_source_provenance_check
  CHECK (source_provenance IN ('verified_live', 'demo', 'unverified'));
