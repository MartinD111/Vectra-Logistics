-- 105_driver_pwa_tasks.sql
-- Purpose: Driver-first PWA (MVP-PWA-01 / Phase 101) — optional user_id binding
-- on drivers and idempotent driver stop/POD event ledger for safe offline retries.
-- Idempotency: Safe to re-run on fresh, legacy, or already-migrated databases.

ALTER TABLE drivers
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS drivers_company_user_uniq
  ON drivers (company_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS driver_task_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
  load_id UUID NOT NULL,
  stop_id TEXT,
  idempotency_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('arrived', 'picked_up', 'delivered', 'failed', 'pod_uploaded')),
  note TEXT,
  failure_reason TEXT,
  recipient_name TEXT,
  pod_document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  pod_url TEXT,
  client_recorded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS driver_task_events_company_load_idx
  ON driver_task_events (company_id, load_id, created_at DESC);
