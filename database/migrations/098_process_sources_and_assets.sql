-- Private process evidence, immutable source maps and reference catalog revisions.
-- Additive after 097; replayable without changing accepted definitions/run history.
CREATE UNIQUE INDEX IF NOT EXISTS process_design_owner_binding ON process_designs(id,company_id,created_by);

CREATE TABLE IF NOT EXISTS process_private_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  content_hash TEXT NOT NULL CHECK (content_hash ~ '^[a-f0-9]{64}$'),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  original BYTEA NOT NULL CHECK (octet_length(original) = byte_size),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id,process_id,company_id,created_by),
  FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS process_asset_owner ON process_private_assets(company_id,created_by,process_id);

CREATE TABLE IF NOT EXISTS process_source_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  source_key TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  definition JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(process_id,source_key,revision),
  UNIQUE(id,process_id,company_id,created_by,source_key),
  FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS process_reference_catalogs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  source_key TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  definition JSONB NOT NULL,
  source_asset_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(process_id,source_key,revision),
  UNIQUE(id,process_id,company_id,created_by),
  FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE,
  FOREIGN KEY(source_asset_id,process_id,company_id,created_by) REFERENCES process_private_assets(id,process_id,company_id,created_by)
);

-- A reviewed source connection is private to this process/creator. Creating it
-- never subscribes, publishes, schedules, or grants access to a mailbox/root.
CREATE TABLE IF NOT EXISTS process_source_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('outlook','folder')),
  configuration JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'needs_connection' CHECK (status IN ('ready','needs_connection','inaccessible','unsupported')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id,process_id,company_id,created_by,kind),
  FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS process_source_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  source_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('outlook','folder')),
  connection_id UUID NOT NULL,
  mapping_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id,process_id,company_id,created_by),
  UNIQUE(process_id,source_key,connection_id,mapping_id),
  FOREIGN KEY(process_id,company_id,created_by) REFERENCES process_designs(id,company_id,created_by) ON DELETE CASCADE,
  FOREIGN KEY(connection_id,process_id,company_id,created_by,kind) REFERENCES process_source_connections(id,process_id,company_id,created_by,kind),
  FOREIGN KEY(mapping_id,process_id,company_id,created_by,source_key) REFERENCES process_source_mappings(id,process_id,company_id,created_by,source_key)
);

CREATE TABLE IF NOT EXISTS process_source_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id UUID NOT NULL,
  company_id UUID NOT NULL,
  created_by UUID NOT NULL,
  binding_id UUID NOT NULL,
  provider_identity TEXT NOT NULL,
  content_hash TEXT NOT NULL CHECK (content_hash ~ '^[a-f0-9]{64}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','needs_review','waiting','succeeded','failed','quarantined','deleted')),
  envelope JSONB NOT NULL,
  normalized JSONB,
  provenance JSONB NOT NULL DEFAULT '[]',
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(binding_id,provider_identity,content_hash),
  UNIQUE(id,process_id,company_id,created_by),
  FOREIGN KEY(binding_id,process_id,company_id,created_by) REFERENCES process_source_bindings(id,process_id,company_id,created_by) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS process_receipt_pending ON process_source_receipts(status,created_at);
ALTER TABLE process_design_runs ADD COLUMN IF NOT EXISTS catalog_versions JSONB NOT NULL DEFAULT '{}';
