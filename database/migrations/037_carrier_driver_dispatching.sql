-- Migration: Phase 44 Carrier & Driver Dispatching
-- Add Carrier/Driver fields to Loads and create Stops collection.
-- Apply after 036. Idempotent.

-- 1. Update existing Loads schema to include Carrier, Driver, and Stops
UPDATE data_collections
SET schema = schema || '[{"id": "carrier_name", "name": "Carrier Name", "type": "text"}, {"id": "driver_name", "name": "Driver Name", "type": "text"}, {"id": "stops", "name": "Stops", "type": "relation"}]'::jsonb
WHERE name = 'Loads'
AND NOT (schema @> '[{"id": "carrier_name"}]'::jsonb);

-- 2. Seed Stops collection for existing companies
INSERT INTO data_collections (id, company_id, name, schema)
SELECT 
  gen_random_uuid(), 
  id, 
  'Stops', 
  '[{"id": "location_name", "name": "Location Name", "type": "text"}, {"id": "stop_type", "name": "Stop Type", "type": "select"}, {"id": "sequence_index", "name": "Sequence", "type": "number"}, {"id": "load", "name": "Load", "type": "relation"}]'::jsonb
FROM companies
WHERE NOT EXISTS (
  SELECT 1 FROM data_collections WHERE company_id = companies.id AND name = 'Stops'
);

-- 3. Replace Function & Trigger to auto-seed Logistics collections for newly created companies
CREATE OR REPLACE FUNCTION seed_logistics_collections()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert Shipments
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Shipments',
    '[{"id": "reference", "name": "Reference", "type": "text"}, {"id": "origin", "name": "Origin", "type": "text"}, {"id": "destination", "name": "Destination", "type": "text"}, {"id": "weight", "name": "Weight", "type": "number"}, {"id": "status", "name": "Status", "type": "select"}]'::jsonb
  );

  -- Insert Loads (Updated for Phase 44)
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Loads',
    '[{"id": "load_number", "name": "Load Number", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}, {"id": "shipments", "name": "Shipments", "type": "relation"}, {"id": "carrier_name", "name": "Carrier Name", "type": "text"}, {"id": "driver_name", "name": "Driver Name", "type": "text"}, {"id": "stops", "name": "Stops", "type": "relation"}]'::jsonb
  );

  -- Insert Stops (New for Phase 44)
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Stops',
    '[{"id": "location_name", "name": "Location Name", "type": "text"}, {"id": "stop_type", "name": "Stop Type", "type": "select"}, {"id": "sequence_index", "name": "Sequence", "type": "number"}, {"id": "load", "name": "Load", "type": "relation"}]'::jsonb
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
