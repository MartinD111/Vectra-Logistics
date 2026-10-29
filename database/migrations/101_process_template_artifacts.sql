-- Immutable original-template maps and recoverable private renders; additive after 100.
CREATE UNIQUE INDEX IF NOT EXISTS process_run_owner_binding ON process_design_runs(id,process_id,company_id,created_by);
CREATE UNIQUE INDEX IF NOT EXISTS process_job_owner_binding ON process_automation_jobs(id,process_id,company_id,created_by);
CREATE TABLE IF NOT EXISTS process_template_maps (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), process_id UUID NOT NULL, company_id UUID NOT NULL, created_by UUID NOT NULL,
 asset_id UUID NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), definition JSONB NOT NULL,
 fingerprint TEXT NOT NULL, approved_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(process_id,asset_id,revision), UNIQUE(id,process_id,company_id,created_by),
 FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE,
 FOREIGN KEY(asset_id,process_id,company_id,created_by) REFERENCES process_private_assets(id,process_id,company_id,created_by) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS process_document_renders (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), process_id UUID NOT NULL, company_id UUID NOT NULL, created_by UUID NOT NULL,
 logical_key TEXT NOT NULL, map_id UUID, manual_run_id UUID, job_id UUID, output_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','rendering','ready','failed')),
 preview BOOLEAN NOT NULL, lease_token UUID, lease_until TIMESTAMPTZ, asset_id UUID, manifest JSONB NOT NULL,
 error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK((manual_run_id IS NOT NULL)::int+(job_id IS NOT NULL)::int=1),
 CHECK((status='ready')=(asset_id IS NOT NULL)), UNIQUE(process_id,logical_key),
 FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE,
 FOREIGN KEY(map_id,process_id,company_id,created_by) REFERENCES process_template_maps(id,process_id,company_id,created_by) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(manual_run_id,process_id,company_id,created_by) REFERENCES process_design_runs(id,process_id,company_id,created_by) ON DELETE CASCADE,
 FOREIGN KEY(job_id,process_id,company_id,created_by) REFERENCES process_automation_jobs(id,process_id,company_id,created_by) ON DELETE CASCADE,
 FOREIGN KEY(asset_id,process_id,company_id,created_by) REFERENCES process_private_assets(id,process_id,company_id,created_by) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS process_document_render_owner ON process_document_renders(company_id,created_by,process_id,created_at DESC);
