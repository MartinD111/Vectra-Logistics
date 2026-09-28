-- Migration: 081_vehicle_telemetry_ingress.sql
-- Description: Telemetry Ingress & Foundation (Phase 87)
-- Tables for raw/parsed CAN-bus telemetry readings, device mapping, and ingress audit.

CREATE TABLE IF NOT EXISTS vehicle_telemetry_readings (
  id SERIAL PRIMARY KEY,
  company_id UUID NOT NULL,
  vehicle_id UUID,
  device_imei VARCHAR(255),
  timestamp TIMESTAMPTZ,
  lat NUMERIC,
  lng NUMERIC,
  speed_kmh INT,
  rpm INT,
  fuel_pct INT,
  fuel_rate_lh NUMERIC,
  odometer_km BIGINT,
  engine_hours NUMERIC,
  coolant_temp_c INT,
  is_idling BOOLEAN,
  dtc_codes JSONB,
  raw_payload TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telemetry_company_vehicle_time
  ON vehicle_telemetry_readings (company_id, vehicle_id, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_telemetry_device_time
  ON vehicle_telemetry_readings (company_id, device_imei, timestamp DESC);

CREATE TABLE IF NOT EXISTS unmapped_telematics_devices (
  id SERIAL PRIMARY KEY,
  company_id UUID NOT NULL,
  device_imei VARCHAR(255) NOT NULL,
  last_seen_at TIMESTAMPTZ,
  last_payload TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unmapped_company_imei_key UNIQUE (company_id, device_imei)
);

CREATE INDEX IF NOT EXISTS idx_unmapped_devices_company_imei
  ON unmapped_telematics_devices (company_id, device_imei);

-- Ensure vehicles table has device_imei column for hardware mapping
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS device_imei VARCHAR(255);
CREATE INDEX IF NOT EXISTS idx_vehicles_device_imei ON vehicles (company_id, device_imei);
