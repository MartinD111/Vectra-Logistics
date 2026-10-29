-- Versioned custom process discovery and immutable server-run evidence.
-- Additive and idempotent after 096; data is private to company AND creator.
CREATE TABLE IF NOT EXISTS process_designs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Nov proces',
  revision INTEGER NOT NULL DEFAULT 0,
  messages JSONB NOT NULL DEFAULT '[]',
  proposal JSONB,
  accepted JSONB,
  accepted_revision INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_process_design_owner ON process_designs(company_id,created_by,updated_at DESC);
CREATE TABLE IF NOT EXISTS process_design_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL REFERENCES process_designs(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted_revision INTEGER NOT NULL,
  request_key UUID NOT NULL,
  fingerprint TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('succeeded','failed')),
  definition JSONB NOT NULL,
  inputs JSONB NOT NULL,
  results JSONB NOT NULL,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(process_id,created_by,request_key)
);
CREATE INDEX IF NOT EXISTS idx_process_run_owner ON process_design_runs(company_id,created_by,process_id,created_at DESC);
