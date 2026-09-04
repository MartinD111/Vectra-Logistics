# Phase 70: Carrier EDI 210 Freight Invoicing - Validation

## Requirements Covered
- **EDI-04**: System generates EDI 210 (Motor Carrier Freight Details and Invoice) from delivered loads with line items, accessorial charges, and fuel surcharges.

## Automated Test Suites

### 1. EDI 210 Parser & Serializer Unit Tests
File: `apps/api/src/domains/edi/edi210.parser.test.ts`
- Verifies ANSI X12 tokenization and detection of delimiters for 210 document sets.
- Verifies parsing of B3 segment: invoice number, shipment/load reference, payment method (`PP`, `CC`), invoice date, net amount due, delivery date, carrier SCAC.
- Verifies parsing of C3 currency segment (`EUR`, `USD`).
- Verifies parsing of L11 reference segments (PO, Bill of Lading, Shipper ID, Carrier Pro).
- Verifies parsing of G62 date segments (Shipped Date, Delivered Date, Invoice Date).
- Verifies parsing of N1 party loops: Shipper (`SH`), Consignee (`CN`), Bill-To (`BT`), Carrier (`CA`), with address details (`N3`, `N4`).
- Verifies parsing of N7 equipment details (trailer prefix and number).
- Verifies parsing of line item loops: `LX` sequence index, `L5` commodity description, `L0` billed weight and packaging, `L1` rate and charge amounts.
- Verifies parsing of accessorial charge codes in `L108` (`FSC` for Fuel Surcharge, `DET` for Detention, `TOL` for Tolls, `LGO` for Liftgate).
- Verifies parsing of L3 total weight and charges summary segment.
- Verifies arithmetic validation: sum of individual `L1` charges equals `L305` total charges and matches `B307` net due.
- Verifies calculation and validation of segment count in `SE01` and matching control numbers.
- Verifies rejection and structured error reporting for malformed 210 envelopes.

### 2. EDI 210 Service Unit Tests
File: `apps/api/src/domains/edi/edi210.service.test.ts`
- **Outbound 210 Generation from Delivered Load**:
  - Generates outbound 210 for a delivered load (`status: 'delivered'`).
  - Verifies presence of segments: `ISA`, `GS*IM`, `ST*210`, `B3`, `C3`, `L11`, `G62`, `N1*SH`, `N1*CN`, `N1*BT`, `LX`, `L5`, `L0`, `L1`, `L3`, `SE`, `GE`, `IEA`.
  - Verifies inclusion of fuel surcharge (`FSC`) line item and custom accessorial fees (detention, tolls).
  - Verifies bill-to party resolved from customer CRM record (`clients` table).
  - Verifies invoice record created in `invoices` table with linked `load_id` and sequential invoice number (`INV-2026-XXXX`).
  - Verifies transaction saved to `edi_transactions` with status `'generated'` and `transaction_type: '210'`.
  - Verifies load updated with `invoice_number`, `invoice_id`, and `invoice_status: 'invoiced'`.
  - Rejects invoice generation for undelivered loads (e.g. `draft` or `assigned`) with appropriate error.
- **Inbound 210 Ingestion & Verification**:
  - Ingests valid inbound EDI 210 carrier invoice.
  - Matches target load by load number or shipment reference.
  - Verifies carrier charges, line items, and accessorials parsed and stored in database.
  - Verifies inbound transaction recorded in `edi_transactions` with status `'processed'`.
  - Detects and flags arithmetic discrepancies when line items do not sum to total charges.

## Manual & Dispatcher UAT Verification Flow
1. **Delivered Load Freight Invoice Generation**:
   - Navigate to `/dispatch` workspace.
   - Filter loads by `Delivered`.
   - On a delivered load, click "Generate Invoice (EDI 210)".
   - The `Edi210InvoiceModal` opens pre-populated with:
     - Bill-To Customer details from the linked shipment client.
     - Base freight charge from load/rate configuration.
     - Calculated fuel surcharge (FSC).
     - Any logged detention or accessorial fees.
     - Smart-VAT calculation (standard VAT or reverse charge).
   - Review the live ANSI ASC X12 EDI 210 document preview.
   - Click "Generate & Send Invoice" -> Invoice is persisted, EDI transaction is logged, and load displays an `Invoiced` status badge.
2. **Inbound Carrier EDI 210 Bill Ingestion**:
   - On `/dispatch` top action bar, click "Import EDI 210".
   - Paste a carrier freight invoice ANSI X12 210 message.
   - Review parsed preview showing invoice number, carrier SCAC, matched load, line items, and total billed amount.
   - Click "Process Invoice" -> Invoice record recorded and audited in the system.
3. **EDI Transactions Audit**:
   - Open "EDI History" drawer from the toolbar.
   - Verify all 210 messages are recorded with direction (`outbound`/`inbound`), status, control number, and raw viewer.

## Pass Criteria
- All automated unit tests in `apps/api/src/domains/edi/edi210*.test.ts` pass (`npm test`).
- TypeScript compiles cleanly across both apps (`npx tsc --noEmit`).
- Existing tests for EDI 204/990/214 and dispatch lifecycle pass without regressions.
