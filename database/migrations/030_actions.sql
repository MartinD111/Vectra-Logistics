-- Migration: Action & Capability Foundation persistence. Apply after 029. Idempotent.
--
-- Fills the previously-empty `actions` domain with a closed action-kind
-- vocabulary, idempotent invocation + step-log tables, and a per-tenant
-- capability grant table.

-- action_invocations mirrors workflow_runs's durability model (its own
-- UNIQUE constraint), not records's genuine event_outbox fan-out. Do not
-- add an event_outbox row insertion or trigger here.
CREATE TABLE IF NOT EXISTS action_invocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  action_kind TEXT NOT NULL
    CHECK (action_kind IN ('action.notification.create','action.workflow.run','action.record.update','action.connector.invoke')),
  trigger_source TEXT NOT NULL DEFAULT 'api',
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  idempotency_key TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  event_id UUID NOT NULL DEFAULT gen_random_uuid(),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  -- input_redacted/output_redacted: redaction happens in the service layer
  -- before insert, never in SQL. Only already-redacted JSON is ever written here.
  input_redacted JSONB NOT NULL DEFAULT '{}',
  output_redacted JSONB NOT NULL DEFAULT '{}',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  error_text TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT action_invocations_tenant_kind_idempotency_uniq
    UNIQUE (tenant_id, action_kind, idempotency_key)
);

CREATE TABLE IF NOT EXISTS action_invocation_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  action_invocation_id UUID NOT NULL REFERENCES action_invocations(id) ON DELETE CASCADE,
  action_kind TEXT NOT NULL,
  step_order INTEGER NOT NULL CHECK (step_order >= 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  error_text TEXT,
  output_redacted JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Per D-06 a grant targets (tenant, action_kind) — company-wide, not
-- per-install; Phase 37 will add an install-scoping column later without
-- breaking this shape.
CREATE TABLE IF NOT EXISTS installed_action_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  action_kind TEXT NOT NULL
    CHECK (action_kind IN ('action.notification.create','action.workflow.run','action.record.update','action.connector.invoke')),
  granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT installed_action_grants_tenant_kind_uniq
    UNIQUE (tenant_id, action_kind)
);

CREATE INDEX IF NOT EXISTS action_invocations_tenant_recent_idx
  ON action_invocations (tenant_id, action_kind, created_at DESC);

CREATE INDEX IF NOT EXISTS action_invocation_steps_detail_idx
  ON action_invocation_steps (tenant_id, action_invocation_id, step_order ASC);

CREATE INDEX IF NOT EXISTS installed_action_grants_tenant_idx
  ON installed_action_grants (tenant_id);
