# Phase 68: Carrier EDI 204 & 990 Engine - Context

**Gathered:** 2026-09-03  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Implementing an ANSI ASC X12 EDI 204 (Motor Carrier Load Tender) and EDI 990 (Response to a Load Tender) engine. This includes outbound generation of compliant EDI 204 documents from load records, parsing, validating, and translating inbound EDI 204 documents into load, stop, and shipment records, and processing inbound/outbound EDI 990 carrier acceptance/rejection responses with tender lifecycle state synchronization.

Later EDI exchanges (EDI 214 Shipment Status in Phase 69, EDI 210 Freight Invoicing in Phase 70) and outbox workflow events (Phase 71) build on top of this foundation.
</domain>

<decisions>
## Implementation Decisions

### EDI Standard & Enveloping Architecture
- **D-01: ANSI ASC X12 Release 004010 Standard**:
  - Implement full ANSI ASC X12 standard compliance (standard version 004010).
  - Segments delimited by standard terminator (`~`) and elements by asterisk (`*`).
  - Strict ISA Interchange Control Header generation (fixed 106 characters) with configurable Sender/Receiver qualifiers and IDs.
  - GS/GE Functional Group headers (`SM` for 204, `GF` for 990) and ST/SE Transaction Set envelopes.
- **D-02: EDI Transactions Audit Store (Migration 063)**:
  - Create table `edi_transactions` via migration `063_edi_transactions.sql` to durably record all inbound and outbound EDI documents, control numbers, transaction types (`204`, `990`), carrier SCAC, load reference, raw ANSI X12 text, parsed JSON payload, status, and validation errors.
  - Update `Loads` collection schema options to formally support `tender_status` (`none`, `tendered`, `accepted`, `declined`, `cancelled`), `tender_carrier_scac`, `tender_response_at`, and `tender_rejection_reason`.

### EDI 204 Load Tender Engine (EDI-01)
- **D-03: Outbound EDI 204 Generation**:
  - Serialize load specification, sequenced stops, and shipment items into compliant X12 segments:
    - `ST` (Transaction Set Header: `204`, control number)
    - `B2` (Beginning Segment: SCAC, Load Number, Payment Method `CC`/`PP`/`TP`)
    - `B2A` (Set Purpose: `00` Original, `04` Change, `01` Cancellation)
    - `L11` (Business References: PO, Bill of Lading, Pickup #)
    - `G62` (Date/Time: Pickup and Delivery scheduled dates and times)
    - `N1`/`N3`/`N4` (Entity identification loops: `SH` Shipper, `CN` Consignee, `CA` Carrier, `BT` Bill-To)
    - `S5` (Stop-off Details loop for each sequenced stop: stop sequence #, reason `LD` Load / `UL` Unload, weight, unit, pallets, scheduled `G62`, facility `N1`/`N3`/`N4`, and `OID` order details)
    - `L3` (Total Weight and Freight Charges)
    - `SE` (Transaction Set Trailer with exact segment count matching `ST02`)
    - Wrapped in `ISA`/`GS` and `GE`/`IEA` envelopes.
- **D-04: Inbound EDI 204 Ingestion & Record Translation**:
  - Resilient tokenizer accepting standard X12 delimiters (`*`, `~`, `:`, `>`).
  - Validation engine checking envelope integrity (segment count, matching control numbers), mandatory segments (`B2`, at least one pickup and one delivery `S5` stop), and valid date formats.
  - Automatic creation/updating of records in `collection_records`:
    - `Loads` record with `load_number`, status `draft` (or `tendered`), carrier SCAC.
    - `Stops` records linked to load with `sequence_index`, `stop_type` (`pickup` vs `delivery`), `location_name`, `address`, and `eta`.
    - `Shipments` record linked to load with origin, destination, and gross weight.

### EDI 990 Tender Response Engine (EDI-02)
- **D-05: Inbound EDI 990 Processing**:
  - Parse `B1` segment: Carrier SCAC (`B101`), Shipment/Load Number (`B102`), Date (`B103`), and Reservation Action Code (`B104`: `'A'` Accepted, `'D'` Declined / Rejected).
  - Match load record by `load_number` or ID.
  - On `'A'` (Accepted):
    - Set `tender_status: 'accepted'`, record `tender_response_at: NOW()`, confirm carrier SCAC.
    - If load is in `draft`, advance status to `assigned`.
  - On `'D'` (Declined):
    - Set `tender_status: 'declined'`, record `tender_response_at: NOW()`, capture rejection reason from `K1` (Remarks) or `N9` reference.
  - Persist transaction audit record in `edi_transactions` with status `'accepted'` or `'rejected'`.
- **D-06: Outbound EDI 990 Generation**:
  - Support outbound EDI 990 response generation when Vectra acts as the motor carrier responding to an inbound customer tender.

### UI Integration in Dispatch Workspace
- **D-07: Dispatcher Tender Controls**:
  - Integrate "Tender Load (EDI 204)" action in `LoadBuilderDrawer` and Loads table.
  - Display tender status badges (`Not Tendered`, `Tendered`, `Accepted`, `Declined`) with visual indicators.
  - Provide a modal with live EDI 204 syntax preview, copy to clipboard, `.x12` file download, and transmission.
- **D-08: Inbound EDI 204 Importer Modal**:
  - Add top-level "Import EDI 204" button in `/dispatch` workspace.
  - Allows pasting raw X12 text or uploading an EDI file, with live parsed stops/shipment preview before committing to database.
- **D-09: Carrier Response Simulation & EDI History Drawer**:
  - Allow dispatchers to test/simulate carrier 990 responses (`Simulate Accept`, `Simulate Decline`) or upload an inbound 990 document.
  - "EDI Transactions" inspection drawer showing audit history of all 204 and 990 exchanges.
</decisions>

<canonical_refs>
## Canonical References

### Project & Requirements
- `.planning/PROJECT.md` — Core value and Milestone v10.0 definition.
- `.planning/REQUIREMENTS.md` — Scoped requirements (EDI-01, EDI-02).
- `.planning/ROADMAP.md` — Phase 68 goals and success criteria.

### Prior Phase Context
- `.planning/phases/64-logistics-core-records-load-builder/64-CONTEXT.md` — Logistics collection schemas (`Loads`, `Stops`, `Shipments`).
- `.planning/phases/65-credit-risk-semaphore-dispatch-guard/65-CONTEXT.md` — Load assignment guard and dispatch modals.
- `.planning/phases/66-direct-telematics-tachograph-engine/66-CONTEXT.md` — Real-time telematics and WebSocket events.
- `.planning/phases/67-interactive-fleet-dispatch-map/67-CONTEXT.md` — Dispatch map and LoadBuilderDrawer integration.

### Database & Migrations
- `database/migrations/062_logistics_core_lifecycle.sql` — Current schema definitions for Loads, Stops, and Shipments.
- `database/migrations/063_edi_transactions.sql` — New migration for EDI transaction tracking and load tender schema updates.

### API & Dispatch Workspace
- `apps/api/src/domains/records/records.repository.ts` — Generic collection records repository.
- `apps/api/src/domains/fleet/dispatch.service.ts` — Stop reordering and load status transitions.
- `apps/workspaces/src/app/(routes)/dispatch/page.tsx` — Dispatch workspace.
- `apps/workspaces/src/components/dispatch/LoadBuilderDrawer.tsx` — Load builder drawer.
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `recordsRepository`: Complete repository for querying and mutating `data_collections` and `collection_records`.
- `dispatchService`: Service for load and stop lifecycle transitions.
- `asyncHandler` & `requireCompany`: Established middleware pattern for authenticated, multi-tenant Express endpoints.
- `Node.js` native test runner (`node:test` + `node:assert/strict`) for unit testing without external mock frameworks.

### Established Patterns
- Express domain routes grouped under `apps/api/src/domains/edi/` with `edi.routes.ts` mounted at `/api/v1/edi`.
- React Query hooks with query key factory in `apps/workspaces/src/lib/hooks/useEdi.ts`.
- Typed API client in `apps/workspaces/src/lib/api/edi.api.ts`.
</code_context>

<specifics>
## Specific Requirements

1. **Compliant Segments**:
   - Outbound EDI 204 must include `ISA`, `GS`, `ST`, `B2`, `B2A`, `L11`, `G62`, `N1`, `N3`, `N4`, `S5`, `OID`, `L3`, `SE`, `GE`, `IEA`.
   - Outbound and inbound EDI 990 must include `ISA`, `GS`, `ST`, `B1`, `N9`/`L11`, `K1`, `SE`, `GE`, `IEA`.
2. **Deterministic Control Number Enveloping**:
   - `ST02` must match `SE02`, `GS06` must match `GE02`, `ISA13` must match `IEA02`.
   - Segment counts in `SE01` must accurately count from `ST` through `SE` inclusive.
3. **Inbound Translation**:
   - Successfully converts raw EDI 204 into a validated `Load` record, sequenced `Stop` records, and `Shipment` record in `collection_records`.
4. **State Transitions on 990**:
   - Acceptance (`B104 = 'A'`) marks tender as accepted and transitions draft loads to assigned.
   - Rejection (`B104 = 'D'`) marks tender as declined and records rejection reason.
</specifics>

<deferred>
## Deferred Items
- EDI 214 Shipment Status messages (milestones, GPS check-ins, exceptions) — Phase 69 (EDI-03).
- EDI 210 Freight Invoicing & billing line items — Phase 70 (EDI-04).
- Dispatch outbox events (`dispatch.load.assigned`, `dispatch.load.tendered`) and email notifications — Phase 71 (DISPATCH-04, EXEC-01).
</deferred>

---

*Phase: 68-carrier-edi-204-990-engine*  
*Context gathered: 2026-09-03*
