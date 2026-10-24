-- Durable Mini Program draft/final executions, separate from program definitions.
-- Additive and idempotent. Restore retains exact definition and raw input datasets.
CREATE TABLE IF NOT EXISTS program_execution_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  program_id UUID NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_key UUID NOT NULL,
  label TEXT NOT NULL CHECK (char_length(label) BETWEEN 1 AND 200),
  status TEXT NOT NULL CHECK (status IN ('draft', 'final')),
  definition JSONB NOT NULL,
  state JSONB NOT NULL,
  results JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  UNIQUE (program_id, created_by, request_key)
);
CREATE INDEX IF NOT EXISTS idx_program_execution_snapshots_scope
  ON program_execution_snapshots(company_id, program_id, created_by, created_at DESC)
  WHERE deleted_at IS NULL;
