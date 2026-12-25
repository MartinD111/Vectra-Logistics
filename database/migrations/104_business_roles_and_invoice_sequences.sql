-- Business role enum values (BE-03 / ROLE-02) and atomic invoice sequence
-- counters + POD invoice idempotency index (BE-12 / FIN-01).
-- Idempotent; safe to re-run inside a transaction in PostgreSQL 15.

ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'dispatcher';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'logist';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'finance';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'driver';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'viewer';

CREATE TABLE IF NOT EXISTS invoice_number_counters (
  company_id UUID    NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  year       INTEGER NOT NULL,
  last_seq   INTEGER NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (company_id, year)
);

CREATE UNIQUE INDEX IF NOT EXISTS invoices_company_pod_request_uniq
  ON invoices (company_id, pod_request_id)
  WHERE pod_request_id IS NOT NULL;
