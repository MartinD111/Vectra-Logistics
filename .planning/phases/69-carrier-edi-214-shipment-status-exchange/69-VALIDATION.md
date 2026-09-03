# Phase 69: Carrier EDI 214 Shipment Status Exchange - Validation

## Requirements Covered
- **EDI-03**: System generates and ingests EDI 214 (Transportation Carrier Shipment Status Message) for automated milestone check-ins, location timestamps, and exception reporting.

## Automated Test Suites

### 1. EDI 214 Parser & Serializer Unit Tests
File: `apps/api/src/domains/edi/edi214.parser.test.ts`
- Verifies ANSI X12 tokenization and detection of delimiters for 214 document sets.
- Verifies parsing of B10 segment: load number, shipment reference, SCAC.
- Verifies parsing of L11 reference segments (PO, Bill of Lading, Shipper ID).
- Verifies parsing of LX sequence loops and AT7 status segments.
- Verifies parsing of status codes: `AF` (departure), `X3` (arrival), `X1` (delivery arrival), `D1` (delivered), `X6` (en route), `SD` (delay/exception).
- Verifies parsing of reason codes: `TC` (traffic), `MD` (breakdown), `WO` (weather), `NS` (normal).
- Verifies parsing of MS1 location (city, state, country) and MS2 equipment (SCAC, plate).
- Verifies parsing of K1 remarks and exception notes.
- Verifies calculation and validation of segment count in SE01.
- Verifies rejection and structured error reporting for malformed 214 envelopes.

### 2. EDI 214 Service Unit Tests
File: `apps/api/src/domains/edi/edi214.service.test.ts`
- **Outbound Generation**:
  - Generates outbound 214 for a load with a stop departure event (`AF`).
  - Verifies presence of segments: `ISA`, `GS*QM`, `ST*214`, `B10`, `L11`, `N1`, `LX`, `AT7`, `MS1`, `MS2`, `SE`, `GE`, `IEA`.
  - Verifies control numbers and segment count match.
  - Verifies transaction saved to `edi_transactions` with status `'generated'`.
  - Generates exception report 214 with status code `SD` and reason `TC` (traffic delay).
- **Inbound Ingestion & Stop/Load Advancement**:
  - Ingests valid inbound EDI 214 arrival message (`X3`) for a pending pickup stop.
  - Verifies target load located and matching stop updated to `status: 'arrived'` with `arrived_at` set.
  - Ingests inbound EDI 214 departure message (`AF`) for the pickup stop.
  - Verifies stop updated to `status: 'departed'` with `departed_at` set and load transitioned to `in_transit`.
  - Ingests inbound EDI 214 delivery completion message (`D1`).
  - Verifies delivery stop marked `completed` and load status transitioned to `delivered`.
  - Ingests inbound EDI 214 exception delay message (`SD`, reason `MD`).
  - Verifies load updated with `exception_flag: true` and `exception_reason` recorded.
  - Verifies `tracking_milestones` history on load contains all parsed events in chronological order.
  - Verifies inbound transaction recorded in `edi_transactions` with status `'processed'`.

## Manual & Dispatcher UAT Verification Flow
1. **Outbound EDI 214 Status Dispatch**:
   - Navigate to `/dispatch` workspace.
   - On an active load, click "Send Status (EDI 214)".
   - Select status type: Departure (`AF`), Arrival (`X3`), En Route (`X6`), Delivered (`D1`), or Exception (`SD`).
   - Enter location details (City, Country) and optional delay reason note.
   - Confirm ANSI X12 preview displays formatted segments (`ST*214`, `B10`, `LX`, `AT7`, `MS1`).
   - Click "Transmit Status" -> Outbound transaction recorded in EDI history.
2. **Inbound EDI 214 Status Import**:
   - On `/dispatch` top action bar, click "Import EDI 214".
   - Paste a sample ANSI X12 214 carrier status message.
   - Review parsed preview showing load number, status code, date/time, and exception reason.
   - Click "Apply Status Update" -> Target load and stops immediately reflect new status and timestamps in the workspace UI.
3. **Visual Milestones Timeline**:
   - Open `LoadBuilderDrawer` for the load.
   - View "Tracking Milestones" timeline card.
   - Confirm all milestone events (arrivals, departures, exceptions) are displayed chronologically with status badges, timestamps, and location details.
4. **EDI Transactions Audit**:
   - Open "EDI History" from the toolbar.
   - Verify all 214 messages are recorded with direction, status, control number, and raw viewer.

## Pass Criteria
- All automated unit tests in `apps/api/src/domains/edi/edi214*.test.ts` pass (`npm test`).
- TypeScript compiles cleanly across both apps (`npx tsc --noEmit`).
- Existing tests for EDI 204/990 and dispatch lifecycle pass without regressions.
