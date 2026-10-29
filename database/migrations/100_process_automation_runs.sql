-- Published process snapshots, immutable source events and fenced computation.
-- Additive/idempotent after 099; accepting a design alone never schedules work.
CREATE TABLE IF NOT EXISTS process_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  revision INTEGER NOT NULL,
  accepted_revision INTEGER NOT NULL,
  request_key UUID NOT NULL,
  fingerprint TEXT NOT NULL,
  definition JSONB NOT NULL,
  bindings JSONB NOT NULL,
  activation_cutoff TIMESTAMPTZ NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  paused BOOLEAN NOT NULL DEFAULT FALSE,
  control_revision INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(process_id,revision),
  UNIQUE(process_id,request_key),
  UNIQUE(id,process_id,company_id,created_by),
  FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS process_publication_active ON process_publications(process_id) WHERE active;
CREATE UNIQUE INDEX IF NOT EXISTS process_binding_source_owner ON process_source_bindings(id,process_id,company_id,created_by,source_key);
CREATE UNIQUE INDEX IF NOT EXISTS process_catalog_source_owner ON process_reference_catalogs(id,process_id,company_id,created_by,source_key);
CREATE UNIQUE INDEX IF NOT EXISTS process_receipt_binding_owner ON process_source_receipts(id,process_id,company_id,created_by,binding_id);

CREATE TABLE IF NOT EXISTS process_publication_bindings (
  publication_id UUID NOT NULL,
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  source_key TEXT NOT NULL,
  binding_id UUID,
  catalog_id UUID,
  PRIMARY KEY(publication_id,source_key),
  UNIQUE(publication_id,source_key,binding_id),
  CHECK ((binding_id IS NOT NULL)::int+(catalog_id IS NOT NULL)::int=1),
  FOREIGN KEY(publication_id,process_id,company_id,created_by) REFERENCES process_publications(id,process_id,company_id,created_by) ON DELETE CASCADE,
  FOREIGN KEY(binding_id,process_id,company_id,created_by,source_key) REFERENCES process_source_bindings(id,process_id,company_id,created_by,source_key),
  FOREIGN KEY(catalog_id,process_id,company_id,created_by,source_key) REFERENCES process_reference_catalogs(id,process_id,company_id,created_by,source_key)
);
CREATE TABLE IF NOT EXISTS process_publication_receipts (
  publication_id UUID NOT NULL,
  receipt_id UUID NOT NULL,
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('bound','needs_review','approved','ignored')),
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(publication_id,receipt_id),
  FOREIGN KEY(publication_id,process_id,company_id,created_by) REFERENCES process_publications(id,process_id,company_id,created_by) ON DELETE CASCADE,
  FOREIGN KEY(receipt_id,process_id,company_id,created_by) REFERENCES process_source_receipts(id,process_id,company_id,created_by) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS process_record_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id UUID NOT NULL,
  receipt_id UUID NOT NULL,
  binding_id UUID NOT NULL,
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  source_key TEXT NOT NULL,
  identity TEXT NOT NULL,
  identity_values JSONB NOT NULL,
  rows JSONB NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  content_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(publication_id,receipt_id,source_key,identity),
  FOREIGN KEY(publication_id,process_id,company_id,created_by) REFERENCES process_publications(id,process_id,company_id,created_by) ON DELETE CASCADE,
  FOREIGN KEY(receipt_id,process_id,company_id,created_by,binding_id) REFERENCES process_source_receipts(id,process_id,company_id,created_by,binding_id) ON DELETE CASCADE,
  FOREIGN KEY(publication_id,source_key,binding_id) REFERENCES process_publication_bindings(publication_id,source_key,binding_id)
);
CREATE INDEX IF NOT EXISTS process_record_event_lookup ON process_record_events(publication_id,identity,source_key,observed_at DESC,created_at DESC,id);

CREATE TABLE IF NOT EXISTS process_automation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_key BIGSERIAL UNIQUE,
  publication_id UUID NOT NULL,
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  identity TEXT NOT NULL,
  logical_key TEXT NOT NULL,
  definition JSONB NOT NULL,
  inputs JSONB NOT NULL,
  provenance JSONB NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('waiting','pending','running','succeeded','quarantined','cancelled','superseded')),
  results JSONB NOT NULL DEFAULT '{}',
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_after TIMESTAMPTZ,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  control_revision INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE(publication_id,logical_key),
  UNIQUE(id,process_id,company_id,created_by),
  FOREIGN KEY(publication_id,process_id,company_id,created_by) REFERENCES process_publications(id,process_id,company_id,created_by) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS process_job_claim ON process_automation_jobs(status,retry_after,lease_until,order_key);
CREATE UNIQUE INDEX IF NOT EXISTS process_job_publication_binding ON process_automation_jobs(id,publication_id);

CREATE TABLE IF NOT EXISTS process_artifact_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL,
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  output_id TEXT NOT NULL,
  definition JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','rendering','succeeded','failed')),
  asset_id UUID,
  provenance JSONB NOT NULL,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(job_id,output_id),
  FOREIGN KEY(job_id,process_id,company_id,created_by) REFERENCES process_automation_jobs(id,process_id,company_id,created_by) ON DELETE CASCADE,
  FOREIGN KEY(asset_id,process_id,company_id,created_by) REFERENCES process_private_assets(id,process_id,company_id,created_by)
);
CREATE TABLE IF NOT EXISTS process_lifecycle_heads (
  publication_id UUID NOT NULL REFERENCES process_publications(id) ON DELETE CASCADE,
  identity TEXT NOT NULL,
  state TEXT NOT NULL,
  job_id UUID NOT NULL,
  order_key BIGINT NOT NULL,
  PRIMARY KEY(publication_id,identity),
  FOREIGN KEY(job_id,publication_id) REFERENCES process_automation_jobs(id,publication_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS process_lifecycle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id UUID NOT NULL REFERENCES process_publications(id) ON DELETE CASCADE,
  job_id UUID NOT NULL,
  identity TEXT NOT NULL,
  previous_state TEXT,
  state TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(job_id,identity),
  FOREIGN KEY(job_id,publication_id) REFERENCES process_automation_jobs(id,publication_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS process_receipt_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  receipt_id UUID NOT NULL,
  publication_id UUID,
  decision TEXT NOT NULL CHECK(decision IN ('accept','ignore')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY(receipt_id,process_id,company_id,created_by) REFERENCES process_source_receipts(id,process_id,company_id,created_by) ON DELETE CASCADE,
  FOREIGN KEY(publication_id,process_id,company_id,created_by) REFERENCES process_publications(id,process_id,company_id,created_by)
);
ALTER TABLE process_publications ADD COLUMN IF NOT EXISTS last_sweep_at TIMESTAMPTZ;

-- Cross-links between immutable snapshot branches must be checked after the
-- complete owner/process cascade, rather than midway through a parent delete.
DO $$
DECLARE item RECORD;
BEGIN
  FOR item IN SELECT conrelid::regclass AS relation_name,conname FROM pg_constraint
    WHERE contype='f' AND conrelid IN ('process_publication_bindings'::regclass,
      'process_record_events'::regclass,'process_receipt_reviews'::regclass,
      'process_artifact_intents'::regclass)
  LOOP
    EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I DEFERRABLE INITIALLY DEFERRED',item.relation_name,item.conname);
  END LOOP;
END $$;
