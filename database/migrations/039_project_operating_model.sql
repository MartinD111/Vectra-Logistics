-- Migration: Project Operating Model (Phase 55)
-- Apply after 038. Idempotent.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Extend projects table with status and owner_id
ALTER TABLE projects ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'draft';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS projects_status_idx ON projects (status);
CREATE INDEX IF NOT EXISTS projects_owner_idx ON projects (owner_id);

-- 2. Create program_runs table to track execution instances
CREATE TABLE IF NOT EXISTS program_runs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id    UUID NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  project_id    UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'pending', -- pending | running | success | failed
  input_data    JSONB NOT NULL DEFAULT '{}',
  output_data   JSONB NOT NULL DEFAULT '{}',
  error_details JSONB,
  started_at    TIMESTAMPTZ,
  completed_at  TIMESTAMPTZ,
  created_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS program_runs_program_idx ON program_runs (program_id, created_at DESC);
CREATE INDEX IF NOT EXISTS program_runs_project_idx ON program_runs (project_id, created_at DESC);

-- 3. Create project_metrics table to track project statistics and metrics
CREATE TABLE IF NOT EXISTS project_metrics (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id     UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  value          JSONB NOT NULL,
  source         TEXT NOT NULL DEFAULT 'automated', -- automated | reported | calculated
  program_run_id UUID REFERENCES program_runs(id) ON DELETE SET NULL,
  recorded_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by    UUID REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS project_metrics_project_idx ON project_metrics (project_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS project_metrics_name_idx ON project_metrics (project_id, name);
