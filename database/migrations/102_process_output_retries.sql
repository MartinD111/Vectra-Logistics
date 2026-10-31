-- Retry only missing document outputs; calculation history stays immutable.
ALTER TABLE process_artifact_intents ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE process_artifact_intents ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS process_artifact_recovery ON process_artifact_intents(process_id,status,next_attempt_at);
ALTER TABLE process_private_assets ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'evidence' CHECK(purpose IN ('evidence','output','preview'));
CREATE TABLE IF NOT EXISTS process_template_previews (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),process_id UUID NOT NULL,company_id UUID NOT NULL,created_by UUID NOT NULL,
 map_id UUID NOT NULL,logical_key TEXT NOT NULL,draft_revision INTEGER NOT NULL,snapshot JSONB NOT NULL,asset_id UUID NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(process_id,logical_key),
 FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE,
 FOREIGN KEY(map_id,process_id,company_id,created_by) REFERENCES process_template_maps(id,process_id,company_id,created_by) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(asset_id,process_id,company_id,created_by) REFERENCES process_private_assets(id,process_id,company_id,created_by) DEFERRABLE INITIALLY DEFERRED
);
UPDATE process_private_assets a SET purpose=CASE WHEN r.preview THEN 'preview' ELSE 'output' END
 FROM process_document_renders r WHERE r.asset_id=a.id AND a.purpose='evidence';
UPDATE process_private_assets a SET purpose='preview'
 FROM process_template_previews r WHERE r.asset_id=a.id AND a.purpose='evidence';
