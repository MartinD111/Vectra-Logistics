-- 106_cmr_server_archive.sql
-- Purpose: Phase 102 — Tenant-scoped server-side CMR PDF archive and atomic
-- sequential CMR number allocator.
-- Idempotency: Safe to re-run on fresh, legacy, or already-migrated databases.

CREATE TABLE IF NOT EXISTS cmr_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  cmr_number TEXT NOT NULL,
  operator_name TEXT,
  cargo_type TEXT,
  consignee_summary TEXT,
  goods_count INTEGER NOT NULL DEFAULT 0 CHECK (goods_count >= 0),
  load_id UUID,
  shipment_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}',
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, cmr_number)
);

CREATE INDEX IF NOT EXISTS cmr_documents_company_created_idx
  ON cmr_documents (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS cmr_number_counters (
  company_id UUID PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  next_seq INTEGER NOT NULL DEFAULT 1 CHECK (next_seq >= 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
