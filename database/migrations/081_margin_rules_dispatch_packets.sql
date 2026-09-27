-- Migration: Phase 80 Margin Evaluation Rules & Dispatch Packets
-- Creates dispatch_packets audit table and extends Loads collection schema with approval and margin fields.
-- Apply after 080. Additive and idempotent.

CREATE TABLE IF NOT EXISTS dispatch_packets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  load_id UUID NOT NULL,
  carrier_id UUID,
  carrier_scac TEXT,
  recipient_email TEXT NOT NULL,
  transmission_channel TEXT NOT NULL CHECK (transmission_channel IN ('graph_api', 'simulated', 'edi')),
  status TEXT NOT NULL CHECK (status IN ('sent', 'simulated', 'failed')),
  rate_con_filename TEXT NOT NULL,
  bol_filename TEXT NOT NULL,
  pdf_data JSONB DEFAULT '{}',
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dispatch_packets_load ON dispatch_packets(company_id, load_id);
CREATE INDEX IF NOT EXISTS idx_dispatch_packets_created ON dispatch_packets(company_id, created_at DESC);

-- Extend Loads collection schema with margin and packet approval fields
CREATE OR REPLACE FUNCTION margin_dispatch_schema_additions(collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE lower(collection_name)
    WHEN 'loads' THEN '[
      {"id":"approval_status","name":"Approval Status","type":"select","options":["approved","pending_review","rejected"]},
      {"id":"approval_reason","name":"Approval Reason","type":"text"},
      {"id":"margin_pct","name":"Net Margin (%)","type":"number"},
      {"id":"approved_by","name":"Approved By","type":"text"},
      {"id":"approved_at","name":"Approved At","type":"text"},
      {"id":"dispatch_packet_id","name":"Dispatch Packet ID","type":"text"}
    ]'::jsonb
    ELSE '[]'::jsonb END;
$$;

CREATE OR REPLACE FUNCTION merge_margin_dispatch_schema(existing_schema JSONB, collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT COALESCE(existing_schema, '[]'::jsonb) || COALESCE((
    SELECT jsonb_agg(addition)
    FROM jsonb_array_elements(margin_dispatch_schema_additions(collection_name)) AS addition
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(existing_schema, '[]'::jsonb)) AS existing
      WHERE existing->>'id' = addition->>'id'
    )
  ), '[]'::jsonb);
$$;

UPDATE data_collections
SET schema = merge_margin_dispatch_schema(schema, name)
WHERE lower(name) = 'loads';

CREATE OR REPLACE FUNCTION ensure_margin_dispatch_collection_schema()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.schema := merge_margin_dispatch_schema(NEW.schema, NEW.name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_ensure_margin_dispatch_collection_schema ON data_collections;
CREATE TRIGGER trigger_ensure_margin_dispatch_collection_schema
  BEFORE INSERT ON data_collections
  FOR EACH ROW EXECUTE FUNCTION ensure_margin_dispatch_collection_schema();
