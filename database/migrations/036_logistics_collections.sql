-- Migration: Seed default Logistics collections (Shipments, Loads) and setup trigger for new companies.
-- Apply after 035. Idempotent.

-- 1. Seed Shipments collection for existing companies
INSERT INTO data_collections (id, company_id, name, schema)
SELECT 
  gen_random_uuid(), 
  id, 
  'Shipments', 
  '[{"id": "reference", "name": "Reference", "type": "text"}, {"id": "origin", "name": "Origin", "type": "text"}, {"id": "destination", "name": "Destination", "type": "text"}, {"id": "weight", "name": "Weight", "type": "number"}, {"id": "status", "name": "Status", "type": "select"}]'::jsonb
FROM companies
WHERE NOT EXISTS (
  SELECT 1 FROM data_collections WHERE company_id = companies.id AND name = 'Shipments'
);

-- 2. Seed Loads collection for existing companies
INSERT INTO data_collections (id, company_id, name, schema)
SELECT 
  gen_random_uuid(), 
  id, 
  'Loads', 
  '[{"id": "load_number", "name": "Load Number", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}, {"id": "shipments", "name": "Shipments", "type": "relation"}]'::jsonb
FROM companies
WHERE NOT EXISTS (
  SELECT 1 FROM data_collections WHERE company_id = companies.id AND name = 'Loads'
);

-- 3. Function & Trigger to auto-seed Logistics collections for newly created companies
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

  -- Insert Loads
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Loads',
    '[{"id": "load_number", "name": "Load Number", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}, {"id": "shipments", "name": "Shipments", "type": "relation"}]'::jsonb
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_seed_logistics_collections ON companies;

CREATE TRIGGER trigger_seed_logistics_collections
AFTER INSERT ON companies
FOR EACH ROW
EXECUTE FUNCTION seed_logistics_collections();
