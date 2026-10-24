-- Browser-assisted manual program runs. Additive, repeatable after migration 095.
-- Inputs/definition are frozen; completion and final snapshot commit together.
CREATE TABLE IF NOT EXISTS workflow_program_executions (
  run_id UUID PRIMARY KEY REFERENCES workflow_runs(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  program_id UUID NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  input_snapshot_id UUID NOT NULL REFERENCES program_execution_snapshots(id),
  result_snapshot_id UUID REFERENCES program_execution_snapshots(id),
  node_id TEXT NOT NULL,
  definition JSONB NOT NULL,
  state JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_workflow_program_execution_owner
  ON workflow_program_executions(tenant_id, created_by, workflow_id, created_at DESC);
