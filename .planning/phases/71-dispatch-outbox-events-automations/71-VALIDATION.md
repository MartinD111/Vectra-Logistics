# Phase 71: Dispatch Outbox Events & Automations - Validation

## Requirements Covered
- **DISPATCH-04:** Dispatcher can assign carriers, drivers, and fleet equipment (tractor/trailer) to loads with automatic assignment auditing.
- **EXEC-01:** Dispatch actions emit durable outbox events (`dispatch.load.assigned`, `dispatch.load.dispatched`, `dispatch.load.completed`, `dispatch.exception.alert`).
- **EXEC-02:** Dispatch events trigger automated notifications and workflow automations (including carrier/shipper email notifications and webhook dispatches).

## Automated Test Suites

### 1. Dispatch Outbox Service Unit Tests
File: `apps/api/src/domains/fleet/dispatch-outbox.service.test.ts`
- Verifies `assignEquipmentAndDriver`:
  - Assigns carrier, driver, tractor, trailer, carrier_email, driver_email.
  - Updates load collection record with tractor/trailer plates and timestamps.
  - Inserts durable event `dispatch.load.assigned` into `event_outbox` table in same transaction.
  - Asserts credit limit check blocks assignment when client is over limit (HTTP 403).
- Verifies `transitionLoadStatus`:
  - Transition to `dispatched` updates load and emits durable event `dispatch.load.dispatched`.
  - Transition to `delivered` or `completed` updates load and emits durable event `dispatch.load.completed`.
- Verifies `reportException`:
  - Emits durable event `dispatch.exception.alert` with severity (`warning` | `critical`), exception type, location, and description.

### 2. Dispatch Events Projector Unit Tests
File: `apps/api/src/domains/fleet/dispatch-events.projector.test.ts`
- Verifies projection of `dispatch.load.assigned`:
  - Inserts `activity_events` audit record.
  - Triggers in-app notification via `notificationsService.create`.
  - Generates and dispatches carrier assignment packet email (or simulation).
- Verifies projection of `dispatch.load.dispatched`:
  - Generates shipper dispatch notice email.
- Verifies projection of `dispatch.load.completed`:
  - Generates shipper delivery confirmation email.
- Verifies projection of `dispatch.exception.alert`:
  - Emits high-priority dispatcher alert and exception email.
- Verifies Outbound Webhooks:
  - Signs payload with HMAC-SHA256 (`X-Vectra-Signature`).
  - Logs delivery attempt in `webhook_delivery_logs`.
- Verifies Workflow Event Triggers:
  - Matches active workflows configured with `trigger.dispatch`.
  - Spawns workflow run and executes workflow steps.

## Manual & Dispatcher UAT Verification Flow
1. **Equipment Assignment & Audit Verification**:
   - Navigate to `/dispatch`.
   - Open a load in `LoadBuilderDrawer`.
   - Select Carrier, enter Carrier Email, Driver, Driver Email, Tractor Plate, and Trailer Plate.
   - Click "Assign Equipment & Driver" -> verify assignment is saved and assignment audit callout appears.
   - Confirm Credit Risk Semaphore blocks assignment if client is over limit.
2. **Exception Reporting Verification**:
   - In `LoadBuilderDrawer`, click "Report Exception".
   - Select Exception Type (e.g. "Vehicle Breakdown"), Severity "Critical", enter location and description.
   - Submit -> verify notification alert appears and outbox event is created.
3. **Automations & Webhooks Drawer Verification**:
   - Click "Automations & Webhooks" in `/dispatch` toolbar.
   - View active automations subscribing to dispatch events.
   - Configure an outbound webhook endpoint.
   - Inspect the Event Stream tab to observe live outbox events.
4. **Workflow Builder Integration**:
   - Open `/automations`.
   - Add a `Dispatch Event` trigger node to a workflow.
   - Select `dispatch.load.assigned`.
   - Connect to notification action with variables e.g. `Load {{load_number}} assigned to {{carrier_name}}`.
   - Save and publish workflow -> confirm it triggers when a load is assigned.

## Pass Criteria
- All automated unit tests in `apps/api/src/domains/fleet/dispatch*.test.ts` pass.
- TypeScript compiles cleanly in `apps/api` (`npx tsc --noEmit -p apps/api/tsconfig.json`).
- Workspaces frontend builds cleanly without regressions.
