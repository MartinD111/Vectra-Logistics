-- Migration: Phase 85 Spot Market Postings & Auto-Publishing Workflow
-- Creates spot_market_postings table for tracking published freight offers and multi-exchange sync.
-- Apply after 084. Additive and idempotent.

CREATE TABLE IF NOT EXISTS spot_market_postings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  load_id UUID NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('timocom', 'transporeon')),
  external_posting_id TEXT NOT NULL,
  posted_rate_eur NUMERIC(12, 2),
  currency TEXT NOT NULL DEFAULT 'EUR',
  status TEXT NOT NULL CHECK (status IN ('published', 'withdrawn', 'expired', 'booked')),
  expires_at TIMESTAMPTZ,
  payload_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spot_market_postings_load 
  ON spot_market_postings(company_id, load_id);

CREATE INDEX IF NOT EXISTS idx_spot_market_postings_status 
  ON spot_market_postings(company_id, status);

CREATE INDEX IF NOT EXISTS idx_spot_market_postings_provider_ext 
  ON spot_market_postings(provider, external_posting_id);

-- Extend Loads collection schema with spot publishing attributes and ensure tender_status has spot_market option
CREATE OR REPLACE FUNCTION spot_market_postings_schema_additions(collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE lower(collection_name)
    WHEN 'loads' THEN '[
      {"id":"spot_published_at","name":"Spot Published At","type":"datetime"},
      {"id":"spot_active_postings_count","name":"Active Spot Postings","type":"number"},
      {"id":"spot_posted_rate_eur","name":"Spot Posted Rate (€)","type":"number"}
    ]'::jsonb
    ELSE '[]'::jsonb END;
$$;

CREATE OR REPLACE FUNCTION merge_spot_market_postings_schema(existing_schema JSONB, collection_name TEXT)
RETURNS JSONB LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  new_fields JSONB;
  elem JSONB;
  res JSONB := COALESCE(existing_schema, '[]'::jsonb);
  i INT;
  field_obj JSONB;
  opts JSONB;
BEGIN
  -- 1. Add new attributes if not present
  new_fields := spot_market_postings_schema_additions(collection_name);
  FOR elem IN SELECT * FROM jsonb_array_elements(new_fields)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(res) x WHERE x->>'id' = elem->>'id'
    ) THEN
      res := res || jsonb_build_array(elem);
    END IF;
  END LOOP;

  -- 2. Update tender_status options to include 'spot_market' if loads collection
  IF lower(collection_name) = 'loads' THEN
    FOR i IN 0 .. jsonb_array_length(res) - 1
    LOOP
      field_obj := res->i;
      IF field_obj->>'id' = 'tender_status' THEN
        opts := COALESCE(field_obj->'options', '[]'::jsonb);
        IF NOT (opts ? 'spot_market') THEN
          opts := opts || '["spot_market"]'::jsonb;
          res := jsonb_set(res, ARRAY[i::text, 'options'], opts);
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN res;
END;
$$;

UPDATE data_collections
SET schema = merge_spot_market_postings_schema(schema, name),
    updated_at = NOW()
WHERE lower(name) = 'loads';
