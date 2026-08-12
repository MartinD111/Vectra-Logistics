-- Migration: Phase 50 Carrier & Driver Relations
-- Replace text fields carrier_name and driver_name with relational Carrier and Driver collections.
-- Apply after 037. Idempotent.

-- 1. Seed Carriers collection for existing companies
INSERT INTO data_collections (id, company_id, name, schema)
SELECT 
  gen_random_uuid(), 
  id, 
  'Carriers', 
  '[{"id": "name", "name": "Carrier Name", "type": "text"}, {"id": "mc_number", "name": "MC Number", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}]'::jsonb
FROM companies
WHERE NOT EXISTS (
  SELECT 1 FROM data_collections WHERE company_id = companies.id AND name = 'Carriers'
);

-- 2. Seed Drivers collection for existing companies
INSERT INTO data_collections (id, company_id, name, schema)
SELECT 
  gen_random_uuid(), 
  id, 
  'Drivers', 
  '[{"id": "name", "name": "Driver Name", "type": "text"}, {"id": "phone", "name": "Phone", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}]'::jsonb
FROM companies
WHERE NOT EXISTS (
  SELECT 1 FROM data_collections WHERE company_id = companies.id AND name = 'Drivers'
);

-- 3. Update Loads collection schema for existing companies: replace text fields with relations
UPDATE data_collections
SET schema = (
  SELECT jsonb_agg(elem)
  FROM jsonb_array_elements(schema) elem
  WHERE elem->>'id' NOT IN ('carrier_name', 'driver_name')
) || '[{"id": "carrier", "name": "Carrier", "type": "relation"}, {"id": "driver", "name": "Driver", "type": "relation"}]'::jsonb
WHERE name = 'Loads'
AND NOT (schema @> '[{"id": "carrier"}]'::jsonb);

-- 4. Replace Function & Trigger to auto-seed Logistics collections (including Carriers and Drivers) for new companies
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

  -- Insert Carriers
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Carriers',
    '[{"id": "name", "name": "Carrier Name", "type": "text"}, {"id": "mc_number", "name": "MC Number", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}]'::jsonb
  );

  -- Insert Drivers
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Drivers',
    '[{"id": "name", "name": "Driver Name", "type": "text"}, {"id": "phone", "name": "Phone", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}]'::jsonb
  );

  -- Insert Loads (With relations for Shipments, Carrier, Driver, and Stops)
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Loads',
    '[{"id": "load_number", "name": "Load Number", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}, {"id": "shipments", "name": "Shipments", "type": "relation"}, {"id": "carrier", "name": "Carrier", "type": "relation"}, {"id": "driver", "name": "Driver", "type": "relation"}, {"id": "stops", "name": "Stops", "type": "relation"}]'::jsonb
  );

  -- Insert Stops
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

DROP TRIGGER IF EXISTS trigger_seed_logistics_collections ON companies;

CREATE TRIGGER trigger_seed_logistics_collections
AFTER INSERT ON companies
FOR EACH ROW
EXECUTE FUNCTION seed_logistics_collections();
