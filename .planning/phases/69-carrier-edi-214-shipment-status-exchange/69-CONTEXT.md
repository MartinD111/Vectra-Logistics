# Phase 69: Carrier EDI 214 Shipment Status Exchange - Context

**Gathered:** 2026-09-03  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Implementing an ANSI ASC X12 EDI 214 (Transportation Carrier Shipment Status Message) engine. This encompasses:
1. Outbound generation of compliant EDI 214 messages from load and stop tracking states (departures, arrivals, in-transit checkpoints, and delivery confirmations).
2. Parsing, validating, and ingesting inbound EDI 214 messages from external carriers, automatically advancing stop and load statuses, updating tracking milestones, and recording exception flags (e.g. traffic, weather, breakdown delays).
3. Dispatcher workspace integration with live EDI 214 transmission modals, carrier status message importer, visual milestones timeline, and durable audit records in edi_transactions.

Prior phases established:
- Logistics Core Records & Load Builder (Phase 64)
- Direct Telematics & Tachograph Engine (Phase 66)
- Carrier EDI 204 & 990 Engine (Phase 68)

Next phases will introduce:
- Carrier EDI 210 Freight Invoicing (Phase 70)
- Dispatch Outbox Events & Automations (Phase 71)
</domain>

<decisions>
## Implementation Decisions

### EDI 214 Standard & Enveloping
- **D-01: ANSI ASC X12 Release 004010 Standard**:
  - Enveloping follows standard X12: ISA (fixed 106 characters), GS ('QM' functional identifier code for Transportation Carrier Shipment Status), ST ('214'), SE, GE, IEA.
  - Delimiters: element '*', segment terminator '~', component ':'.
- **D-02: EDI Transactions Audit Store Alignment**:
  - Table edi_transactions (created in migration 063) already supports transaction_type IN ('204', '990', '214', '210').
  - Record all outbound and inbound EDI 214 transactions with transaction_type: '214', direction, control number, carrier SCAC, load reference, raw ANSI X12 text, and parsed JSON payload.

### Segment Architecture for EDI 214
- **D-03: Core Segments & Loops**:
  - B10 Beginning Segment: Reference Number (B1001), Shipment Identification Number (B1002), SCAC (B1003).
  - L11 Reference Identification: PO Number ('PO'), Bill of Lading ('BM'), Shipper ID ('SI').
  - N1 / N3 / N4 Entity Loops: Shipper ('SH'), Consignee ('CN'), Carrier ('CA').
  - LX / AT7 Status Loop:
    - LX: Assigned sequence number (1, 2, ...).
    - AT701: Shipment Status Code:
      - AF: Departed Terminal on Origin Run (Pickup departure)
      - X3: Arrived at Terminal on Origin Run (Pickup arrival)
      - X1: Arrived at Delivery Location
      - D1: Completed Unloading at Delivery Location (Delivered)
      - X6: En Route to Delivery Location (In-transit checkpoint)
      - AG: Estimated Time of Arrival update
      - SD: Shipment Delayed / Exception
    - AT702: Shipment Status Reason / Delay Code (NS Normal, TC Traffic, MD Mechanical Delay, WO Weather Override, HB Held at Border, A1 Missed Delivery).
    - AT705 / AT706: Date (CCYYMMDD) and Time (HHMM) with time code LT or UT.
    - MS1: Location details (City, State, Country).
    - MS2: Equipment details (SCAC, Vehicle plate / Trailer number).
    - K1 / CD: Remarks and human-readable exception descriptions.

### Tracking Milestones & Database Schema (Migration 064)
- **D-04: Collection Schema Enhancements**:
  - Migration 064_edi_214_milestones.sql:
    - Extend Loads collection schema:
      - tracking_milestones: json array of milestone entries [{ code, description, timestamp, location, exception, source }]
      - last_status_code: string (AF, X3, X6, D1, SD)
      - last_status_at: ISO timestamp string
      - last_location: string
      - exception_flag: boolean checkbox
      - exception_reason: string
    - Extend Stops collection schema:
      - arrived_at: ISO timestamp string
      - departed_at: ISO timestamp string
      - completed_at: ISO timestamp string

### Automated Lifecycle Transitions on Inbound 214
- **D-05: State Progression Rules**:
  - X3 (Pickup Arrival): Updates matched pending pickup stop to arrived, sets arrived_at.
  - AF (Pickup Departure): Updates matched pickup stop to departed, sets departed_at. If load is dispatched or assigned, transitions load to in_transit.
  - X1 (Delivery Arrival): Updates matched delivery stop to arrived.
  - D1 (Delivered): Updates matched delivery stop to completed, sets completed_at. When all delivery stops are completed, transitions load to delivered.
  - X6 (En Route): Updates load last_location and last_status_at.
  - SD (Delayed): Flags load exception_flag = true and records exception_reason.

### Dispatcher User Experience
- **D-06: UI Components in Workspaces App**:
  - Edi214StatusModal: Generate, preview, and transmit outbound 214 status messages.
  - Edi214ImportModal: Ingest and simulate carrier status updates with syntax feedback.
  - LoadMilestonesTimeline: Chronological tracking visualizer embedded in the load detail and builder views.
</decisions>

<canonical_refs>
## Canonical References

- apps/api/src/domains/edi/edi.types.ts - EDI interfaces, envelopes, and DTOs
- apps/api/src/domains/edi/edi.parser.ts - ANSI ASC X12 tokenization and parser engine
- apps/api/src/domains/edi/edi.serializer.ts - ANSI ASC X12 serializer and interchange builder
- apps/api/src/domains/edi/edi.repository.ts - Database operations on edi_transactions
- apps/api/src/domains/edi/edi204.service.ts - EDI 204 service pattern
- database/migrations/063_edi_transactions.sql - EDI transactions table schema
</canonical_refs>

<specifics>
## Specific Requirements

- ANSI ASC X12 004010 compliant 214 message format.
- Strict segment count in SE01 matching actual segments between ST and SE.
- Outbound generation supports both single-stop status events and multi-checkpoint milestone summaries.
- Inbound ingestion tolerates variations in whitespace and delimiter configurations (*, ~, :).
</specifics>

<deferred>
## Deferred Ideas

- EDI 210 Freight Invoicing (Phase 70).
- Durable Outbox Events emitting dispatch.status.milestone (Phase 71).
</deferred>
