# Phase 68: Carrier EDI 204 & 990 Engine - Validation

## Requirements Covered
- **EDI-01**: System provides an ANSI ASC X12 EDI 204 (Motor Carrier Load Tender) engine supporting generation of outbound tenders and parsing/validation of inbound tenders.
- **EDI-02**: System supports EDI 990 (Response to a Load Tender) to process tender acceptances and rejections, updating load status accordingly.

## Automated Test Suites

### 1. EDI Parser & Serializer Unit Tests
File: `apps/api/src/domains/edi/edi.parser.test.ts`
- Verifies ANSI X12 tokenization with custom delimiters (`*`, `~`, `:`).
- Verifies ISA header generation is fixed 106 characters.
- Verifies ST/SE, GS/GE, and ISA/IEA control number validation and matching.
- Verifies segment count calculation in SE01.
- Verifies error reporting for malformed envelopes or missing mandatory segments.

### 2. EDI 204 Engine Unit Tests
File: `apps/api/src/domains/edi/edi204.service.test.ts`
- **Outbound Generation**:
  - Fetches load with sequenced stops (pickup in Koper, delivery in Munich) and shipments.
  - Generates full ANSI X12 EDI 204 string.
  - Verifies presence of segments: `ISA`, `GS`, `ST*204`, `B2`, `B2A`, `L11`, `G62`, `N1`, `N3`, `N4`, `S5`, `OID`, `L3`, `SE`, `GE`, `IEA`.
  - Verifies stop sequence ordering matches stop sequence indices.
  - Verifies weights and payment terms.
  - Verifies transaction log creation in `edi_transactions`.
- **Inbound Ingestion & Translation**:
  - Ingests valid sample EDI 204 text.
  - Verifies extraction of load number, carrier SCAC, pickup and delivery facilities.
  - Verifies creation of `Loads` record in `collection_records` with status `'draft'` and `tender_status: 'tendered'`.
  - Verifies creation of sequenced `Stops` records linked to the load.
  - Verifies creation of `Shipments` record linked to the load.
  - Verifies transaction record marked as `'processed'`.
  - Ingests malformed EDI 204 and verifies appropriate 400 error and error logging.

### 3. EDI 990 Response Engine Unit Tests
File: `apps/api/src/domains/edi/edi990.service.test.ts`
- **Inbound Acceptance**:
  - Ingests sample EDI 990 with `B104 = 'A'` (Acceptance).
  - Verifies load record is found and updated: `tender_status = 'accepted'`, `tender_response_at` populated.
  - Verifies draft load automatically advances to `assigned`.
- **Inbound Decline / Rejection**:
  - Ingests sample EDI 990 with `B104 = 'D'` (Decline) and `K1` rejection notes.
  - Verifies load record is updated: `tender_status = 'declined'`, `tender_rejection_reason` saved.
  - Verifies load remains available for re-tendering.
- **Outbound 990 Generation**:
  - Generates outbound 990 response document for acceptance or decline.
  - Verifies `B1` segment and trailers.

## Manual & Dispatcher UAT Verification Flow
1. **Outbound Tender Generation**:
   - Open `/dispatch` workspace.
   - Open `LoadBuilderDrawer` for a draft load.
   - Click "Tender Load (EDI 204)".
   - Select carrier with SCAC (e.g. `VECT`), click "Generate & Preview".
   - Confirm ANSI X12 preview displays formatted segments (`ST*204`, `B2`, `S5`, etc.).
   - Click "Transmit Tender" → Load updates to `tender_status = 'tendered'` with blue badge.
2. **Carrier Response (EDI 990)**:
   - Click "Carrier Response (990)" on the tendered load.
   - Click "Simulate Accept" → Tender status updates to `tender_status = 'accepted'` (green badge) and load moves to `assigned`.
   - On a second load, click "Simulate Decline" with reason "No capacity" → Tender status updates to `declined` (rose badge) with reason displayed.
3. **Inbound EDI 204 Import**:
   - On `/dispatch` top action bar, click "Import EDI 204".
   - Paste a sample ANSI X12 204 load tender.
   - Live syntax preview shows parsed origin, destination, weight, stops count.
   - Click "Import & Create Load" → New load immediately appears in the Loads table with all sequenced stops created.
4. **EDI Transactions Audit**:
   - Open "EDI History" from toolbar.
   - Confirm all generated and received 204 and 990 messages are listed with timestamps, direction, control numbers, and raw X12 viewers.

## Pass Criteria
- All automated unit tests in `apps/api/src/domains/edi/**/*.test.ts` pass (`npm test`).
- TypeScript compiles cleanly across both apps (`npx tsc --noEmit`).
- No regressions on existing dispatch or telematics tests.
