# Phase 71: Dispatch Outbox Events & Automations - Research

**Phase:** 71  
**Goal:** Emit durable outbox events on dispatch lifecycle changes and trigger workflow automations and notifications.  
**Requirements:** DISPATCH-04, EXEC-01, EXEC-02  
**Success Criteria:**
1. Carrier and driver assignment triggers `dispatch.load.assigned` durable outbox events.
2. Dispatch transitions emit events that trigger automated email notifications to carriers and shippers.
3. Mini-program workflows can subscribe to dispatch events for custom business automations.

---

## 1. Architectural Context & Current State

### 1.1 The Event Spine & Outbox Pattern
The platform established a durable event spine in Phase 26 (`026_event_outbox.sql`) and Phase 29 (`apps/api/src/core/events/outbox.ts`):
- `event_outbox` table stores domain events with guaranteed transactional consistency:
  - `(tenant_id, event_id)` uniqueness.
  - Columns: `event_name`, `envelope_version`, `actor_id`, `object_type`, `object_id`, `project_id`, `payload`, `status` (`pending`, `publishing`, `published`, `failed`), `attempts`, `max_attempts`, `next_attempt_at`, `locked_at`, `locked_by`.
- Events are claimed by `eventOutbox.worker.ts` via BullMQ (`claimDueEvents`), which invokes `publishDurableEvent(event)`:
  - `publishDurableEvent` runs registered `EVENT_PROJECTORS[event.event_name]` within a database transaction.
  - Existing projectors: `records.collection.created` and a stub for `dispatch.load.assigned` (which currently only writes to `activity_events`).
- **Gap Identified:**
  1. Assignment in `action.load.assign` does not currently write to `event_outbox` (it merely records to `activity_events`).
  2. Status transitions (`dispatched`, `completed`) in `dispatch.service.ts::transitionLoadStatus` do not emit any outbox events.
  3. No durable outbox event exists for dispatch exceptions (`dispatch.exception.alert`).
  4. Projector for `dispatch.*` does not send email notifications to carriers/shippers, does not dispatch webhooks, and does not wake up workflow triggers.

### 1.2 Equipment & Driver Assignment (DISPATCH-04)
- Current `Loads` schema only contains:
  - `carrier` (text / relation)
  - `driver` (text / relation)
  - `vehicle_plate` (text)
- DISPATCH-04 requires assigning carriers, drivers, and fleet equipment (**tractor and trailer**) with automatic assignment auditing:
  - Tractor plate / tractor equipment ID.
  - Trailer plate / trailer equipment ID.
  - Carrier email & Driver email for automated dispatch packets.
  - Assignment timestamp and actor auditing (`assigned_at`, `assigned_by`).
  - Credit-risk semaphore check before assignment is confirmed.

### 1.3 Event Catalog Additions (EXEC-01)
Phase 71 formally adds four standard events to the durable event catalog (`docs/specs/core/event-catalog.md`):
1. `dispatch.load.assigned`:
   - Emitted when a dispatcher assigns carrier, driver, tractor, trailer to a load.
   - Payload: `{ load_id, load_number, carrier_name, carrier_email, driver_name, driver_email, tractor_plate, trailer_plate, agreed_rate, client_id, assigned_at, assigned_by }`.
2. `dispatch.load.dispatched`:
   - Emitted when a load transitions to `dispatched` status.
   - Payload: `{ load_id, load_number, carrier_name, carrier_email, driver_name, driver_email, tractor_plate, trailer_plate, dispatched_at, note }`.
3. `dispatch.load.completed`:
   - Emitted when a load reaches `delivered` or `completed` status.
   - Payload: `{ load_id, load_number, carrier_name, driver_name, completed_at, status, note, invoice_number }`.
4. `dispatch.exception.alert`:
   - Emitted on dispatch delays, route deviations, AETR violations, or manual exception reporting.
   - Payload: `{ load_id, load_number, exception_type, severity, description, location, timestamp, reported_by }`.

### 1.4 Notification & Delivery Channels (EXEC-02)
- **In-App Realtime:**
  - `notificationsService.create`: creates unread notification record + emits Socket.io event `notification:new` to dispatcher room.
- **Carrier & Shipper Emails:**
  - `dispatch.load.assigned` -> Carrier Dispatch Packet (load number, stop sequence, pickup/delivery times, agreed rate, equipment required).
  - `dispatch.load.dispatched` -> Shipper Dispatch Notice (tracking link, pickup confirmation, estimated delivery).
  - `dispatch.load.completed` -> Shipper Proof of Delivery & Invoice Notice.
  - `dispatch.exception.alert` -> Carrier & Dispatcher Critical Exception Alert.
  - Uses `outlookService.sendEmail` or structured simulated delivery when Outlook is in demo mode or not connected, with audit records in `activity_events`.
- **Outbound Webhook Pipeline:**
  - New `webhook_subscriptions` table for tenants to configure outbound webhook targets for `dispatch.*` events.
  - Outbox projector signs requests with HMAC-SHA256 (`X-Vectra-Signature`) and logs delivery outcomes in `webhook_delivery_logs`.
- **Workflow / Automation Subscription (Success Criterion 3):**
  - Workflows domain (`apps/api/src/domains/workflows/`) currently only supports `trigger.manual`.
  - Adding `trigger.dispatch` node:
    - Allows workflows to trigger on `dispatch.load.assigned`, `dispatch.load.dispatched`, `dispatch.load.completed`, or `dispatch.exception.alert`.
    - Workflows execute actions (e.g. create notifications, dispatch webhooks, run mini-program tasks) with access to the event payload variables (`{{load_number}}`, `{{carrier_name}}`, `{{driver_name}}`, `{{exception_type}}`).

---

## 2. Threat Modeling & Security (ASVS L1)

| Threat ID | Threat Category | Description | Mitigation |
|-----------|-----------------|-------------|------------|
| **T-71-01** | Tenant Data Leak via Outbox Publication | An outbox event published for Tenant A triggers notifications, webhooks, or workflows belonging to Tenant B. | All queries for subscriptions, webhooks, users, and workflows are strictly scoped by `tenant_id = $event.tenant_id`. No cross-tenant broadcasts. |
| **T-71-02** | Webhook Forgery & Replay Attacks | A malicious third party intercepts or spoofs outbound dispatch webhooks. | Outbound webhooks include timestamped HMAC-SHA256 signature (`X-Vectra-Signature: sha256=...`, `X-Vectra-Timestamp: ...`) computed from the subscription's secret key. |
| **T-71-03** | Unauthorized Assignment & Credit Risk Bypass | A dispatcher or API caller bypasses credit checks when assigning equipment and carrier to a load. | `assignEquipmentAndDriver` and `action.load.assign` enforce `invoicingService.assertCreditOk` before committing assignment; credit-risk failures reject with HTTP 403. |
| **T-71-04** | Email Spoofing & Phishing Vectors | Inbound user text in exception notes or assignment names injects malicious header strings or script tags into automated carrier/shipper emails. | All email subject and body content is constructed using sanitized templates with HTML escaping and strict field validation. |
| **T-71-05** | Workflow Execution Loops / Cascades | A workflow triggered by a dispatch event triggers another action that causes an infinite event loop. | Workflow trigger nodes reject recursive event publication (`causation_id` chain tracking and execution depth limit of 1 for automated runs). |

---

## 3. Database Schema Design (Migration 066)

```sql
-- Migration: Phase 71 Dispatch Outbox Events & Automations
-- Expands Loads schema with tractor/trailer equipment and adds webhook subscriptions.

-- 1. Update Loads collection schema for existing companies
UPDATE data_collections
SET schema = schema || '[
  {"id": "tractor_plate", "name": "Tractor Plate", "type": "text"},
  {"id": "trailer_plate", "name": "Trailer Plate", "type": "text"},
  {"id": "carrier_email", "name": "Carrier Email", "type": "text"},
  {"id": "driver_email", "name": "Driver Email", "type": "text"},
  {"id": "assigned_at", "name": "Assigned At", "type": "text"},
  {"id": "assigned_by", "name": "Assigned By", "type": "text"},
  {"id": "dispatched_at", "name": "Dispatched At", "type": "text"},
  {"id": "completed_at", "name": "Completed At", "type": "text"}
]'::jsonb
WHERE name = 'Loads'
AND NOT (schema @> '[{"id": "tractor_plate"}]'::jsonb);

-- 2. Create Webhook Subscriptions table
CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  events TEXT[] NOT NULL DEFAULT '{"dispatch.*"}',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS webhook_subscriptions_company_idx
  ON webhook_subscriptions (company_id)
  WHERE enabled = TRUE;

-- 3. Create Webhook Delivery Logs table
CREATE TABLE IF NOT EXISTS webhook_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES webhook_subscriptions(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL,
  event_id UUID,
  status TEXT NOT NULL CHECK (status IN ('delivered', 'failed')),
  status_code INTEGER,
  error_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS webhook_delivery_logs_recent_idx
  ON webhook_delivery_logs (company_id, subscription_id, created_at DESC);
```

---

## 4. Execution Waves & Plan Breakdown

- **Wave 1: Plan 71-01 (Backend Engine & Outbox Spine)**
  - Migration 066 (`066_dispatch_outbox_automations.sql`).
  - Dispatch types & DTOs for equipment assignment and exception reporting.
  - `dispatch.service.ts` enhancements:
    - `assignEquipmentAndDriver`: transactional update of Load + `event_outbox` insertion (`dispatch.load.assigned`) + credit risk assertion.
    - `transitionLoadStatus`: transactional status update + `event_outbox` insertion (`dispatch.load.dispatched`, `dispatch.load.completed`).
    - `reportException`: `event_outbox` insertion (`dispatch.exception.alert`).
  - `actions.handlers.ts`: update `action.load.assign` to write outbox row and support tractor/trailer.
  - `dispatch-events.projector.ts`:
    - Handles `dispatch.*` outbox publication.
    - Projects to `activity_events`.
    - Generates and delivers carrier/shipper automated email templates.
    - Dispatches signed HTTP requests to `webhook_subscriptions` and records delivery logs.
    - Triggers matching event-based workflows in `workflows.service.ts`.
  - Unit tests for dispatch outbox events, assignment auditing, webhook delivery, and email notifications.

- **Wave 2: Plan 71-02 (Frontend Dispatch UI & Automations Builder)**
  - Workspaces API client & hooks for dispatch assignments, exceptions, and webhooks.
  - `LoadBuilderDrawer.tsx`:
    - Equipment Assignment section (Carrier + email, Driver + email + AETR badge, Tractor plate, Trailer plate).
    - Assignment audit card with timestamp & dispatcher identity.
    - "Report Exception" button & modal (exception type, severity, description -> emits `dispatch.exception.alert`).
  - `WorkflowBuilder.tsx` & `NodeSidebar.tsx`:
    - Add `Dispatch Event Trigger` (`trigger.dispatch`) with event dropdown.
    - Support event payload variable placeholders (`{{load_number}}`, `{{carrier_name}}`, `{{exception_type}}`).
  - Dispatch Automations Drawer on `/dispatch`:
    - Tab 1: Dispatch Automations (active workflows triggered on dispatch events).
    - Tab 2: Outbound Webhooks (configured endpoints, event subscriptions, test ping).
    - Tab 3: Dispatch Outbox Event Log (live audit of recent `dispatch.*` events).
