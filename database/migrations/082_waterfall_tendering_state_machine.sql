-- Migration: Phase 81 Waterfall Tendering State Machine
-- Creates load_tenders table for tracking carrier offer lifecycle and timeouts.
-- Apply after 081. Additive and idempotent.

CREATE TABLE IF NOT EXISTS load_tenders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  load_id UUID NOT NULL,
  carrier_id UUID,
  carrier_scac TEXT,
  rank_order INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('offered', 'accepted', 'rejected', 'expired', 'withdrawn', 'cancelled')),
  offered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  timeout_minutes INTEGER NOT NULL DEFAULT 30,
  bullmq_job_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_load_tenders_company_load ON load_tenders(company_id, load_id);
CREATE INDEX IF NOT EXISTS idx_load_tenders_status ON load_tenders(company_id, status);
CREATE INDEX IF NOT EXISTS idx_load_tenders_expires ON load_tenders(status, expires_at) WHERE status = 'offered';

-- Extend Loads collection schema with waterfall tendering fields
CREATE OR REPLACE FUNCTION tendering_state_machine_schema_additions(collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE lower(collection_name)
    WHEN 'loads' THEN '[
      {"id":"tender_status","name":"Tender Status","type":"select","options":["unoffered","tendered","accepted","rejected","expired","manual_review"]},
      {"id":"active_tender_id","name":"Active Tender ID","type":"text"},
      {"id":"current_tender_rank","name":"Current Tender Rank","type":"number"},
      {"id":"tender_timeout_minutes","name":"Tender Timeout (min)","type":"number"}
    ]'::jsonb
    ELSE '[]'::jsonb END;
$$;

CREATE OR REPLACE FUNCTION merge_tendering_state_machine_schema(existing_schema JSONB, collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT COALESCE(existing_schema, '[]'::jsonb) || COALESCE((
    SELECT jsonb_agg(addition)
    FROM jsonb_array_elements(tendering_state_machine_schema_additions(collection_name)) AS addition
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(existing_schema, '[]'::jsonb)) AS existing
      WHERE existing->>'id' = addition->>'id'
    )
  ), '[]'::jsonb);
$$;

UPDATE data_collections
SET schema = merge_tendering_state_machine_schema(schema, name)
WHERE lower(name) = 'loads';

CREATE OR REPLACE FUNCTION ensure_tendering_state_machine_collection_schema()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.schema := merge_tendering_state_machine_schema(NEW.schema, NEW.name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_ensure_tendering_state_machine_collection_schema ON data_collections;
CREATE TRIGGER trigger_ensure_tendering_state_machine_collection_schema
  BEFORE INSERT ON data_collections
  FOR EACH ROW EXECUTE FUNCTION ensure_tendering_state_machine_collection_schema();
