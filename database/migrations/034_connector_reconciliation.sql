-- Migration: Connector Reconciliation. Apply after 033. Idempotent.
--
-- Closes the Phase 27 schema-truth gap by formalizing `api_credentials`'
-- inferred shape (code-only until now, see apps/api/src/domains/integrations/
-- integrations.types.ts's ApiCredentialRow — no CREATE TABLE existed anywhere
-- in this migration history before this file). Adds `connections.last_sync_at`,
-- Outlook's incremental-sync watermark (distinct from `last_health_check_at`,
-- which is health-check semantics, not sync-watermark semantics), generically
-- useful for any future connector with an incremental sync cursor. Seeds
-- `connector_definitions` catalog rows for 'outlook', 'samsara', and 'geotab'
-- so every downstream Outlook/webhook/telematics plan in this phase has a
-- valid `connector_id` to reference. Reconciles pre-existing
-- `integration_credentials` (Outlook) and `api_credentials` (Samsara/Geotab
-- only — other legacy providers are intentionally left behind, unmigrated)
-- rows into `connections`, then retires both legacy tables by rename — not
-- dropped, since no destructive schema removal exists anywhere in this
-- repo's migration history, and a rename keeps a rollback safety net with
-- data intact.
--
-- `credentials_json` is copied opaque/unchanged (byte-for-byte, still the
-- application-layer-encrypted ciphertext) because decrypting it requires
-- Node's crypto module + the ENCRYPTION_KEY secret, neither of which is
-- available inside a SQL migration. No `jsonb`/crypto function is ever
-- applied to this column in this file — it is treated as opaque TEXT
-- throughout, so no company needs to reconnect Outlook post-migration.

-- 1. Formalize api_credentials' inferred shape (Pitfall 5: CREATE TABLE IF NOT
-- EXISTS so a fresh database that never had this table does not fail on the
-- reconciliation INSERT below).
CREATE TABLE IF NOT EXISTS api_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  credentials_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, provider)
);

-- 2. Outlook's incremental-sync watermark. No equivalent column exists today
-- (only last_health_check_at, which is health-check semantics).
ALTER TABLE connections ADD COLUMN IF NOT EXISTS last_sync_at TIMESTAMPTZ;

-- 3. Seed catalog rows for outlook/samsara/geotab. declared_action_kinds
-- stays '{}' for all three (no action-catalog wiring this phase, per
-- RESEARCH.md Open Question 2). ON CONFLICT DO NOTHING keeps this a true
-- no-op on re-run and coexists with any row seeded by a later phase.
INSERT INTO connector_definitions (id, name, description, auth_type, declared_action_kinds, demo_only)
VALUES
  ('outlook', 'Outlook / Microsoft 365', 'Mailbox + calendar sync via Microsoft Graph.', 'oauth2', '{}', FALSE),
  ('samsara', 'Samsara', 'Fleet telematics — coming soon.', 'api_key', '{}', FALSE),
  ('geotab', 'Geotab', 'Fleet telematics — coming soon.', 'api_key', '{}', FALSE)
ON CONFLICT (id) DO NOTHING;

-- 4. Reconcile Outlook: one connections row per pre-existing
-- integration_credentials row. 'pending' maps to 'disconnected' (never
-- completed a handshake, no working credential); enabled is always TRUE
-- (Outlook has no independent "paused" concept today). credentials_json is
-- copied byte-for-byte unchanged (opaque ciphertext, see header comment).
INSERT INTO connections (
  id, tenant_id, connector_id, status, enabled, credentials_json,
  connected_at, last_sync_at, last_error, created_at, updated_at
)
SELECT
  id,
  company_id,
  'outlook',
  CASE status
    WHEN 'connected' THEN 'connected'
    WHEN 'error' THEN 'error'
    ELSE 'disconnected'
  END,
  TRUE,
  credentials_json,
  connected_at,
  last_sync_at,
  sync_error,
  created_at,
  updated_at
FROM integration_credentials
ON CONFLICT (tenant_id, connector_id) DO NOTHING;

-- 5. Reconcile Samsara/Geotab, filtered to only the two providers with a
-- catalog row (rows for webfleet/wialon/transporeon/alpega are intentionally
-- left behind, unmigrated — they are never read by any live code path, and
-- migrating them would violate the connections.connector_id FK since no
-- catalog row exists for them). enabled is explicitly derived from
-- status = 'active', never hardcoded TRUE (an 'inactive' row means the
-- company deliberately paused it; blindly enabling it would silently resume
-- background activity once a future phase wires real telematics calls).
--
-- NOTE: credentials_json here decrypts to a legacy `{key: string}` shape,
-- not `{api_key: string}` — application code reading these rows must parse
-- defensively (`.api_key ?? .key`).
INSERT INTO connections (
  id, tenant_id, connector_id, status, enabled, credentials_json,
  connected_at, created_at, updated_at
)
SELECT
  id,
  company_id,
  provider,
  CASE status
    WHEN 'active' THEN 'connected'
    WHEN 'error' THEN 'error'
    ELSE 'disconnected'
  END,
  (status = 'active'),
  credentials_json,
  CASE WHEN status = 'active' THEN updated_at ELSE NULL END,
  COALESCE(created_at, updated_at),
  updated_at
FROM api_credentials
WHERE provider IN ('samsara', 'geotab')
ON CONFLICT (tenant_id, connector_id) DO NOTHING;

-- 6. Retire both legacy tables by rename, not by dropping them (no
-- destructive schema removal has any precedent in this migration history)
-- — data stays intact as a rollback safety net. IF EXISTS keeps a re-run of
-- this file a true no-op on the second pass (the tables will already be
-- renamed away).
ALTER TABLE IF EXISTS integration_credentials RENAME TO integration_credentials_retired_034;
ALTER TABLE IF EXISTS api_credentials RENAME TO api_credentials_retired_034;
