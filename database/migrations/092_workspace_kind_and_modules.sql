-- Migration 092: Workspace kind + stored per-workspace enabled_modules.
-- Apply after 091_marketplace_shipment_assignment_contract.sql. Idempotent.
--
-- kind: which shell layout a workspace uses (dispatcher | spedition | delivery).
--   Existing rows become 'dispatcher' through the column default. Several rows
--   per company are allowed (no unique index on (company_id, kind)).
-- enabled_modules: stored navigation modules for the workspace. Backfilled once
--   from the union of already-applied presets; only rows still at '[]' are
--   touched, so re-running never overwrites later edits.
-- Defaults are mandatory: signup and legacy code insert workspaces with only
--   (company_id, name, slug).

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'dispatcher',
  ADD COLUMN IF NOT EXISTS enabled_modules JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'workspaces'::regclass
      AND conname = 'workspaces_kind_check'
  ) THEN
    ALTER TABLE workspaces
      ADD CONSTRAINT workspaces_kind_check
      CHECK (kind IN ('dispatcher', 'spedition', 'delivery'));
  END IF;
END $$;

UPDATE workspaces w
SET enabled_modules = COALESCE((
  SELECT jsonb_agg(DISTINCT m)
  FROM workspace_applied_presets ap
  JOIN workspace_presets p ON p.id = ap.preset_id
  CROSS JOIN LATERAL jsonb_array_elements_text(p.enabled_modules) AS m
  WHERE ap.workspace_id = w.id
), '[]'::jsonb)
WHERE w.enabled_modules = '[]'::jsonb;

CREATE INDEX IF NOT EXISTS workspaces_company_kind_idx ON workspaces (company_id, kind);
