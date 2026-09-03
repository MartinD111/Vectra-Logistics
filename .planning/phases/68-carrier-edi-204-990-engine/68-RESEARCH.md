# Phase 68: Carrier EDI 204 & 990 Engine - Research

## Context and Goal
Phase 68 implements an ANSI ASC X12 EDI 204 Motor Carrier Load Tender engine and EDI 990 Tender Response processing. It satisfies requirements **EDI-01** and **EDI-02**, achieving:
1. Outbound EDI 204 generation from load specifications with compliant segments (ISA, GS, ST, B2, B2A, L11, G62, N1, N3, N4, S5, OID, L3, SE, GE, IEA).
2. Inbound EDI 204 parsing, validation, and automated translation into load, stop, and shipment collection records.
3. Inbound/outbound EDI 990 carrier acceptance/rejection processing with bidirectional tender lifecycle state transitions.

## Technical Architecture & ANSI ASC X12 Standards

### 1. ANSI ASC X12 Enveloping & Delimiters
EDI documents follow the standard ANSI ASC X12 Release 004010 standard:
- **Element Delimiter**: `*` (asterisk)
- **Segment Terminator**: `~` (tilde)
- **Sub-element / Component Delimiter**: `:` (colon) or `>` (greater-than)
- **ISA Interchange Control Header**: Strict 106-character fixed-width segment containing:
  - Authorization & Security info (blank padded)
  - Sender / Receiver ID Qualifiers (e.g. `ZZ`) and IDs (15 characters space-padded)
  - Date (`YYMMDD`) & Time (`HHMM`)
  - Control Version (`00401`) & 9-digit Interchange Control Number (`000000001`)
  - Acknowledgment flag (`0`) & Usage flag (`P` Production or `T` Test)
- **GS Functional Group Header**:
  - `SM` for Motor Carrier Load Tender (204)
  - `GF` for Response to a Load Tender (990)
  - Application Sender/Receiver, `CCYYMMDD`, `HHMM`, Group Control Number, Standard `004010`
- **Trailers**:
  - `SE`: Transaction segment count (including ST and SE) and matching control number
  - `GE`: Included sets count (`1`) and matching GS control number
  - `IEA`: Included groups count (`1`) and matching ISA control number

### 2. Segment Mapping: Load Specification to EDI 204
The outbound EDI 204 serializes Vectra collection records into X12 segments:

| Segment | Purpose | Source in Vectra Platform | Example |
|---------|---------|---------------------------|---------|
| `ST` | Set Header | Control number generator | `ST*204*0001~` |
| `B2` | Shipping Instructions | `carrier.scac`, `load.props.load_number`, payment terms | `B2**VECT*LD-1049**PP~` |
| `B2A` | Set Purpose | Application operation code | `B2A*00*LT~` |
| `L11` | Reference Numbers | `shipment.props.reference`, PO numbers | `L11*PO-98231*PO~` |
| `G62` | Scheduled Dates | Earliest pickup date and delivery date | `G62*10*20260904*I*0800~` |
| `N1` / `N3` / `N4` | Shipper & Consignee | `client.name`, origin/destination facility addresses | `N1*SH*Acme Logistics~`, `N3*100 Freight Rd~`, `N4*Munich**80331*DEU~` |
| `S5` Loop | Sequenced Stops | `stopsCollection` records ordered by `sequence_index` | `S5*1*LD*24000*K*33*PL~` |
| Inside `S5`: `G62` | Stop ETA | `stop.props.eta` | `G62*10*20260904*U*0900~` |
| Inside `S5`: `N1`/`N3`/`N4` | Stop Facility | `stop.props.location_name`, `stop.props.address` | `N1*SF*Koper Port~` |
| Inside `S5`: `OID` | Order Details | Attached shipments, weight, pallets | `OID*ORD-5501**24000*K*33*PL~` |
| `L3` | Total Weight & Charges | Summed shipment weight, `load.props.agreed_rate` | `L3*24000*G***2850.00~` |
| `SE` | Set Trailer | Total segment count (from ST to SE) | `SE*18*0001~` |

### 3. Inbound EDI 204 Parsing & Record Translation
When an inbound EDI 204 document is received:
1. **Tokenization & Delimiter Detection**: Identifies element separator from `ISA` byte 4 and segment terminator from byte 106. Splits into segments and elements.
2. **Envelope & Segment Validation**:
   - Verifies `ST01 === '204'`.
   - Checks `SE01` equals actual segment count.
   - Checks matching control numbers (`ST02 === SE02`, `GS06 === GE02`, `ISA13 === IEA02`).
   - Ensures mandatory segments exist (`B2`, at least one pickup stop `S5` with `LD`, and at least one delivery stop `S5` with `UL`).
3. **Database Translation**:
   - Queries `data_collections` for tenant's `Loads`, `Stops`, and `Shipments` collections.
   - Creates a new `Loads` record with:
     - `load_number`: B204 (or generated fallback)
     - `status`: `'draft'` (or `'assigned'` if carrier specified)
     - `carrier_scac`: B202
     - `tender_status`: `'tendered'`
     - `tender_direction`: `'inbound'`
   - For each `S5` stop loop:
     - Extracts sequence number (`S501`), reason code (`S502`), weight (`S503`), pallets (`S505`), ETA (`G62`), location name (`N102`), and address (`N301`, `N4`).
     - Inserts record into `Stops` collection with `load: loadId`, `sequence_index`, `stop_type` (`pickup` or `delivery`), and `status: 'pending'`.
   - Inserts record into `Shipments` collection linked to the load with origin and destination extracted from the first pickup and final delivery stop.
   - Stores transaction in `edi_transactions` with status `'processed'` and parsed payload.

### 4. EDI 990 Response Processing & Tender Lifecycle
EDI 990 is the standard carrier response to a load tender:
- **Carrier Accept (`B104 === 'A'`)**:
  - Carrier confirms acceptance of the load and rate.
  - System updates load record props:
    - `tender_status: 'accepted'`
    - `tender_response_at: new Date().toISOString()`
    - `tender_carrier_scac: B101`
  - If load is currently in `draft`, system automatically transitions it to `assigned`.
- **Carrier Decline / Reject (`B104 === 'D'`)**:
  - Carrier declines the load.
  - System updates load record props:
    - `tender_status: 'declined'`
    - `tender_response_at: new Date().toISOString()`
    - `tender_rejection_reason: K101 || 'Carrier declined tender'`
  - Load status remains in `draft` or `unassigned`, allowing dispatchers to re-tender to an alternate carrier.

### 5. Database Migration 063: `edi_transactions`
We will introduce `database/migrations/063_edi_transactions.sql`:
```sql
CREATE TABLE IF NOT EXISTS edi_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('204', '990', '214', '210')),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'generated', 'sent', 'received', 'processed', 'accepted', 'rejected', 'error')),
  control_number TEXT NOT NULL,
  sender_id TEXT,
  receiver_id TEXT,
  carrier_scac TEXT,
  load_id UUID,
  raw_edi TEXT NOT NULL,
  parsed_payload JSONB DEFAULT '{}',
  ack_status TEXT DEFAULT 'none' CHECK (ack_status IN ('none', 'pending', 'accepted', 'rejected')),
  errors JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS edi_transactions_company_idx ON edi_transactions(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS edi_transactions_load_idx ON edi_transactions(company_id, load_id);
CREATE INDEX IF NOT EXISTS edi_transactions_control_idx ON edi_transactions(company_id, control_number);
```
And updates `Loads` schema in `data_collections` to include `tender_status` options: `['none', 'tendered', 'accepted', 'declined', 'cancelled']`.

### 6. Frontend Dispatcher Interface
In `apps/workspaces/src/`:
1. **`EdiTenderModal.tsx`**:
   - Opens from "Tender Load" button in `LoadBuilderDrawer` or Loads table.
   - Shows load summary, carrier selection (with SCAC), payment method.
   - Renders live ANSI X12 syntax preview in a monospaced terminal box with line numbers.
   - Actions: "Copy Raw EDI", "Download .x12", "Transmit Outbound Tender".
2. **`EdiImportModal.tsx`**:
   - Top-level button in `/dispatch` workspace: "Import EDI 204".
   - Drag & drop or paste raw EDI 204 text.
   - Syntax validation preview: checks segment counts, parses stops table (Pickup, Delivery, ETAs), calculates total weight and order references.
   - One-click "Import & Create Load Record" creating load and sequenced stops.
3. **`EdiResponseModal.tsx`**:
   - Allows testing / simulating carrier responses: "Accept Tender" or "Decline Tender" with custom reason, or uploading actual carrier 990 EDI text.
   - Immediately updates load tender badge and table status.
4. **`EdiTransactionsDrawer.tsx`**:
   - Slide-over drawer accessible from the dispatch toolbar showing all past transactions, filtering by type (204/990) and direction (inbound/outbound), with raw view and download.

## Verification & Testing Strategy
- Unit tests for tokenizer, parser, and serializer in `apps/api/src/domains/edi/edi.parser.test.ts`.
- Unit tests for outbound EDI 204 generation and inbound record translation in `apps/api/src/domains/edi/edi204.service.test.ts`.
- Unit tests for inbound 990 processing and state updates in `apps/api/src/domains/edi/edi990.service.test.ts`.
- All tests executable via native Node runner `node --require ts-node/register --test src/domains/edi/**/*.test.ts`.
- TypeScript verification via `npx tsc --noEmit`.
