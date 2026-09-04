# Phase 70: Carrier EDI 210 Freight Invoicing - Research

## Context and Goal
Phase 70 implements the ANSI ASC X12 EDI 210 Motor Carrier Freight Details and Invoice engine, satisfying requirement **EDI-04**:
1. **Delivered Load Mapping**: Delivered loads (`status === 'delivered'` or `'completed'`) map directly to structured invoice records, capturing base freight charges, fuel surcharges (FSC), accessorial fees (detention, layover, tolls, liftgate), client billing parties, and Smart-VAT tax treatment.
2. **Outbound EDI 210 Serialization**: Generates fully compliant ANSI ASC X12 EDI 210 documents with strict envelope formatting (`ISA`, `GS*IM`, `ST*210`, `B3`, `C3`, `L11`, `G62`, `N1` loop, `LX` line item loops, `L5`, `L0`, `L1`, `L3`, `SE`, `GE`, `IEA`).
3. **Inbound EDI 210 Ingestion & Validation**: Parses, validates, and records incoming carrier freight bills, performing arithmetic verification of line items, control number verification, and associating invoices with matching loads.
4. **Dispatcher Visibility**: Dispatchers can generate freight invoices directly from delivered loads on `/dispatch`, review/customize charges in an `Edi210InvoiceModal`, import carrier bills via `Edi210ImportModal`, and view invoice status badges across load tables and drawers.

---

## Technical Architecture & ANSI ASC X12 Standards

### 1. ANSI ASC X12 Enveloping & Delimiters
EDI 210 documents conform to the ANSI ASC X12 Release 004010 standard:
- **Element Delimiter**: `*` (asterisk)
- **Segment Terminator**: `~` (tilde)
- **Component Delimiter**: `:` (colon)
- **ISA Interchange Control Header**: Strict 106-character fixed-width segment with qualifiers (`ZZ`), space-padded 15-char sender/receiver IDs, date (`YYMMDD`), time (`HHMM`), and 9-digit Interchange Control Number.
- **GS Functional Group Header**:
  - Functional Identifier Code: **`IM`** (Motor Carrier Freight Details and Invoice).
  - Sender/Receiver IDs, Date (`CCYYMMDD`), Time (`HHMM`), Group Control Number, Standard `004010`.
- **Trailers**:
  - `SE`: Transaction segment count (including ST and SE) and matching ST control number.
  - `GE`: Included sets count (`1`) and matching GS group control number.
  - `IEA`: Included groups count (`1`) and matching ISA control number.

---

### 2. Segment Mapping: Load & Invoice to EDI 210

| Segment | Purpose | Source in Vectra Platform | Example |
|---------|---------|---------------------------|---------|
| `ST` | Transaction Set Header | Control number generator | `ST*210*0001~` |
| `B3` | Beginning Segment for Carrier's Invoice | Invoice #, Load #, Payment Method, Date, Net Due, Delivery Date, SCAC | `B3*B*INV-2026-0001*LD-1049*PP*K*20260905*154400**20260905**VECT~` |
| `C3` | Currency | Invoice currency (default `EUR` or `USD`) | `C3*EUR~` |
| `L11` | Reference Numbers | PO number, Bill of Lading, Shipper Reference, Carrier Pro | `L11*PO-98231*PO~`, `L11*BOL-4412*BM~`, `L11*LD-1049*CN~` |
| `G62` | Date/Time Details | Shipped Date (`11`), Delivered Date (`35`), Invoice Date (`03`) | `G62*11*20260904~`, `G62*35*20260905~` |
| `N1` Loop | Party Identification | Shipper (`SH`), Consignee (`CN`), Bill-To (`BT`), Carrier (`CA`) | `N1*BT*Acme Corporation*91*DE811907980~` |
| `N3` / `N4` | Party Address | Street address, City, State/Province, Postal Code, Country | `N3*Industriestrasse 12~`, `N4*Munich**80331*DEU~` |
| `N7` | Equipment Details | Trailer / Plate number | `N7*TR*KP-TR-882~` |
| `LX` Loop | Assigned Line Item Sequence | Line item index (`1`, `2`, ...) | `LX*1~` |
| `L5` | Line Item Description | Commodity or charge description | `L5*1*General Freight*T~` |
| `L0` | Quantity and Weight | Billed weight, weight unit, packaging type | `L0*1*1200*K*1200*G***5*PL~` |
| `L1` | Rates and Charges | Freight rate, rate qualifier (`FR`), charge amount, charge code | `L1*1*1200*FR*1200.00****400*Freight Rate~` |
| `L1` (Accessorial) | Surcharges / Fees | Special charge code (`FSC`, `DET`, `TOL`, `LGO`) | `L1*2*144*FR*144.00****FSC*Fuel Surcharge 12%~` |
| `L3` | Total Weight and Charges | Total gross weight, total charges amount, net amount due | `L3*1200*G***1544.00**1544.00~` |
| `SE` | Transaction Set Trailer | Total segment count (ST through SE) and control number | `SE*18*0001~` |

---

### 3. Special Charge Codes (`L108`) for Accessorials & Surcharges
In ANSI ASC X12 EDI 210, accessorial charges are identified by standardized special charge codes:
- **`FSC`** / **`405`**: Fuel Surcharge
- **`DET`** / **`550`**: Detention / Delay at loading or unloading facility
- **`LAY`** / **`STR`**: Layover / Storage
- **`TOL`** / **`740`**: Toll Road / Bridge Surcharge
- **`LGO`** / **`260`**: Liftgate Service
- **`HAZ`** / **`410`**: Hazardous Materials Handling
- **`RES`** / **`675`**: Residential Delivery Surcharge
- **`MSC`** / **`999`**: Miscellaneous Surcharge

---

### 4. Delivered Load Mapping Logic
When generating an invoice from a delivered load:
1. **Load Eligibility**:
   - Status must be `delivered` or `completed`.
   - Cannot already have a finalized/paid invoice unless regenerated.
2. **Customer / Bill-To Party Identification**:
   - Extracted from primary linked `Shipment`'s `client` relation.
   - Looked up in `clients` table to retrieve legal company name, VAT ID, billing address, country, email, and agreed default rate.
3. **Charge Computation**:
   - **Base Freight Charge**: Evaluated from load `freight_rate`, shipment agreed rate, or client `default_rate_eur`.
   - **Fuel Surcharge (FSC)**: Evaluated from load `fuel_surcharge_rate` (percentage of base freight, e.g. 10%–15%, or fixed amount).
   - **Accessorial Charges**: Dynamically populated or manually entered (detention hours calculated from stop `arrived_at` vs `departed_at` exceeding free 2 hours, tolls, etc.).
   - **Smart-VAT Calculation**:
     - Domestic (e.g. Slovenia to Slovenia): Standard VAT (22%).
     - EU Cross-Border B2B (with valid VAT ID): Reverse charge (0% VAT, `reverse_charge` note).
     - Export / Non-EU: Export zero rated (0% VAT).
   - **Total Net Amount**: Base freight + FSC + accessorials.
   - **Total Gross Amount**: Total net + VAT amount.
4. **Database Record Persistence**:
   - Created in `invoices` table with sequential number (`INV-2026-XXXX`), linked `load_id`, `client_id`, line items JSON, and accessorials JSON.
   - Saved in `edi_transactions` with `transaction_type: '210'`, `direction: 'outbound'`, `status: 'generated'`, and `load_id`.
   - Load record updated in `data_collections` (`Loads`) with `invoice_number`, `invoice_id`, and `invoice_status: 'invoiced'`.

---

### 5. Inbound EDI 210 Ingestion & Verification
1. **Delimiters & Envelope Validation**:
   - Verifies `ST01 === '210'`.
   - Verifies segment count in `SE01` matches actual segment count.
   - Checks matching control numbers (`ST02 === SE02`, `GS06 === GE02`, `ISA13 === IEA02`).
2. **Segment Validation**:
   - Mandatory segments present: `B3`, `N1*SH`, `N1*CN`, at least one `LX`/`L1` line item, and `L3`.
   - `B3` contains valid invoice number, invoice date, and net amount due.
3. **Arithmetic Integrity Check**:
   - Sum of individual `L1` charge amounts must equal `L305` (Total Charges) and match `B307` (Net Due).
   - If mismatch exceeds tolerance (0.01), reports validation error or warning.
4. **Load Matching & Ingestion**:
   - Matches existing load by `B303` (Shipment/Load ID) or `L11` references.
   - Persists record in `invoices` table and audits raw payload in `edi_transactions`.

---

### 6. Database Migration 065: `065_edi_210_freight_invoicing.sql`
1. **Extend `invoices` Table**:
   - `load_id`: UUID (references Load record)
   - `edi_transaction_id`: UUID REFERENCES edi_transactions(id) ON DELETE SET NULL
   - `freight_charge`: NUMERIC(12, 2) DEFAULT 0
   - `fuel_surcharge`: NUMERIC(12, 2) DEFAULT 0
   - `accessorial_charges`: JSONB DEFAULT '[]'
   - `line_items`: JSONB DEFAULT '[]'
   - `carrier_scac`: TEXT
   - `bill_to_name`: TEXT
   - `bill_to_address`: TEXT
   - `payment_terms`: TEXT DEFAULT 'PP'
   - Index `invoices_load_idx` on `(company_id, load_id)`
2. **Extend `Loads` Collection Schema in `data_collections`**:
   - `invoice_id` (text)
   - `invoice_number` (text)
   - `freight_rate` (number)
   - `fuel_surcharge_rate` (number)
   - `accessorial_total` (number)
   - `invoice_status` (select: `pending`, `invoiced`, `paid`)
3. **Update `seed_logistics_collections()` Trigger**: Ensures newly provisioned companies receive updated schemas.

---

## Validation Architecture

### Unit Tests:
- `apps/api/src/domains/edi/edi210.parser.test.ts`:
  - Delimiter detection for 210 documents.
  - Parsing `B3`, `C3`, `L11`, `G62`, `N1` (SH, CN, BT, CA), `N7`, `LX`, `L5`, `L0`, `L1`, `L3`.
  - Arithmetic validation: sum of line items matching L3 and B3.
  - Malformed document error handling.
- `apps/api/src/domains/edi/edi210.service.test.ts`:
  - Outbound EDI 210 generation from delivered load with line items and FSC.
  - Verification of all X12 segments (`B3`, `C3`, `N1*BT`, `LX`, `L1*...*FSC`, `L3`).
  - Invoice creation in `invoices` table and `edi_transactions` audit record.
  - Inbound EDI 210 ingestion with load matching and line item storage.
  - Idempotency and status checks (reject non-delivered loads or duplicate invoicing).

### Frontend Verification:
- TypeScript strict mode (`npx tsc --noEmit`).
- Dispatch UI integration testing on `/dispatch`:
  - Filter by delivered loads.
  - Trigger `Edi210InvoiceModal` on delivered load.
  - Customize freight charges, fuel surcharge %, and accessorial fees.
  - Inspect live ANSI ASC X12 EDI 210 preview.
  - Generate and save invoice.
  - Verify load reflects Invoiced status badge.
  - Test `Edi210ImportModal` with sample EDI 210 payload.
