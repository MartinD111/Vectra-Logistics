-- Migration: 073_ltl_collection_bridge.sql
-- Phase 73: Logistics Collection Bridge & Multi-Dimensional Capacity
-- Expands Shipments, Loads, and Stops data_collections schemas with coordinates and multi-dimensional capacity.
-- Updates ltl_suggestions to reference collection_records (shipment_id, load_id).
-- Apply after 066. Idempotent.

-- 1. Update Shipments schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "reference", "name": "Reference", "type": "text"},
  {"id": "origin", "name": "Origin", "type": "text"},
  {"id": "destination", "name": "Destination", "type": "text"},
  {"id": "origin_lat", "name": "Origin Latitude", "type": "number"},
  {"id": "origin_lng", "name": "Origin Longitude", "type": "number"},
  {"id": "dest_lat", "name": "Destination Latitude", "type": "number"},
  {"id": "dest_lng", "name": "Destination Longitude", "type": "number"},
  {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
  {"id": "weight", "name": "Weight (kg)", "type": "number"},
  {"id": "pallets", "name": "Pallets", "type": "number"},
  {"id": "volume_m3", "name": "Volume (m3)", "type": "number"},
  {"id": "offered_rate_eur", "name": "Offered Rate (EUR)", "type": "number"},
  {"id": "force_ftl", "name": "Force FTL", "type": "checkbox"},
  {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
  {"id": "load", "name": "Load", "type": "relation"},
  {"id": "client", "name": "Client", "type": "relation"}
]'::jsonb
WHERE name = 'Shipments';

-- 2. Update Loads schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "load_number", "name": "Load Number", "type": "text"},
  {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
  {"id": "vehicle_preset", "name": "Vehicle Preset", "type": "select", "options": ["semi_trailer_24t", "rigid_18t", "van_3_5t", "custom"]},
  {"id": "max_weight_kg", "name": "Max Weight (kg)", "type": "number"},
  {"id": "max_pallets", "name": "Max Pallets", "type": "number"},
  {"id": "max_volume_m3", "name": "Max Volume (m3)", "type": "number"},
  {"id": "carrier", "name": "Carrier", "type": "relation"},
  {"id": "driver", "name": "Driver", "type": "relation"},
  {"id": "vehicle_plate", "name": "Vehicle Plate", "type": "text"},
  {"id": "shipments", "name": "Shipments", "type": "relation"},
  {"id": "stops", "name": "Stops", "type": "relation"}
]'::jsonb
WHERE name = 'Loads';

-- 3. Update Stops schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "location_name", "name": "Location Name", "type": "text"},
  {"id": "address", "name": "Address", "type": "text"},
  {"id": "lat", "name": "Latitude", "type": "number"},
  {"id": "lng", "name": "Longitude", "type": "number"},
  {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
  {"id": "stop_type", "name": "Stop Type", "type": "select", "options": ["pickup", "delivery", "relay"]},
  {"id": "sequence_index", "name": "Sequence", "type": "number"},
  {"id": "status", "name": "Status", "type": "select", "options": ["pending", "arrived", "departed", "completed"]},
  {"id": "eta", "name": "ETA", "type": "text"},
  {"id": "manual_override", "name": "Manual Override", "type": "checkbox"},
  {"id": "load", "name": "Load", "type": "relation"},
  {"id": "shipment", "name": "Shipment", "type": "relation"}
]'::jsonb
WHERE name = 'Stops';

-- 4. Replace seed function to ensure all new companies receive complete schemas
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
      {"id": "origin_lat", "name": "Origin Latitude", "type": "number"},
      {"id": "origin_lng", "name": "Origin Longitude", "type": "number"},
      {"id": "dest_lat", "name": "Destination Latitude", "type": "number"},
      {"id": "dest_lng", "name": "Destination Longitude", "type": "number"},
      {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
      {"id": "weight", "name": "Weight (kg)", "type": "number"},
      {"id": "pallets", "name": "Pallets", "type": "number"},
      {"id": "volume_m3", "name": "Volume (m3)", "type": "number"},
      {"id": "offered_rate_eur", "name": "Offered Rate (EUR)", "type": "number"},
      {"id": "force_ftl", "name": "Force FTL", "type": "checkbox"},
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
      {"id": "vehicle_preset", "name": "Vehicle Preset", "type": "select", "options": ["semi_trailer_24t", "rigid_18t", "van_3_5t", "custom"]},
      {"id": "max_weight_kg", "name": "Max Weight (kg)", "type": "number"},
      {"id": "max_pallets", "name": "Max Pallets", "type": "number"},
      {"id": "max_volume_m3", "name": "Max Volume (m3)", "type": "number"},
      {"id": "carrier", "name": "Carrier", "type": "relation"},
      {"id": "driver", "name": "Driver", "type": "relation"},
      {"id": "vehicle_plate", "name": "Vehicle Plate", "type": "text"},
      {"id": "shipments", "name": "Shipments", "type": "relation"},
      {"id": "stops", "name": "Stops", "type": "relation"}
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
      {"id": "lat", "name": "Latitude", "type": "number"},
      {"id": "lng", "name": "Longitude", "type": "number"},
      {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
      {"id": "stop_type", "name": "Stop Type", "type": "select", "options": ["pickup", "delivery", "relay"]},
      {"id": "sequence_index", "name": "Sequence", "type": "number"},
      {"id": "status", "name": "Status", "type": "select", "options": ["pending", "arrived", "departed", "completed"]},
      {"id": "eta", "name": "ETA", "type": "text"},
      {"id": "manual_override", "name": "Manual Override", "type": "checkbox"},
      {"id": "load", "name": "Load", "type": "relation"},
      {"id": "shipment", "name": "Shipment", "type": "relation"}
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

-- 5. Adapt ltl_suggestions to link directly to collection_records
ALTER TABLE ltl_suggestions ALTER COLUMN partial_load_id DROP NOT NULL;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS shipment_id UUID REFERENCES collection_records(id) ON DELETE CASCADE;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS load_id UUID REFERENCES collection_records(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS ltl_suggestions_shipment_idx ON ltl_suggestions (shipment_id);
CREATE INDEX IF NOT EXISTS ltl_suggestions_load_idx ON ltl_suggestions (load_id);
CREATE UNIQUE INDEX IF NOT EXISTS ltl_suggestions_shipment_uniq ON ltl_suggestions (shipment_id) WHERE status = 'suggested';
