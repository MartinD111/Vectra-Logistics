# Vectra Platform Roadmap

## Current Milestone

**Milestone v10.0: Carrier EDI, Direct Telematics & Dispatching Vertical Slice**  
**Status:** Complete (9/9 phases complete)  

Deliver a complete operational vertical slice connecting carrier EDI exchange, live vehicle telematics, and real-time dispatching with credit-risk enforcement into the Vectra platform.

| # | Phase | Goal | Requirements | Success Criteria |
|---|-------|------|--------------|------------------|
| 64 | Logistics Core Records & Load Builder | Shipment and load lifecycle in collection records with stop sequencing | DISPATCH-01, DISPATCH-02 | Complete (2026-09-03) |
| 65 | Credit-Risk Semaphore & Dispatch Guard | Action-level credit risk check & visual semaphore warning | DISPATCH-03 | Complete (2026-09-03) |
| 66 | Direct Telematics & Tachograph Engine | Samsara/Geotab connectors, geofence stop events, and AETR driving-hours | TELEM-01, TELEM-02, TELEM-03 | Complete (2026-09-03) |
| 67 | Interactive Fleet & Dispatch Map | Leaflet real-time map with vehicle telemetry and corridor progression | TELEM-04 | Complete (2026-09-03) |
| 68 | Carrier EDI 204 & 990 Engine | Inbound/outbound load tenders & response handling (ANSI X12) | EDI-01, EDI-02 | Complete (2026-09-03) |
| 69 | Carrier EDI 214 Shipment Status Exchange | Tracking milestones, timestamps, and transit exception reports | EDI-03 | Complete (2026-09-04) |
| 70 | Carrier EDI 210 Freight Invoicing | Delivered load-to-invoice generation and EDI 210 serialization | EDI-04 | Complete (2026-09-04) |
| 71 | Dispatch Outbox Events & Automations | Carrier/driver assignment, outbox events, and workflow notifications | DISPATCH-04, EXEC-01, EXEC-02 | Complete (2026-09-04) |
| 72 | Vertical Slice E2E Verification & Playbook | End-to-end integration test suite and dispatcher operations guide | VERIF-01, VERIF-02 | Complete (2026-09-05) |

---

## Phase Details

### Phase 64: Logistics Core Records & Load Builder
**Goal:** Establish shipments, loads, and stop sequencing as first-class collection records with complete lifecycle states.  
**Requirements:** DISPATCH-01, DISPATCH-02  
**Success criteria:**
1. Shipments and loads are managed as validated collection records with schema enforcement and lifecycle transitions (`draft` → `assigned` → `dispatched` → `in_transit` → `delivered` → `completed`).
2. Load builder allows sequencing multi-stop pickup and delivery points with stop reordering.
3. Dispatchers can manually override stop statuses with audit logging.

### Phase 65: Credit-Risk Semaphore & Dispatch Guard
**Goal:** Prevent dispatching loads to clients exceeding credit limits or carrying prohibitive credit risk.  
**Requirements:** DISPATCH-03  
**Success criteria:**
1. Selecting an at-risk or over-limit client displays a prominent visual semaphore indicator (red frosted glass).
2. The `action.load.assign` action rejects over-limit assignments with an explicit HTTP 403 error.

### Phase 66: Direct Telematics & Tachograph Engine
**Goal:** Ingest live telematics from Samsara and Geotab feeds, trigger geofence arrival/departure events, and track AETR driver compliance.  
**Requirements:** TELEM-01, TELEM-02, TELEM-03  
**Success criteria:**
1. Samsara and Geotab webhooks and polling adapters ingest vehicle positions, speeds, and trip statuses.
2. Geofence entries and exits automatically update associated stop statuses to arrived/departed.
3. Real-time AETR / EC 561-2006 tachograph compliance tracking calculates driving limits and surfaces warnings and violations.

### Phase 67: Interactive Fleet & Dispatch Map
**Goal:** Provide an interactive dispatcher map rendering live fleet positions, corridor routes, and load statuses.  
**Requirements:** TELEM-04  
**Success criteria:**
1. Leaflet map renders real-time vehicle markers, current routes, and corridor progression with responsive popups.
2. Graceful fallback on missing GPS coordinates with clear status badges.

### Phase 68: Carrier EDI 204 & 990 Engine
**Goal:** Implement ANSI ASC X12 EDI 204 Motor Carrier Load Tender generation and EDI 990 Tender Response processing.  
**Requirements:** EDI-01, EDI-02  
**Success criteria:**
1. Outbound EDI 204 documents are generated from load specifications with compliant segments (ST, B2, L11, S5, G62, N1, OID, SE).
2. Inbound EDI 204 documents are parsed, validated, and translated into load records.
3. EDI 990 acceptance/rejection responses update carrier tender state accordingly.

### Phase 69: Carrier EDI 214 Shipment Status Exchange
**Goal:** Ingest and generate EDI 214 Shipment Status messages for automated tracking and milestone synchronization.  
**Requirements:** EDI-03  
**Success criteria:**
1. System serializes stop arrivals, departures, and delivery confirmations into compliant EDI 214 messages.
2. Inbound EDI 214 status messages from external carriers update load tracking timestamps and exception flags.

### Phase 70: Carrier EDI 210 Freight Invoicing
**Goal:** Generate EDI 210 Freight Details and Invoices from delivered loads with line items and accessorial charges.  
**Requirements:** EDI-04  
**Success criteria:**
1. Delivered loads map directly to invoice records including freight charges, fuel surcharges, and accessorial fees.
2. System serializes invoice records into standard EDI 210 format with validation checks.

### Phase 71: Dispatch Outbox Events & Automations
**Goal:** Emit durable outbox events on dispatch lifecycle changes and trigger workflow automations and notifications.  
**Requirements:** DISPATCH-04, EXEC-01, EXEC-02  
**Success criteria:**
1. Carrier and driver assignment triggers `dispatch.load.assigned` durable outbox events.
2. Dispatch transitions emit events that trigger automated email notifications to carriers and shippers.
3. Mini-program workflows can subscribe to dispatch events for custom business automations.

### Phase 72: Vertical Slice E2E Verification & Playbook
**Goal:** Verify the full operational loop end-to-end and document dispatcher operations and EDI specifications.  
**Requirements:** VERIF-01, VERIF-02  
**Success criteria:**
1. Automated integration suite executes the end-to-end flow: EDI 204 Tender → 990 Accept → Credit Risk Guard → Dispatch → Telematics/Tachograph → EDI 214 Status → Delivery → EDI 210 Invoice.
2. Dispatcher operational guide (`DISPATCH-PLAYBOOK.md`) and EDI integration specification (`EDI-INTEGRATION-GUIDE.md`) are complete and verified.

---

## Archived Milestones

- **[Milestone v9.0: AI Project Programs & Dashboards](milestones/v9.0-ROADMAP.md)** (Shipped: 2026-09-03) — 9 phases (55–63), 16 plans. Core commercial pipeline (`intake → discuss → plan → run → metrics → dashboard`), statistics data plane, Command Center dashboard, and market pilot operational suite.
- **[Milestone v8.0: Logistics Vertical Slice](milestones/v8.0-ROADMAP.md)** (Superseded: 2026-08-12)
- **[Milestone v7.0: Mini Program v3 & Connector Lifecycle](milestones/v7.0-ROADMAP.md)** (Shipped: 2026-08-12)
- **[Milestone v6.0: Unified Workspace Hierarchy](milestones/v6.0-ROADMAP.md)** (Shipped: 2026-07-20)
- **[Milestone v5.0: Platform Foundation & Durable Execution](milestones/v5.0-ROADMAP.md)** (Shipped: 2026-07-15)
- **[Milestone v4.0: Workspace Records & Views](milestones/v4.0-ROADMAP.md)** (Shipped: 2026-07-08)
- **[Milestone v3.0: On-Premise GA](milestones/v3.0-ROADMAP.md)** (Shipped: 2026-06-30)
- **[Milestone v2.0: Workspace Engine](milestones/v2.0-ROADMAP.md)** (Shipped: 2026-06-15)
- **[Milestone v1.0: CRM Rework](milestones/v1.0-ROADMAP.md)** (Shipped: 2026-06-01)
