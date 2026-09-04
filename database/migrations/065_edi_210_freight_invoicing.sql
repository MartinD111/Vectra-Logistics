-- Migration: Phase 70 EDI 210 Freight Invoicing & Load Billing Attributes
-- Extends invoices table and Loads collection schema with freight billing, accessorial charges, and EDI 210 status.
-- Apply after 064. Idempotent.

-- 1. Extend invoices table with load and EDI references
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS load_id UUID;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS edi_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS freight_charge NUMERIC(12, 2) DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fuel_surcharge NUMERIC(12, 2) DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS accessorial_charges JSONB DEFAULT '[]';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS line_items JSONB DEFAULT '[]';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS carrier_scac TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS bill_to_name TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS bill_to_address TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_terms TEXT DEFAULT 'PP';

CREATE INDEX IF NOT EXISTS invoices_load_idx ON invoices (company_id, load_id);

-- 2. Update Loads schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "load_number", "name": "Load Number", "type": "text"},
  {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
  {"id": "carrier", "name": "Carrier", "type": "relation"},
  {"id": "driver", "name": "Driver", "type": "relation"},
  {"id": "vehicle_plate", "name": "Vehicle Plate", "type": "text"},
  {"id": "shipments", "name": "Shipments", "type": "relation"},
  {"id": "stops", "name": "Stops", "type": "relation"},
  {"id": "tender_status", "name": "Tender Status", "type": "select", "options": ["none", "tendered", "accepted", "declined", "cancelled"]},
  {"id": "tender_carrier_scac", "name": "Tendered SCAC", "type": "text"},
  {"id": "tender_response_at", "name": "Tender Response Timestamp", "type": "text"},
  {"id": "tender_rejection_reason", "name": "Tender Rejection Reason", "type": "text"},
  {"id": "tracking_milestones", "name": "Tracking Milestones", "type": "json"},
  {"id": "last_status_code", "name": "Last Status Code", "type": "text"},
  {"id": "last_status_at", "name": "Last Status Timestamp", "type": "text"},
  {"id": "last_location", "name": "Last Location", "type": "text"},
  {"id": "exception_flag", "name": "Exception Flag", "type": "checkbox"},
  {"id": "exception_reason", "name": "Exception Reason", "type": "text"},
  {"id": "agreed_rate", "name": "Agreed Freight Rate", "type": "number"},
  {"id": "fuel_surcharge_pct", "name": "Fuel Surcharge (%)", "type": "number"},
  {"id": "fuel_surcharge_amount", "name": "Fuel Surcharge Amount", "type": "number"},
  {"id": "detention_fee", "name": "Detention Fee", "type": "number"},
  {"id": "tolls_fee", "name": "Tolls Fee", "type": "number"},
  {"id": "layover_fee", "name": "Layover Fee", "type": "number"},
  {"id": "other_accessorial_fees", "name": "Other Accessorials", "type": "number"},
  {"id": "total_freight_amount", "name": "Total Freight Amount", "type": "number"},
  {"id": "invoice_id", "name": "Invoice ID", "type": "text"},
  {"id": "invoice_number", "name": "Invoice Number", "type": "text"},
  {"id": "invoice_date", "name": "Invoice Date", "type": "text"},
  {"id": "invoice_status", "name": "Invoice Status", "type": "select", "options": ["unbilled", "drafted", "invoiced", "paid"]},
  {"id": "edi_210_status", "name": "EDI 210 Status", "type": "select", "options": ["none", "generated", "sent", "processed", "error"]},
  {"id": "edi_210_control_number", "name": "EDI 210 Control Number", "type": "text"}
]'::jsonb
WHERE name = 'Loads';

-- 3. Update seed function to guarantee newly created companies receive full schemas
CREATE OR REPLACE FUNCTION seed_logistics_collections()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert Shipments
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Shipments',
    '[
      {"id": "reference", "name": "Reference", "type": "text"},
      {"id": "origin", "name": "Origin", "type": "text"},
      {"id": "destination", "name": "Destination", "type": "text"},
      {"id": "weight", "name": "Weight (kg)", "type": "number"},
      {"id": "pallets", "name": "Pallets", "type": "number"},
      {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
      {"id": "load", "name": "Load", "type": "relation"},
      {"id": "client", "name": "Client", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Carriers
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Carriers',
    '[
      {"id": "name", "name": "Carrier Name", "type": "text"},
      {"id": "scac", "name": "SCAC", "type": "text"},
      {"id": "mc_number", "name": "MC Number", "type": "text"},
      {"id": "status", "name": "Status", "type": "select"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Drivers
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Drivers',
    '[
      {"id": "name", "name": "Driver Name", "type": "text"},
      {"id": "phone", "name": "Phone", "type": "text"},
      {"id": "status", "name": "Status", "type": "select"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Loads
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Loads',
    '[
      {"id": "load_number", "name": "Load Number", "type": "text"},
      {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
      {"id": "carrier", "name": "Carrier", "type": "relation"},
      {"id": "driver", "name": "Driver", "type": "relation"},
      {"id": "vehicle_plate", "name": "Vehicle Plate", "type": "text"},
      {"id": "shipments", "name": "Shipments", "type": "relation"},
      {"id": "stops", "name": "Stops", "type": "relation"},
      {"id": "tender_status", "name": "Tender Status", "type": "select", "options": ["none", "tendered", "accepted", "declined", "cancelled"]},
      {"id": "tender_carrier_scac", "name": "Tendered SCAC", "type": "text"},
      {"id": "tender_response_at", "name": "Tender Response Timestamp", "type": "text"},
      {"id": "tender_rejection_reason", "name": "Tender Rejection Reason", "type": "text"},
      {"id": "tracking_milestones", "name": "Tracking Milestones", "type": "json"},
      {"id": "last_status_code", "name": "Last Status Code", "type": "text"},
      {"id": "last_status_at", "name": "Last Status Timestamp", "type": "text"},
      {"id": "last_location", "name": "Last Location", "type": "text"},
      {"id": "exception_flag", "name": "Exception Flag", "type": "checkbox"},
      {"id": "exception_reason", "name": "Exception Reason", "type": "text"},
      {"id": "agreed_rate", "name": "Agreed Freight Rate", "type": "number"},
      {"id": "fuel_surcharge_pct", "name": "Fuel Surcharge (%)", "type": "number"},
      {"id": "fuel_surcharge_amount", "name": "Fuel Surcharge Amount", "type": "number"},
      {"id": "detention_fee", "name": "Detention Fee", "type": "number"},
      {"id": "tolls_fee", "name": "Tolls Fee", "type": "number"},
      {"id": "layover_fee", "name": "Layover Fee", "type": "number"},
      {"id": "other_accessorial_fees", "name": "Other Accessorials", "type": "number"},
      {"id": "total_freight_amount", "name": "Total Freight Amount", "type": "number"},
      {"id": "invoice_id", "name": "Invoice ID", "type": "text"},
      {"id": "invoice_number", "name": "Invoice Number", "type": "text"},
      {"id": "invoice_date", "name": "Invoice Date", "type": "text"},
      {"id": "invoice_status", "name": "Invoice Status", "type": "select", "options": ["unbilled", "drafted", "invoiced", "paid"]},
      {"id": "edi_210_status", "name": "EDI 210 Status", "type": "select", "options": ["none", "generated", "sent", "processed", "error"]},
      {"id": "edi_210_control_number", "name": "EDI 210 Control Number", "type": "text"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Stops
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Stops',
    '[
      {"id": "location_name", "name": "Location Name", "type": "text"},
      {"id": "address", "name": "Address", "type": "text"},
      {"id": "stop_type", "name": "Stop Type", "type": "select", "options": ["pickup", "delivery", "relay"]},
      {"id": "sequence_index", "name": "Sequence", "type": "number"},
      {"id": "status", "name": "Status", "type": "select", "options": ["pending", "arrived", "departed", "completed"]},
      {"id": "eta", "name": "ETA", "type": "text"},
      {"id": "manual_override", "name": "Manual Override", "type": "checkbox"},
      {"id": "arrived_at", "name": "Arrived Timestamp", "type": "text"},
      {"id": "departed_at", "name": "Departed Timestamp", "type": "text"},
      {"id": "completed_at", "name": "Completed Timestamp", "type": "text"},
      {"id": "load", "name": "Load", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_seed_logistics_collections ON companies;

CREATE TRIGGER trigger_seed_logistics_collections
AFTER INSERT ON companies
FOR EACH ROW
EXECUTE FUNCTION seed_logistics_collections();
