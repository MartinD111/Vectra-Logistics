-- Migration: Phase 83 Spot Market Providers & Config
-- Creates spot_market_configs table for multi-tenant encrypted storage of external freight exchange credentials (Timocom, Transporeon).
-- Apply after 082. Additive and idempotent.

CREATE TABLE IF NOT EXISTS spot_market_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('timocom', 'transporeon')),
  environment TEXT NOT NULL DEFAULT 'mock' CHECK (environment IN ('mock', 'sandbox', 'production')),
  credentials_enc TEXT,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('unconfigured', 'connected', 'error')),
  last_health_check_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_spot_market_configs_company_provider UNIQUE (company_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_spot_market_configs_company ON spot_market_configs(company_id);
CREATE INDEX IF NOT EXISTS idx_spot_market_configs_provider ON spot_market_configs(provider);
CREATE INDEX IF NOT EXISTS idx_spot_market_configs_status ON spot_market_configs(company_id, status);
