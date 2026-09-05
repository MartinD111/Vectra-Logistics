# Phase 71 Plan 01 Summary: Dispatch Outbox Events Spine, Equipment Assignment, Automations Projector & Webhooks

## Implementation Overview
Completed all backend tasks for Plan 71-01:
1. **Schema & Migrations (`database/migrations/066_dispatch_outbox_automations.sql`)**:
   - Extended `Loads` collection schema across all existing and newly created companies with equipment and assignment audit fields (`tractor_plate`, `trailer_plate`, `carrier_email`, `driver_email`, `assigned_at`, `assigned_by`, `dispatched_at`, `completed_at`).
   - Created `webhook_subscriptions` and `webhook_delivery_logs` tables with appropriate indexes and cascade constraints.
2. **DTO & Domain Models**:
   - Added `AssignEquipmentDto`, `ReportExceptionDto`, `CreateWebhookSubscriptionDto`, `UpdateWebhookSubscriptionDto` in `apps/api/src/domains/fleet/dto/dispatch.dto.ts`.
   - Defined `WebhookSubscription`, `WebhookDeliveryLog`, `EquipmentAssignmentPayload`, `ExceptionReportPayload` in `apps/api/src/domains/fleet/dispatch.types.ts`.
   - Updated `action.load.assign` DTO with optional `tractor_plate` and `trailer_plate`.
3. **Dispatch & Actions Services**:
   - Implemented `assignEquipmentAndDriver` in `dispatch.service.ts` with credit check verification, transactional record update, and durable `dispatch.load.assigned` outbox emission.
   - Implemented status transitions (`dispatched` -> `dispatch.load.dispatched`, `completed` -> `dispatch.load.completed`).
   - Implemented `reportException` emitting `dispatch.exception.alert`.
   - Implemented webhook subscriptions CRUD and delivery logs querying.
   - Updated `action.load.assign` action handler to invoke `dispatchService.assignEquipmentAndDriver` and emit the durable outbox event.
4. **Outbox Projector & Automations**:
   - Created `apps/api/src/domains/fleet/dispatch-events.projector.ts` handling all 4 dispatch events (`dispatch.load.assigned`, `dispatch.load.dispatched`, `dispatch.load.completed`, `dispatch.exception.alert`):
     - Logs to `activity_events`.
     - Emits realtime WebSocket events.
     - Creates in-app notifications.
     - Generates and dispatches carrier/shipper email notifications (via Outlook Microsoft Graph or simulated delivery).
     - Dispatches HMAC-SHA256 signed outbound webhooks (`X-Vectra-Signature`, `X-Vectra-Timestamp`) with delivery logging.
     - Dispatches mini-program workflow automations via `workflowsService.triggerEventRun`.
   - Registered `projectDispatchEvent` in `apps/api/src/core/events/outbox.ts` for all dispatch event types.
5. **Workflows Engine Extension**:
   - Added `trigger.dispatch` node definition in `workflows.dto.ts` and `workflows.types.ts`.
   - Supported `trigger.dispatch` in `assertMvpGraph` and implemented `triggerEventRun` with template string variable substitution (`{{load_number}}`, `{{carrier_name}}`, etc.).
6. **Tests**:
   - `src/domains/fleet/dispatch-outbox.service.test.ts` (5/5 tests passed).
   - `src/domains/fleet/dispatch-events.projector.test.ts` (3/3 tests passed).
   - `src/domains/actions/actions.dispatch_notifications.test.ts` (2/2 tests passed).
   - All 10 tests passed; TypeScript typecheck (`npx tsc --noEmit`) succeeded with 0 errors.
