-- Migration: Phase 71 Dispatch Outbox Events, Equipment Assignment & Webhooks
-- Extends Loads collection schema with tractor/trailer equipment and creates webhook subscriptions & delivery logs.
-- Apply after 065. Idempotent.

-- 1. Update Loads schema for existing companies: append tractor_plate, trailer_plate, carrier_email, driver_email, assigned_at, assigned_by, dispatched_at, completed_at
UPDATE data_collections
SET schema = schema || '[
  {"id": "tractor_plate", "name": "Tractor Plate", "type": "text"},
  {"id": "trailer_plate", "name": "Trailer Plate", "type": "text"},
  {"id": "carrier_email", "name": "Carrier Email", "type": "text"},
  {"id": "driver_email", "name": "Driver Email", "type": "text"},
  {"id": "assigned_at", "name": "Assigned At", "type": "text"},
  {"id": "assigned_by", "name": "Assigned By", "type": "text"},
  {"id": "dispatched_at", "name": "Dispatched At", "type": "text"},
  {"id": "completed_at", "name": "Completed At", "type": "text"}
]'::jsonb
WHERE name = 'Loads'
AND NOT (schema @> '[{"id": "tractor_plate"}]'::jsonb);

-- 2. Create Webhook Subscriptions table for outbound dispatch event publication
CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  events TEXT[] NOT NULL DEFAULT '{"dispatch.*"}',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS webhook_subscriptions_company_idx
  ON webhook_subscriptions (company_id)
  WHERE enabled = TRUE;

-- 3. Create Webhook Delivery Logs table
CREATE TABLE IF NOT EXISTS webhook_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES webhook_subscriptions(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL,
  event_id UUID,
  status TEXT NOT NULL CHECK (status IN ('delivered', 'failed')),
  status_code INTEGER,
  error_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS webhook_delivery_logs_recent_idx
  ON webhook_delivery_logs (company_id, subscription_id, created_at DESC);

-- 4. Update seed function to guarantee newly created companies receive full schemas including equipment fields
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

  -- Insert Loads (With full equipment and lifecycle attributes)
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
      {"id": "tractor_plate", "name": "Tractor Plate", "type": "text"},
      {"id": "trailer_plate", "name": "Trailer Plate", "type": "text"},
      {"id": "carrier_email", "name": "Carrier Email", "type": "text"},
      {"id": "driver_email", "name": "Driver Email", "type": "text"},
      {"id": "assigned_at", "name": "Assigned At", "type": "text"},
      {"id": "assigned_by", "name": "Assigned By", "type": "text"},
      {"id": "dispatched_at", "name": "Dispatched At", "type": "text"},
      {"id": "completed_at", "name": "Completed At", "type": "text"},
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
