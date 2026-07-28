-- Migration: Connector Registry Foundation. Apply after 032. Idempotent.
--
-- Establishes the schema every downstream Phase 40 plan (repository,
-- service, controller, worker, UI) builds on: a generic `connector_definitions`
-- catalog (one row per connector type, e.g. the permanent dev/QA
-- 'test-connector' fixture), a per-tenant `connections` table (credentials
-- encrypted via secretBox's EncryptedEnvelope, claim-with-lock columns for
-- jittered health-check/refresh scheduling mirroring event_outbox's
-- locked_at/locked_by idiom, and granted_action_kinds reusing Phase 37's
-- plugin_installs precedent), and a `connection_logs` run/attempt table
-- reusing the workflow_runs/step-log shape (kind instead of node_kind, no
-- workflow_version/node_id graph concept). Seeds the permanent Test
-- Connector row (D-01/D-02) via INSERT ... ON CONFLICT DO NOTHING so
-- re-running this file is a true no-op.

CREATE TABLE IF NOT EXISTS connector_definitions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  auth_type TEXT NOT NULL CHECK (auth_type IN ('oauth2', 'api_key')),
  declared_action_kinds TEXT[] NOT NULL DEFAULT '{}',
  demo_only BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- connections is per-tenant AND per-connector-definition (unlike Outlook's
-- company-wide singleton table) — connections_tenant_connector_uniq is what
-- "one connection per connector per tenant" means structurally.
-- credentials_json holds the encryptSecret()-produced JSON envelope
-- (never plaintext), NULL when disconnected. next_health_check_at/
-- locked_at/locked_by mirror event_outbox's claim-with-lock idiom
-- (026_event_outbox.sql) for the jittered health-check scheduler (Plan 40-02).
CREATE TABLE IF NOT EXISTS connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  connector_id TEXT NOT NULL REFERENCES connector_definitions(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'disconnected'
    CHECK (status IN ('connected', 'disconnected', 'error', 'needs_reauth')),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  credentials_json TEXT,
  granted_action_kinds TEXT[] NOT NULL DEFAULT '{}',
  connected_at TIMESTAMPTZ,
  last_health_check_at TIMESTAMPTZ,
  next_health_check_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  last_error TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT connections_tenant_connector_uniq UNIQUE (tenant_id, connector_id)
);

-- Partial index the health-check claim query (Plan 40-02) filters on —
-- mirrors event_outbox_pending_idx's shape (status/next_attempt_at/created_at
-- WHERE status IN (...)) but scoped to enabled connections only, since a
-- disabled connection's health check is deliberately paused (D-09).
CREATE INDEX IF NOT EXISTS connections_health_due_idx
  ON connections (next_health_check_at, locked_at)
  WHERE enabled = true;

-- connection_logs reuses workflow_runs's run/step shape (workflows.types.ts's
-- WorkflowRunRow): rename workflow_id -> connection_id, node_kind -> kind
-- with a fixed connector-lifecycle vocabulary, drop workflow_version/node_id
-- (no graph concept here), keep status/attempts/started_at/completed_at/
-- error_text/created_at identical.
CREATE TABLE IF NOT EXISTS connection_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('connect', 'refresh', 'health_check', 'invoke', 'disconnect')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'succeeded', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  error_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS connection_logs_recent_idx
  ON connection_logs (tenant_id, connection_id, created_at DESC);

-- Seed the permanent dev/QA Test Connector (D-01/D-02): fully simulated,
-- no real network calls, proves connect/refresh/health-check/enable-disable/
-- logs end to end. ON CONFLICT DO NOTHING keeps this row permanent across
-- re-runs and later phases (never deleted by this or later migrations).
INSERT INTO connector_definitions (id, name, description, auth_type, declared_action_kinds, demo_only)
VALUES (
  'test-connector',
  'Test Connector (Dev/QA)',
  'Fully simulated dev/QA connector with no real network calls, proving connect/refresh/health-check/enable-disable/logs end to end.',
  'oauth2',
  ARRAY['action.connector.invoke'],
  TRUE
)
ON CONFLICT (id) DO NOTHING;
