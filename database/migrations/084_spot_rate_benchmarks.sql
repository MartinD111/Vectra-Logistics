-- Migration: Phase 84 Live Rate Intelligence Dual Storage
-- Creates spot_rate_benchmarks table for rate intelligence caching, audit trails, and lane trend analytics.
-- Apply after 083. Additive and idempotent.

CREATE TABLE IF NOT EXISTS spot_rate_benchmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  load_id UUID,
  provider TEXT NOT NULL CHECK (provider IN ('timocom', 'transporeon', 'aggregated', 'simulated')),
  corridor_key TEXT NOT NULL,
  origin_country VARCHAR(10) NOT NULL,
  origin_postal TEXT,
  origin_city TEXT,
  destination_country VARCHAR(10) NOT NULL,
  destination_postal TEXT,
  destination_city TEXT,
  equipment_type TEXT NOT NULL DEFAULT 'curtainsider',
  distance_km NUMERIC(10, 2) NOT NULL,
  min_eur NUMERIC(10, 2) NOT NULL,
  avg_eur NUMERIC(10, 2) NOT NULL,
  max_eur NUMERIC(10, 2) NOT NULL,
  rate_per_km_eur NUMERIC(6, 4) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  sample_count INTEGER DEFAULT 1,
  confidence_score NUMERIC(3, 2) DEFAULT 1.00,
  resolution TEXT NOT NULL CHECK (resolution IN ('exact_postal', 'postal_region', 'country')),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  raw_payload JSONB DEFAULT '{}'::jsonb,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spot_benchmarks_lookup 
  ON spot_rate_benchmarks (company_id, corridor_key, equipment_type, provider);

CREATE INDEX IF NOT EXISTS idx_spot_benchmarks_company_load 
  ON spot_rate_benchmarks (company_id, load_id);

CREATE INDEX IF NOT EXISTS idx_spot_benchmarks_expires 
  ON spot_rate_benchmarks (expires_at);

-- Extend Loads collection schema with rate intelligence summary attributes
CREATE OR REPLACE FUNCTION spot_rate_intelligence_schema_additions(collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE lower(collection_name)
    WHEN 'loads' THEN '[
      {"id":"spot_rate_avg_eur","name":"Spot Benchmark Avg (€)","type":"number"},
      {"id":"spot_margin_pct","name":"Spot Margin (%)","type":"number"},
      {"id":"spot_arbitrage_delta_eur","name":"Carrier Arbitrage (€)","type":"number"},
      {"id":"spot_semaphore","name":"Spot Status","type":"select","options":["favorable","neutral","unfavorable"]},
      {"id":"spot_recommended_rate_eur","name":"Recommended Post Rate (€)","type":"number"},
      {"id":"spot_is_simulated","name":"Spot Simulated","type":"checkbox"},
      {"id":"spot_benchmark_updated_at","name":"Spot Updated At","type":"date"}
    ]'::jsonb
    ELSE '[]'::jsonb END;
$$;

CREATE OR REPLACE FUNCTION merge_spot_rate_schema(existing_schema JSONB, collection_name TEXT)
RETURNS JSONB LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  new_fields JSONB;
  elem JSONB;
  res JSONB := COALESCE(existing_schema, '[]'::jsonb);
BEGIN
  new_fields := spot_rate_intelligence_schema_additions(collection_name);
  FOR elem IN SELECT * FROM jsonb_array_elements(new_fields)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(res) x WHERE x->>'id' = elem->>'id'
    ) THEN
      res := res || jsonb_build_array(elem);
    END IF;
  END LOOP;
  RETURN res;
END;
$$;

UPDATE data_collections
SET schema = merge_spot_rate_schema(schema, name),
    updated_at = NOW()
WHERE lower(name) = 'loads';
