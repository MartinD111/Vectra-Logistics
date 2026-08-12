# Milestone v8.0 Roadmap

**12 phases** | **12 requirements mapped** | All covered ✓

| # | Phase | Goal | Requirements | Success Criteria |
|---|-------|------|--------------|------------------|
| 43 | Logistics Core Models | Shipment and load creation using collection_records and collection-views | CORE-01, CORE-02, CORE-06 | 3 |
| 44 | Carrier & Driver Dispatching | Assign carriers, drivers, and build stop sequences | CORE-03, CORE-04 | 3 |
| 45 | Risk Semaphore Enforcement | 1/1 | Complete   | 2026-08-12 |
| 46 | Execution & Overrides | Manual stop status overrides and driver updates | EXEC-01, EXEC-02 | 2 |
| 47 | Telematics & Mapping | 1/1 | Complete   | 2026-08-12 |
| 48 | Action-Driven Notifications | Dispatch actions emit events for email and workflows | NOTIF-01, NOTIF-02 | 2 |
| 49 | Verify Core Models | Missing verification for Phase 43 | CORE-01, CORE-02, CORE-06 | 1 |
| 50 | Implement Carrier & Driver Dispatching | Close uncompleted Phase 44 gaps | CORE-03, CORE-04 | 3 |
| 51 | Verify Risk Semaphore | Missing verification for Phase 45 | CORE-05 | 1 |
| 52 | Implement Telematics Status | Close missing Phase 46 gaps | EXEC-01, EXEC-02 | 3 |
| 53 | Verify Telematics Mapping | Missing verification for Phase 47 | EXEC-03, EXEC-04 | 1 |
| 54 | Verify Action-Driven Notifications | Missing verification for Phase 48 | NOTIF-01, NOTIF-02 | 1 |

## Phase Details

### Phase 43: Logistics Core Models
**Goal:** Shipment and load creation using collection_records and collection-views
**Requirements:** CORE-01, CORE-02, CORE-06
**Success criteria:**
1. User can create a shipment record using the collection schema.
2. User can group multiple shipments into a single load record.
3. Users can view shipments and loads in the standard `collection-view` board/table.

### Phase 44: Carrier & Driver Dispatching
**Goal:** Assign carriers, drivers, and build stop sequences
**Requirements:** CORE-03, CORE-04
**Success criteria:**
1. User can assign a carrier and a driver to an existing load.
2. User can create a sequence of stops for a load.
3. User can reorder stops and see the updated sequence.

### Phase 45: Risk Semaphore Enforcement
**Goal:** Credit limit hard block on load assignment using action framework
**Requirements:** CORE-05
**Success criteria:**
1. Selecting an over-limit client for a load shows an immediate visual warning (red frosted-glass).
2. The `load.assign` action rejects the request with a 403 error if the client's `credit_risk` exceeds thresholds.

### Phase 46: Execution & Overrides
**Goal:** Manual stop status overrides and driver updates
**Requirements:** EXEC-01, EXEC-02
**Success criteria:**
1. Dispatchers can see driver statuses correctly reflected in the UI.
2. Dispatchers can manually override a stop status (e.g. mark as arrived).

### Phase 47: Telematics & Mapping
**Goal:** Real-time map views and automated arrival via Samsara/Geotab
**Requirements:** EXEC-03, EXEC-04
**Success criteria:**
1. Webhooks from telematics connectors successfully update stop arrival/departure status automatically.
2. Real-time map component renders active loads and current known stop positions using Leaflet.
3. Map view correctly handles empty states and gracefully falls back on missing GPS data.

### Phase 48: Action-Driven Notifications
**Goal:** Dispatch actions emit events for email and workflows
**Requirements:** NOTIF-01, NOTIF-02
**Success criteria:**
1. Dispatching a load emits a durable outbox event that triggers a basic email notification.
2. Action-driven workflow plugins (e.g., Gmail connector) successfully receive the dispatch event and send the corresponding templated message.

### Phase 49: Verify Core Models
**Goal:** Close verification gaps from Phase 43
**Requirements:** CORE-01, CORE-02, CORE-06
**Gap Closure:** Closes gaps from audit (missing VERIFICATION.md)

### Phase 50: Implement Carrier & Driver Dispatching
**Goal:** Implement features and close gaps for uncompleted Phase 44
**Requirements:** CORE-03, CORE-04
**Gap Closure:** Closes gaps from audit

### Phase 51: Verify Risk Semaphore Enforcement
**Goal:** Close verification gaps from Phase 45
**Requirements:** CORE-05
**Gap Closure:** Closes gaps from audit (missing VERIFICATION.md)

### Phase 52: Implement Telematics Status
**Goal:** Implement features and close gaps for missing Phase 46
**Requirements:** EXEC-01, EXEC-02
**Gap Closure:** Closes gaps from audit

### Phase 53: Verify Telematics Mapping
**Goal:** Close verification gaps from Phase 47
**Requirements:** EXEC-03, EXEC-04
**Gap Closure:** Closes gaps from audit (missing VERIFICATION.md)

### Phase 54: Verify Action-Driven Notifications
**Goal:** Close verification gaps from Phase 48
**Requirements:** NOTIF-01, NOTIF-02
**Gap Closure:** Closes gaps from audit (missing VERIFICATION.md)
