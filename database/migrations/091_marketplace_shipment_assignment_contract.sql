-- Migration 091: Persist Marketplace asset assignments and their durable event intent.
-- Apply after 090_webhook_event_receipts.sql. Reapplying is safe; legacy assignment
-- metadata remains nullable so unverified historical rows are preserved as-is.

ALTER TYPE shipment_status ADD VALUE IF NOT EXISTS 'assigned';

ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS carrier_company_id UUID;

CREATE TABLE IF NOT EXISTS shipment_assignments (
  shipment_id UUID PRIMARY KEY,
  vehicle_id UUID,
  driver_id UUID,
  carrier_company_id UUID,
  booking_id UUID,
  assigned_by UUID,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add nullable metadata columns to installations that already created the legacy
-- relation out-of-band. NOT VALID preserves old rows with unverifiable references
-- while PostgreSQL still enforces each constraint for new or changed rows.
ALTER TABLE shipment_assignments
  ADD COLUMN IF NOT EXISTS shipment_id UUID,
  ADD COLUMN IF NOT EXISTS vehicle_id UUID,
  ADD COLUMN IF NOT EXISTS driver_id UUID,
  ADD COLUMN IF NOT EXISTS carrier_company_id UUID,
  ADD COLUMN IF NOT EXISTS booking_id UUID,
  ADD COLUMN IF NOT EXISTS assigned_by UUID,
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'shipments'::regclass
      AND conname = 'shipments_carrier_company_fk'
  ) THEN
    ALTER TABLE shipments
      ADD CONSTRAINT shipments_carrier_company_fk
      FOREIGN KEY (carrier_company_id) REFERENCES companies(id) ON DELETE SET NULL NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'shipment_assignments'::regclass
      AND conname = 'shipment_assignments_shipment_fk'
  ) THEN
    ALTER TABLE shipment_assignments
      ADD CONSTRAINT shipment_assignments_shipment_fk
      FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'shipment_assignments'::regclass
      AND conname = 'shipment_assignments_vehicle_fk'
  ) THEN
    ALTER TABLE shipment_assignments
      ADD CONSTRAINT shipment_assignments_vehicle_fk
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'shipment_assignments'::regclass
      AND conname = 'shipment_assignments_driver_fk'
  ) THEN
    ALTER TABLE shipment_assignments
      ADD CONSTRAINT shipment_assignments_driver_fk
      FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE SET NULL NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'shipment_assignments'::regclass
      AND conname = 'shipment_assignments_carrier_fk'
  ) THEN
    ALTER TABLE shipment_assignments
      ADD CONSTRAINT shipment_assignments_carrier_fk
      FOREIGN KEY (carrier_company_id) REFERENCES companies(id) ON DELETE SET NULL NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'shipment_assignments'::regclass
      AND conname = 'shipment_assignments_booking_fk'
  ) THEN
    ALTER TABLE shipment_assignments
      ADD CONSTRAINT shipment_assignments_booking_fk
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'shipment_assignments'::regclass
      AND conname = 'shipment_assignments_assigned_by_fk'
  ) THEN
    ALTER TABLE shipment_assignments
      ADD CONSTRAINT shipment_assignments_assigned_by_fk
      FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS shipment_assignments_carrier_idx
  ON shipment_assignments (carrier_company_id, assigned_at DESC);
CREATE INDEX IF NOT EXISTS shipment_assignments_booking_idx
  ON shipment_assignments (booking_id)
  WHERE booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bookings_confirmed_assignment_idx
  ON bookings (shipment_id, shipper_company_id, carrier_company_id)
  WHERE status = 'confirmed';
