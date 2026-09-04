-- Migration: Phase 69 EDI 214 Shipment Status Milestones & Timestamps
-- Extends Loads and Stops collection schemas with tracking milestones, timestamps, and delay exceptions.
-- Apply after 063. Idempotent.

-- 1. Update Loads schema for existing companies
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
  {"id": "exception_reason", "name": "Exception Reason", "type": "text"}
]'::jsonb
WHERE name = 'Loads';

-- 2. Update Stops schema for existing companies
UPDATE data_collections
SET schema = '[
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
WHERE name = 'Stops';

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
      {"id": "exception_reason", "name": "Exception Reason", "type": "text"}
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
