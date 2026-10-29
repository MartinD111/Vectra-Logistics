-- Durable adapter checkpoints. A committed page and its cursor advance together.
-- Additive/idempotent after 098; creating a checkpoint does not activate a source.
CREATE TABLE IF NOT EXISTS process_source_checkpoints (
  binding_id UUID PRIMARY KEY,
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  cursor TEXT CHECK (length(cursor) <= 16000),
  scan_state JSONB NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 0,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  retry_after TIMESTAMPTZ,
  last_poll_at TIMESTAMPTZ,
  state TEXT NOT NULL DEFAULT 'needs_connection',
  last_error TEXT,
  FOREIGN KEY(binding_id,process_id,company_id,created_by) REFERENCES process_source_bindings(id,process_id,company_id,created_by) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS process_checkpoint_retry ON process_source_checkpoints(retry_after,lease_until);
-- Graph limits filtered initial delta enumeration to 5,000 items. Detect the
-- saturation boundary instead of claiming a complete historic backfill.
ALTER TABLE process_source_checkpoints ADD COLUMN IF NOT EXISTS initial_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE process_source_checkpoints ADD COLUMN IF NOT EXISTS initial_complete BOOLEAN NOT NULL DEFAULT FALSE;
