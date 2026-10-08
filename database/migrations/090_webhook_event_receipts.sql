-- Migration 090: Durable provider webhook replay receipts. Apply after 089.
--
-- A receipt is claimed in the same PostgreSQL transaction as an accepted
-- ingress write and its durable event intent. Re-running this migration is
-- safe and does not rewrite prior migration history.

CREATE TABLE IF NOT EXISTS webhook_event_receipts (
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  connection_id UUID NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('samsara', 'geotab', 'teltonika', 'ruptela', 'generic', 'telematics')),
  provider_event_id TEXT NOT NULL CHECK (length(provider_event_id) > 0),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT webhook_event_receipts_identity_uniq
    UNIQUE (tenant_id, connection_id, provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS webhook_event_receipts_tenant_received_idx
  ON webhook_event_receipts (tenant_id, received_at DESC);

CREATE INDEX IF NOT EXISTS webhook_event_receipts_connection_received_idx
  ON webhook_event_receipts (connection_id, received_at DESC);
