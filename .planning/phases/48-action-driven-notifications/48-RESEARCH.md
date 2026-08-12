# Phase 48: Action-Driven Notifications - Technical Research

**Date:** 2026-08-12  
**Status:** Completed  
**Phase:** 48-action-driven-notifications  

---

## 1. Domain & Requirement Analysis

### Requirements
- **NOTIF-01**: System sends basic email notifications upon load assignment.
- **NOTIF-02**: Load dispatch actions emit events to trigger mini-program workflows (e.g., Gmail connector actions).

### User Decisions & Context (48-CONTEXT.md)
- **D-01 (Delivery Mechanism):** Use Connected Gmail/Outlook via durable actions (aligning with Phase 42 connector architecture, acting on behalf of the dispatcher).
- **D-02 (Recipient):** Direct dispatch instructions sent to Carrier / Driver (standard logistics notification target).
- **Discretionary Details:** Clean plain text/HTML dispatch notification format containing load number, carrier/driver details, origin/destination, and assignment timestamp.

---

## 2. Architectural Analysis & Existing Code Assets

### Existing Building Blocks
1. **Action Handler (`apps/api/src/domains/actions/actions.handlers.ts`)**:
   - `ACTION_HANDLERS['action.load.assign']` currently checks credit limits (`assertCreditOk`).
   - Need to enhance or emit durable outbox event upon successful assignment.
2. **Durable Event Outbox (`apps/api/src/core/events/outbox.ts`)**:
   - `insertDurableEvent(client, event)` inside transactional boundaries.
   - `dispatchDueEvents` worker (`apps/api/src/workers/eventOutbox.worker.ts`) processes outbox events asynchronously.
   - Event outbox projectors / handlers table (`EVENT_PROJECTORS`) or dedicated subscribers.
3. **Connectors Service (`apps/api/src/domains/connectors/connectors.service.ts`)**:
   - `invokeConnectorAction(ctx, connectorId, operation, payload)` executes connector operations (e.g. Gmail/Outlook `send_email`).
   - Checks connection status, enabled flag, and `action.connector.invoke` grants.
4. **Workflows Engine (`apps/api/src/domains/workflows/workflows.service.ts`)**:
   - Executes workflow graphs and triggers step runs upon event signals or manual runs.

---

## 3. Implementation Design

### Architecture Flow
1. **Load Assignment Event Emission (`NOTIF-02`)**:
   - When `action.load.assign` succeeds in `actions.handlers.ts` (or when load assignment occurs via records/logistics API), a durable outbox event named `'dispatch.load.assigned'` (or `'load.assigned'`) is inserted into `event_outbox`.
   - Event envelope includes `tenant_id`, `actor_id`, `object_type: 'load'`, `object_id: loadId`, and payload `{ load_id, carrier_name, carrier_email, driver_name, driver_email, load_number, assigned_at }`.

2. **Event Projector & Notification Delivery (`NOTIF-01`)**:
   - Register `'dispatch.load.assigned'` in `EVENT_PROJECTORS` (or notification worker listener).
   - Upon event publication, find active connected email connector (Gmail or Outlook) for the tenant.
   - Dispatch assignment notification email to carrier/driver email address with formatted assignment details.
   - Create user notification via `notificationsService` for audit visibility.

3. **Workflow Integration (`NOTIF-02`)**:
   - Event outbox processing emits event signal that matches active workflow triggers or mini-program triggers for load dispatch.

---

## 4. Security & Risk Mitigations

- **Tenant Isolation**: Event emission and outbox processing are strictly scoped by `tenant_id`.
- **Durable Guarantee**: Notification delivery uses `event_outbox` transactional pattern so email triggers survive process crashes and retries on transient failures.
- **Redaction & Privacy**: Sensitive credential details are protected; email contents log redacted summaries.

---

## 5. Validation Architecture

### Verification Commands & Tests
- Integration tests in `apps/api/src/domains/actions/actions.dispatch_notifications.test.ts` (or `notifications.test.ts`).
- Verification that `action.load.assign` emits durable event and triggers email notification dispatch.
- Verification that missing/disabled connectors handle failure gracefully without rolling back the primary load assignment.
