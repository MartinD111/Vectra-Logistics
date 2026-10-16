-- Workspace settings defaults and tenant-scoped team invitations.
-- Idempotent: safe to apply to databases which already contain workspaces.

ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'en';
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'EUR';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workspaces_locale_format_check') THEN
    ALTER TABLE workspaces ADD CONSTRAINT workspaces_locale_format_check
      CHECK (locale ~ '^[a-z]{2}(-[A-Z]{2})?$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workspaces_currency_format_check') THEN
    ALTER TABLE workspaces ADD CONSTRAINT workspaces_currency_format_check
      CHECK (currency ~ '^[A-Z]{3}$');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS workspace_invitations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  email TEXT NOT NULL CHECK (email = lower(email)),
  role user_role NOT NULL,
  role_label TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  delivery_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (delivery_status IN ('pending', 'sent', 'failed')),
  delivery_error TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  last_resent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspace_invitations_company_status
  ON workspace_invitations(company_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workspace_invitations_token_hash
  ON workspace_invitations(token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_invitations_pending_email
  ON workspace_invitations(company_id, lower(email)) WHERE status = 'pending';
