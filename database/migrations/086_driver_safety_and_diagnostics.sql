-- Migration: 086_driver_safety_and_diagnostics.sql
-- Description: Driver Behavior & Diagnostic Intelligence (Phase 90)
-- Tables for driver safety events (harsh braking, rapid acceleration, speeding) and vehicle maintenance records.

CREATE TABLE IF NOT EXISTS driver_safety_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  driver_id UUID REFERENCES drivers(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  severity_value NUMERIC,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_driver_safety_events_company_driver_time
  ON driver_safety_events (company_id, driver_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_driver_safety_events_company_vehicle_time
  ON driver_safety_events (company_id, vehicle_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS vehicle_maintenance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL,
  target_odometer_km BIGINT NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_maintenance_company_vehicle_status
  ON vehicle_maintenance_records (company_id, vehicle_id, status);
