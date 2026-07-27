-- Migration: Marketplace Publish & Review Gate. Apply after 031. Idempotent.
--
-- Review state is additive lifecycle metadata layered onto the same
-- immutable `plugin_versions` row created in 031 — it is not a new history
-- table. Per D-11, `revoked` is a permanent dead-end (never reopened), so
-- a single mutable `status` column plus a handful of `reviewed_*`/
-- `published_at` columns fully captures the lifecycle without a separate
-- `plugin_reviews` audit table. `plugin_versions_visible()` is the SINGLE
-- centralized cross-tenant visibility predicate — every repository read
-- path (Plan 39-03 onward) must select FROM it, never re-derive the WHERE
-- clause (MKT-03/Pitfall 5).

ALTER TABLE plugin_versions
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'submitted', 'rejected', 'published', 'revoked'));

ALTER TABLE plugin_versions
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;

ALTER TABLE plugin_versions
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- Denormalized alongside reviewed_by — survives cross-deployment catalog
-- import (D-05/on-prem sync), where the real users.id foreign key cannot
-- exist locally but the reviewer's identity should still be readable.
ALTER TABLE plugin_versions
  ADD COLUMN IF NOT EXISTS reviewed_by_email TEXT;

ALTER TABLE plugin_versions
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE plugin_versions
  ADD COLUMN IF NOT EXISTS review_reason TEXT;

ALTER TABLE plugin_versions
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

-- Backfill existing builtin rows. Builtins are already globally visible via
-- the `publisher_company_id IS NULL` branch in plugin_versions_visible()
-- below regardless of `status` — this backfill only prevents `status` from
-- reading as misleading ('draft') if ever inspected directly.
UPDATE plugin_versions
SET status = 'published', published_at = created_at
WHERE publisher_company_id IS NULL AND status = 'draft';

-- The single centralized cross-tenant visibility predicate. Exactly 3
-- OR-branches (builtin / own-company / published) — deliberately minimal
-- so it stays auditable. Every plugin_versions cross-company read
-- (listVisiblePlugins, getVersion, getVersionById, latestVersionFor,
-- listVersions) MUST select FROM this function, not FROM plugin_versions
-- directly.
CREATE OR REPLACE FUNCTION plugin_versions_visible(p_tenant_id UUID)
RETURNS SETOF plugin_versions AS $$
  SELECT * FROM plugin_versions
  WHERE publisher_company_id IS NULL
     OR publisher_company_id = p_tenant_id
     OR status = 'published';
$$ LANGUAGE sql STABLE;

-- One row per on-prem catalog import (D-15's "last synced" timestamp is
-- MAX(imported_at) over this table).
CREATE TABLE IF NOT EXISTS marketplace_sync_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  imported_by UUID REFERENCES users(id) ON DELETE SET NULL,
  bundle_exported_at TIMESTAMPTZ NOT NULL,
  versions_imported INTEGER NOT NULL,
  versions_skipped INTEGER NOT NULL
);
