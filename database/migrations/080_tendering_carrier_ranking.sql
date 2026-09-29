-- Migration: Phase 79 Carrier Ranking & Tendering Metadata
-- Extends Carriers and Loads collections with equipment compatibility, ADR, target rate, corridor, and ranking metadata.
-- Apply after 079. Additive and idempotent.

CREATE OR REPLACE FUNCTION tendering_schema_additions(collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE lower(collection_name)
    WHEN 'carriers' THEN '[
      {"id":"equipment_types","name":"Equipment Types","type":"select","options":["curtainsider","box","reefer","flatbed","tanker"]},
      {"id":"adr_certified","name":"ADR Certified","type":"checkbox"},
      {"id":"historical_metrics","name":"Historical Metrics Summary","type":"json"}
    ]'::jsonb
    WHEN 'loads' THEN '[
      {"id":"target_rate","name":"Target Benchmark Rate","type":"number"},
      {"id":"corridor","name":"Corridor / Lane","type":"text"},
      {"id":"ranked_carriers","name":"Ranked Carriers","type":"json"}
    ]'::jsonb
    ELSE '[]'::jsonb END;
$$;

CREATE OR REPLACE FUNCTION merge_tendering_schema(existing_schema JSONB, collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT COALESCE(existing_schema, '[]'::jsonb) || COALESCE((
    SELECT jsonb_agg(addition)
    FROM jsonb_array_elements(tendering_schema_additions(collection_name)) AS addition
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(existing_schema, '[]'::jsonb)) AS existing
      WHERE existing->>'id' = addition->>'id'
    )
  ), '[]'::jsonb);
$$;

UPDATE data_collections
SET schema = merge_tendering_schema(schema, name)
WHERE lower(name) IN ('carriers', 'loads');

CREATE OR REPLACE FUNCTION ensure_tendering_collection_schema()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.schema := merge_tendering_schema(NEW.schema, NEW.name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_ensure_tendering_collection_schema ON data_collections;
CREATE TRIGGER trigger_ensure_tendering_collection_schema
  BEFORE INSERT ON data_collections
  FOR EACH ROW EXECUTE FUNCTION ensure_tendering_collection_schema();
