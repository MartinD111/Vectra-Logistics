-- Migration 061: Statistics & Metrics Data Plane
CREATE TABLE IF NOT EXISTS project_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  project_id UUID NOT NULL,
  program_id UUID,
  name TEXT NOT NULL,
  key TEXT NOT NULL,
  value JSONB,
  unit TEXT,
  source TEXT NOT NULL DEFAULT 'calculated',
  quality_status TEXT NOT NULL DEFAULT 'exact',
  owner TEXT NOT NULL DEFAULT 'system',
  period TEXT NOT NULL DEFAULT 'total',
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  remediation_hint TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, project_id, key, period)
);

CREATE TABLE IF NOT EXISTS project_metric_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  project_id UUID NOT NULL,
  program_id UUID,
  run_id UUID,
  metric_id UUID REFERENCES project_metrics(id) ON DELETE CASCADE,
  metric_key TEXT NOT NULL,
  value JSONB,
  quality_status TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_metrics_project ON project_metrics(company_id, project_id);
CREATE INDEX IF NOT EXISTS idx_project_metric_snapshots_metric ON project_metric_snapshots(metric_id, recorded_at);
