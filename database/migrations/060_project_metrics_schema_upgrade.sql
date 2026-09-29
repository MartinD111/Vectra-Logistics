-- Upgrade the append-only metrics table from 039 before 061 creates its indexes.
-- Retain legacy run metrics and accept both existing writers. Idempotent.
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE CASCADE;
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS program_id UUID REFERENCES programs(id) ON DELETE SET NULL;
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS key TEXT;
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS unit TEXT;
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS quality_status TEXT NOT NULL DEFAULT 'exact';
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT 'system';
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS period TEXT NOT NULL DEFAULT 'total';
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS period_start TIMESTAMPTZ;
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS period_end TIMESTAMPTZ;
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS remediation_hint TEXT;
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE project_metrics ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE project_metrics m SET company_id = p.company_id FROM projects p
WHERE m.project_id = p.id AND m.company_id IS NULL;
UPDATE project_metrics SET key = 'run_metric:' || id::text WHERE key IS NULL;
UPDATE project_metrics m SET program_id = r.program_id FROM program_runs r
WHERE m.program_run_id = r.id AND m.program_id IS NULL;
ALTER TABLE project_metrics ALTER COLUMN company_id SET NOT NULL;
ALTER TABLE project_metrics ALTER COLUMN key SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS project_metrics_company_project_key_period_idx
ON project_metrics(company_id, project_id, key, period);

-- Legacy program-run writers omit company/key; derive ownership from the project
-- and a unique key so historic append-only entries are never silently merged.
CREATE OR REPLACE FUNCTION normalize_project_metric_ownership() RETURNS TRIGGER AS $$
DECLARE project_company UUID;
BEGIN
  SELECT company_id INTO project_company FROM projects WHERE id = NEW.project_id;
  IF project_company IS NULL THEN
    RAISE EXCEPTION 'Metric project does not exist';
  END IF;
  IF NEW.company_id IS NOT NULL AND NEW.company_id IS DISTINCT FROM project_company THEN
    RAISE EXCEPTION 'Metric company must match project company';
  END IF;
  NEW.company_id := project_company;
  IF NEW.key IS NULL THEN NEW.key := 'run_metric:' || NEW.id::text; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS project_metric_ownership ON project_metrics;
CREATE TRIGGER project_metric_ownership BEFORE INSERT OR UPDATE ON project_metrics
FOR EACH ROW EXECUTE FUNCTION normalize_project_metric_ownership();
