-- Server-side JWT & session revocation support:
--   1. Per-user token_version invalidated on password reset or logout-all.
--   2. Per-token jti revocation table for explicit single-session logout.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS revoked_jwt_tokens (
  jti        TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_revoked_jwt_tokens_expires_at
  ON revoked_jwt_tokens(expires_at);
