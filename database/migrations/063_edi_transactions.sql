-- Migration: Phase 68 EDI Transactions & Tender Lifecycle
-- Creates table edi_transactions for ANSI ASC X12 audit trail and adds tender attributes to Loads collection.
-- Apply after 062. Idempotent.

-- 1. Create edi_transactions table
CREATE TABLE IF NOT EXISTS edi_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('204', '990', '214', '210')),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'generated', 'sent', 'received', 'processed', 'accepted', 'declined', 'error')),
  control_number TEXT NOT NULL,
  sender_id TEXT,
  receiver_id TEXT,
  carrier_scac TEXT,
  load_id UUID,
  raw_edi TEXT NOT NULL,
  parsed_payload JSONB DEFAULT '{}',
  ack_status TEXT DEFAULT 'none' CHECK (ack_status IN ('none', 'pending', 'accepted', 'declined')),
  errors JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS edi_transactions_company_idx
  ON edi_transactions (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS edi_transactions_load_idx
  ON edi_transactions (company_id, load_id);

CREATE INDEX IF NOT EXISTS edi_transactions_control_idx
  ON edi_transactions (company_id, control_number);

-- 2. Update Loads schema for existing companies to include tender status & attributes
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
  {"id": "tender_rejection_reason", "name": "Tender Rejection Reason", "type": "text"}
]'::jsonb
WHERE name = 'Loads';

-- 3. Update Carriers schema for existing companies to include SCAC
UPDATE data_collections
SET schema = '[
  {"id": "name", "name": "Carrier Name", "type": "text"},
  {"id": "scac", "name": "SCAC", "type": "text"},
  {"id": "mc_number", "name": "MC Number", "type": "text"},
  {"id": "status", "name": "Status", "type": "select"}
]'::jsonb
WHERE name = 'Carriers';

-- 4. Update seed function to guarantee newly created companies receive full schemas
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
      {"id": "tender_rejection_reason", "name": "Tender Rejection Reason", "type": "text"}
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
