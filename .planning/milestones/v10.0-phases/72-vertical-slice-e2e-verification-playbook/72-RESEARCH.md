# Phase 72: Vertical Slice E2E Verification & Playbook - Research

**Phase:** 72  
**Goal:** Verify the full operational loop end-to-end and document dispatcher operations and EDI specifications.  
**Requirements:** VERIF-01, VERIF-02  
**Success Criteria:**
1. Automated integration suite executes the end-to-end flow: EDI 204 Tender → 990 Accept → Credit Risk Guard → Dispatch → Telematics/Tachograph → EDI 214 Status → Delivery → EDI 210 Invoice.
2. Dispatcher operational guide (`DISPATCH-PLAYBOOK.md`) and EDI integration specification (`EDI-INTEGRATION-GUIDE.md`) are complete and verified.

---

## 1. Architectural Overview of the Logistics Vertical Slice

Milestone v10.0 unified 8 core domains and micro-capabilities into an end-to-end logistics execution platform:
1. **Logistics Core Records & Multi-Stop Load Builder (Phase 64)**:
   - Records collections: `Shipments`, `Loads`, `Stops`, `Carriers`, `Vehicles`, `Drivers`.
   - Lifecycle progression: `draft` → `assigned` → `dispatched` → `in_transit` → `delivered` → `completed`.
   - Multi-stop sequence ordering and manual stop status overrides.
2. **Credit-Risk Semaphore & Dispatch Guard (Phase 65)**:
   - Semaphore evaluator: `creditRisk.evaluator.ts` checks credit limits, exposure, overdue invoices, and risk scores.
   - Assignment guard: `invoicingService.assertCreditOk` throws HTTP 403 `AppError` when assignment pushes client over limit.
3. **Direct Telematics & Tachograph Engine (Phase 66)**:
   - Normalized connector webhooks for Samsara and Geotab (`domains/connectors/webhooks/index.ts`).
   - Geofence arrival/departure triggers that update stop statuses automatically.
   - AETR / EC 561-2006 tachograph compliance calculations (`telematics.service.ts`).
4. **Interactive Fleet & Dispatch Map (Phase 67)**:
   - Real-time GPS coordinates, vehicle markers, corridor progression, and responsive status popups.
5. **Carrier EDI 204 & 990 Engine (Phase 68)**:
   - Inbound and outbound ANSI ASC X12 204 Motor Carrier Load Tenders (`edi204.service.ts`).
   - Inbound EDI 990 Tender Acceptance/Rejection responses (`edi990.service.ts`).
6. **Carrier EDI 214 Shipment Status Exchange (Phase 69)**:
   - Inbound and outbound ANSI ASC X12 214 Shipment Status Messages (`edi214.service.ts`).
   - Milestone codes (`AF`, `X3`, `X1`, `D1`, `SD`), location coordinates, and exception logging.
7. **Carrier EDI 210 Freight Invoicing (Phase 70)**:
   - ANSI ASC X12 210 Motor Carrier Freight Details and Invoice generator (`edi210.service.ts`).
   - Line items, fuel surcharges, accessorial detention charges, VAT/tax handling.
8. **Dispatch Outbox Events & Automations (Phase 71)**:
   - Durable outbox pattern with `event_outbox` table (`026_event_outbox.sql`, `066_dispatch_outbox_automations.sql`).
   - Equipment and driver assignment with tractor/trailer plate tracking and assignment auditing.
   - Dispatch events projector (`dispatch-events.projector.ts`), outbound signed webhooks, and `trigger.dispatch` workflow nodes.

---

## 2. VERIF-01: End-to-End Vertical Slice Integration Test

### 2.1 Test Scope & Sequential Flow
The automated test suite (`apps/api/src/domains/fleet/vertical-slice-e2e.test.ts`) must execute the complete operational lifecycle without mocking internal domain boundaries, ensuring that all 8 phases interoperate seamlessly:

```mermaid
sequenceDiagram
    autonumber
    actor Shipper as Shipper / EDI Partner
    participant EDI204 as EDI 204 Engine
    participant DB as Records & Collections
    participant EDI990 as EDI 990 Engine
    participant Guard as Credit Risk Guard
    participant Dispatch as Dispatch & Outbox
    participant Telem as Telematics & AETR
    participant EDI214 as EDI 214 Status Engine
    participant EDI210 as EDI 210 Invoicing

    Shipper->>EDI204: Inbound EDI 204 Tender
    EDI204->>DB: Create Load (draft) & Stops (pending)
    Shipper->>EDI990: Inbound EDI 990 (Acceptance)
    EDI990->>DB: Update tender_status = 'accepted'
    Dispatch->>Guard: Check Client Credit Risk & Exposure
    Note over Guard: Rejects over-limit client (403)<br/>Allows valid client
    Dispatch->>DB: Assign Carrier, Driver, Tractor, Trailer
    Dispatch->>DB: Emit dispatch.load.assigned outbox event
    Dispatch->>DB: Transition load to 'dispatched'
    Telem->>DB: Geofence Entry (Pickup) -> Stop Arrived
    Telem->>DB: Geofence Exit (Pickup) -> Stop Departed
    Telem->>Telem: Compute Driver AETR Hours (Continuous/Daily/Weekly)
    EDI214->>Shipper: Outbound EDI 214 (Milestone AF - Departed)
    EDI214->>DB: Transition load to 'in_transit'
    Telem->>DB: Geofence Entry (Delivery) -> Stop Arrived
    Dispatch->>DB: Transition load to 'delivered'
    Dispatch->>DB: Emit dispatch.load.completed outbox event
    EDI210->>EDI210: Generate Freight Invoice with Accessorials
    EDI210-->>Shipper: Outbound EDI 210 Freight Details & Invoice
```

### 2.2 Key Test Assertions
1. **EDI 204 Ingestion**:
   - Parses ANSI ASC X12 204 payload with ST, B2, L11, S5, G62, N1, OID, SE segments.
   - Verifies Load is created with valid `load_number`, stops array, and origin/destination coordinates.
2. **EDI 990 Tender Acceptance**:
   - Ingests ANSI ASC X12 990 with B1 segment (`actionCode = 'A'`).
   - Verifies `tender_status` is updated to `accepted`.
3. **Credit Risk Hard Block & Pass**:
   - Invocations with an over-limit client trigger `assertCreditOk` and throw HTTP 403 `AppError`.
   - Invocations with a credit-worthy client succeed without error.
4. **Equipment Assignment & Outbox Event**:
   - Invocations of `assignEquipmentAndDriver` save tractor plate, trailer plate, driver, and carrier.
   - Verifies `event_outbox` contains a valid `dispatch.load.assigned` envelope with matching payload.
5. **Telematics Geofence & AETR Calculation**:
   - Ingests simulated geofence entry and exit payloads.
   - Pickup stop transitions: `pending` → `arrived` → `departed`.
   - `telematicsService.getDriverCompliance` returns valid driving limits and compliant status.
6. **EDI 214 Milestones**:
   - Generates outbound EDI 214 with milestone `AF` (departed pickup).
   - Ingests status update with location details; transitions load to `in_transit`.
7. **Delivery Transition & Completion**:
   - Delivery stop transitions to `arrived` and `completed`.
   - `transitionLoadStatus` transitions load from `in_transit` to `delivered`.
   - Outbox event `dispatch.load.completed` is emitted.
8. **EDI 210 Freight Invoicing**:
   - Delivered load is processed by `edi210Service.generateOutbound210`.
   - Invoice contains freight charge, fuel surcharge, and accessorial fees.
   - Serializes into compliant ANSI ASC X12 210 document with valid B3, C3, N1, N7, S5, L5, L0, L1, L3, SE segments.

---

## 3. VERIF-02: Operational Playbook & EDI Integration Guide

### 3.1 `docs/DISPATCH-PLAYBOOK.md` Scope
The Dispatcher Operational Playbook serves as the practical runbook for logistics dispatchers operating Vectra Workspaces:
- **Load Lifecycle & State Machine**: Detailed guide to each state (`draft`, `tendered`, `assigned`, `dispatched`, `in_transit`, `delivered`, `completed`, `cancelled`).
- **Load Builder & Route Sequencing**: How to add pickup/delivery stops, configure appointment windows, and reorder multi-stop corridors.
- **Credit-Risk Semaphore Management**:
  - Green (Normal): Standard dispatching approved.
  - Amber (Warning): Exposure approaching limit or minor overdue invoices; dispatcher advisory.
  - Red (Frosted Glass Hard Block): Over-limit or critical risk; API 403 enforcement; override and credit manager escalation protocol.
- **Equipment & Driver Assignment**: Selecting vetted carriers, assigning tractor and trailer plates, and automated assignment auditing.
- **Live Telematics & Fleet Map**: Interpreting vehicle marker states, tracking corridor progression, and reacting to GPS telemetry lag.
- **Tachograph / AETR Driver Compliance**: European driving hours rules (4.5h continuous limit, 45min mandatory break, 9h daily limit, 56h weekly limit); handling warning and violation states.
- **Transit Exception Reporting**: Protocol for vehicle breakdowns, traffic delays, weather holds, and AETR emergency stops.
- **Automations, Webhooks & Outbox Stream**: Monitoring automated carrier notifications, shipper delivery alerts, and debugging webhook delivery logs.

### 3.2 `docs/EDI-INTEGRATION-GUIDE.md` Scope
The EDI Integration Guide provides external carrier and shipper technical teams with the exact technical specification for connecting to Vectra's EDI gateway:
- **Interchange Standards**: ANSI ASC X12 Version 004010 standards, delimiters (`*` element, `~` segment, `>` sub-element), control envelopes (`ISA`/`IEA`, `GS`/`GE`, `ST`/`SE`).
- **Transaction Set 204 (Motor Carrier Load Tender)**: Inbound tender ingestion format, outbound tender dispatch, mandatory/optional segments (ST, B2, L11, G62, N1, S5, OID, SE).
- **Transaction Set 990 (Response to a Load Tender)**: Carrier acceptance (`A`) and decline (`D`) semantics, B1 segment structure, rejection reasons.
- **Transaction Set 214 (Shipment Status Message)**: Milestone status codes (`AF`, `X3`, `X1`, `D1`, `SD`), AT7/MS1/MS2 segment loops, exception reporting.
- **Transaction Set 210 (Freight Details & Invoice)**: Delivered load invoicing, freight charges, FSC (fuel surcharge), detention accessorials, B3/C3/N7/L5/L0/L1/L3 segments.
- **API & Webhook Endpoints**: REST endpoints (`/api/v1/edi/...`, `/api/v1/dispatch/...`), webhook payload signatures (`X-Vectra-Signature: sha256=...`), and replay protection headers.
- **Sample EDI Payloads**: Realistic, syntactically valid raw EDI examples for all 4 transactions with annotated segment breakdowns.
