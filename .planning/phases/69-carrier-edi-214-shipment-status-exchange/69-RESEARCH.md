# Phase 69: Carrier EDI 214 Shipment Status Exchange - Research

## Context and Goal
Phase 69 implements the ANSI ASC X12 EDI 214 Transportation Carrier Shipment Status Message exchange engine, satisfying requirement **EDI-03**:
1. **Outbound EDI 214 Serialization**: System serializes stop arrivals, departures, in-transit checkpoints, delivery confirmations, and exception reports into compliant ANSI ASC X12 EDI 214 messages.
2. **Inbound EDI 214 Ingestion**: External carrier and 3PL status messages are parsed, validated, and translated into load record updates, advancing stop statuses, updating tracking milestones, and raising exception flags (traffic, weather, mechanical breakdown).
3. **Dispatcher Visibility**: Dispatchers can transmit status updates to shippers, simulate/import carrier status pings, and view a visual chronological milestone timeline directly inside the Vectra Workspaces dispatch module.

## Technical Architecture & ANSI ASC X12 Standards

### 1. ANSI ASC X12 Enveloping & Delimiters
EDI 214 documents follow the ANSI ASC X12 Release 004010 standard:
- **Element Delimiter**: `*` (asterisk)
- **Segment Terminator**: `~` (tilde)
- **Component Delimiter**: `:` (colon)
- **ISA Interchange Control Header**: Strict 106-character fixed-width segment:
  - Sender/Receiver qualifiers (`ZZ`) and 15-char space-padded IDs.
  - Date (`YYMMDD`) & Time (`HHMM`).
  - Control version (`00401`) & 9-digit Interchange Control Number.
- **GS Functional Group Header**:
  - Functional Identifier Code: **`QM`** (Transportation Carrier Shipment Status Message).
  - Sender/Receiver IDs, Date (`CCYYMMDD`), Time (`HHMM`), Group Control Number, Standard `004010`.
- **Trailers**:
  - `SE`: Transaction segment count (including ST and SE) and matching ST control number.
  - `GE`: Included sets count (`1`) and matching GS group control number.
  - `IEA`: Included groups count (`1`) and matching ISA control number.

### 2. Segment Mapping: Load Specification & Tracking to EDI 214
The outbound EDI 214 serializes Vectra collection records into X12 segments:

| Segment | Purpose | Source in Vectra Platform | Example |
|---------|---------|---------------------------|---------|
| `ST` | Transaction Set Header | Control number generator | `ST*214*0001~` |
| `B10` | Beginning Segment | `load.props.load_number`, shipment ID, carrier SCAC | `B10*LD-1049*SH-901*VECT~` |
| `L11` | Reference Numbers | PO, Bill of Lading, Shipper Reference | `L11*PO-98231*PO~`, `L11*BOL-4412*BM~` |
| `N1` / `N3` / `N4` | Entity Loop | Shipper (`SH`), Consignee (`CN`), Carrier (`CA`) | `N1*SH*Acme Logistics~`, `N4*Munich**80331*DEU~` |
| `LX` Loop | Assigned Sequence | Milestone sequence index (1, 2, ...) | `LX*1~` |
| `AT7` | Shipment Status Details | Status code, reason code, date, time, time code | `AT7*AF*NS***20260904*1030*LT~` |
| `MS1` | Location Details | City, State, Country code | `MS1*Koper**SVN~` |
| `MS2` | Equipment Details | SCAC, Equipment / Plate number | `MS2*VECT*KP-TR-882~` |
| `K1` / `CD` | Remarks / Exception Details | Exception notes or delay reason | `K1*Traffic congestion on A1 highway~` |
| `SE` | Set Trailer | Total segment count (ST through SE) | `SE*12*0001~` |

### 3. EDI 214 Status Codes & Reason Codes

#### Primary Status Codes (`AT701`):
- `AF`: Departed Terminal on Origin Run (Stop pickup departed)
- `X3`: Arrived at Terminal on Origin Run (Stop pickup arrived)
- `X1`: Arrived at Delivery Location (Stop delivery arrived)
- `D1`: Completed Unloading at Delivery Location (Stop delivery completed / Delivered)
- `X6`: En Route to Delivery Location (In-transit checkpoint)
- `AG`: Estimated Time of Arrival (ETA update)
- `A9`: Driver Check-in
- `SD`: Shipment Delayed / Exception
- `CD`: Carrier Dispatched

#### Status Reason / Delay Codes (`AT702`):
- `NS`: Normal Status
- `NA`: Normal Appointment
- `TC`: Traffic Congestion / Road Work
- `MD`: Mechanical Delay / Breakdown
- `WO`: Weather Override / Severe Weather
- `HB`: Held at Border / Customs Inspection
- `LD`: Loading Delay at Shipper Facility
- `UD`: Unloading Delay at Receiver Facility
- `A1`: Missed Delivery Appointment
- `A2`: Incorrect Address

### 4. Inbound EDI 214 Parsing & Record Translation
When an inbound EDI 214 document is received from a carrier:
1. **Tokenization & Delimiter Detection**: Identifies element separator (`*`), component (`:`), and segment terminator (`~`). Splits into segments and elements.
2. **Envelope & Segment Validation**:
   - Checks `ST01 === '214'`.
   - Checks `SE01` equals exact segment count.
   - Checks matching control numbers (`ST02 === SE02`, `GS06 === GE02`, `ISA13 === IEA02`).
   - Validates presence of mandatory segments (`B10`, at least one `LX`/`AT7` loop).
3. **Database Translation & State Synchronization**:
   - Queries `Loads` collection to match the target load by `B1001` (Load Number), `B1002` (Shipment Reference), or `L11` reference.
   - Parses each `LX` / `AT7` loop:
     - If `AT701 === 'X3'` (Pickup Arrival): Locate matched pending pickup stop, set stop `status: 'arrived'`, `arrived_at: timestamp`.
     - If `AT701 === 'AF'` (Pickup Departure): Set stop `status: 'departed'`, `departed_at: timestamp`. If load is `assigned` or `dispatched`, transition load `status: 'in_transit'`.
     - If `AT701 === 'X1'` (Delivery Arrival): Locate matched delivery stop, set stop `status: 'arrived'`, `arrived_at: timestamp`.
     - If `AT701 === 'D1'` (Delivered): Set delivery stop `status: 'completed'`, `completed_at: timestamp`. If all stops for this load are completed, advance load `status: 'delivered'`.
     - If `AT701 === 'X6'` (En Route): Record location from `MS1`, update load `last_location` and `last_status_at`.
     - If `AT701 === 'SD'` or reason indicates delay: Flag load `exception_flag: true`, record `exception_reason` from reason code or `K1` remarks.
     - Append entry to load `tracking_milestones`:
       ```json
       {
         "code": "AF",
         "description": "Departed pickup location",
         "timestamp": "2026-09-04T10:30:00Z",
         "location": "Koper, SVN",
         "exception": false,
         "source": "EDI 214 (CARRIER)"
       }
       ```
   - Persists transaction record in `edi_transactions` with `transaction_type: '214'`, `direction: 'inbound'`, `status: 'processed'`.

### 5. Outbound EDI 214 Generation
Vectra can generate outbound EDI 214 status messages to update external shippers or TMS platforms:
1. Supports manual generation from `/dispatch` via `Edi214StatusModal`.
2. Supports programmatic milestone event generation (e.g., when a stop status changes or telematics geofence departure occurs).
3. Serializes load header, references, carrier SCAC, party entities, and one or more milestone status loops (`LX`/`AT7`/`MS1`/`MS2`/`K1`).
4. Wraps in standard `ISA`/`GS*QM` and `GE`/`IEA` envelopes.
5. Persists outbound transaction in `edi_transactions` with `status: 'generated'`.

### 6. Database Migration 064: `064_edi_214_milestones.sql`
Creates schema enhancements for `Loads` and `Stops` in `data_collections`:
- **`Loads`**:
  - `tracking_milestones` (json): Array of historical milestone events
  - `last_status_code` (text): Current tracking code (`AF`, `X3`, `X6`, `D1`, `SD`)
  - `last_status_at` (text): Timestamp of latest tracking milestone
  - `last_location` (text): Latest reported geographic location
  - `exception_flag` (checkbox): Active delay or transit exception
  - `exception_reason` (text): Detailed explanation of exception
- **`Stops`**:
  - `arrived_at` (text): Timestamp of arrival
  - `departed_at` (text): Timestamp of departure
  - `completed_at` (text): Timestamp of completion

## Validation Architecture
- **Unit Tests**:
  - `apps/api/src/domains/edi/edi214.parser.test.ts`: Delimiter detection, segment validation, B10, AT7, MS1, MS2, K1 parsing, error handling on malformed 214.
  - `apps/api/src/domains/edi/edi214.service.test.ts`: Outbound 214 generation from load, inbound 214 ingestion with stop advancement, lifecycle transitions (`in_transit`, `delivered`), exception flagging, and `edi_transactions` audit logging.
- **Frontend Verification**:
  - TypeScript strict compilation (`npm run build` or `npx tsc --noEmit`).
  - UAT test walkthrough for outbound status dispatch, inbound status import, and visual milestone feed inspection.
