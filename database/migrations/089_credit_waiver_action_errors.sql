-- Migration: Persist formal invoice waivers and structured action failures.
-- Apply after 088_shipment_archive_and_settlements.sql. Idempotent.

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS waived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS waived_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS waiver_reason TEXT;

ALTER TABLE action_invocations
  ADD COLUMN IF NOT EXISTS error_code TEXT,
  ADD COLUMN IF NOT EXISTS error_details JSONB;

-- action.load.assign already has a closed DTO/handler in the API. Keep the
-- database vocabulary aligned so a persisted Quick Assign invocation can be
-- recorded and so tenants can grant it explicitly.
ALTER TABLE action_invocations
  DROP CONSTRAINT IF EXISTS action_invocations_action_kind_check;
ALTER TABLE action_invocations
  ADD CONSTRAINT action_invocations_action_kind_check CHECK (
    action_kind IN (
      'action.notification.create', 'action.workflow.run', 'action.record.update',
      'action.connector.invoke', 'action.load.assign'
    )
  );

ALTER TABLE installed_action_grants
  DROP CONSTRAINT IF EXISTS installed_action_grants_action_kind_check;
ALTER TABLE installed_action_grants
  ADD CONSTRAINT installed_action_grants_action_kind_check CHECK (
    action_kind IN (
      'action.notification.create', 'action.workflow.run', 'action.record.update',
      'action.connector.invoke', 'action.load.assign'
    )
  );
