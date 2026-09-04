# Phase 70: Carrier EDI 210 Freight Invoicing - Research

## Context and Goal
Phase 70 implements the ANSI ASC X12 Release 004010 EDI 210 Motor Carrier Freight Details and Invoice exchange engine, satisfying requirement **EDI-04**:
1. **Delivered Load Mapping**: Delivered loads (`status === 'delivered'` or `'completed'`) map directly to structured invoice records in PostgreSQL (`invoices` table) and collection records (`Loads`), capturing base freight charges, fuel surcharges (FSC), accessorial fees (detention, layover, tolls, liftgate), client billing parties, and European Smart-VAT place-of-supply tax treatment.
2. **Outbound EDI 210 Serialization**: Generates fully compliant ANSI ASC X12 EDI 210 documents with strict envelope formatting (`ISA`, `GS*IM`, `ST*210`, `B3`, `C3`, `L11`, `G62`, `N1` loop, `N7`, `LX` line item loops, `L5`, `L0`, `L1`, `L3`, `SE`, `GE`, `IEA`).
3. **Inbound EDI 210 Ingestion & Validation**: Parses, validates, and records incoming carrier freight bills, performing arithmetic verification of line items, control number verification, and associating invoices with matching loads.
4. **Dispatcher Visibility**: Dispatchers can generate freight invoices directly from delivered loads on `/dispatch`, review/customize charges in an `Edi210InvoiceModal`, import carrier bills via `Edi210ImportModal`, and view invoice status badges across load tables and drawers.

---

## Technical Architecture & ANSI ASC X12 Standards

### 1. ANSI ASC X12 Enveloping & Delimiters
EDI 210 documents conform to the ANSI ASC X12 Release 004010 standard:
- **Element Delimiter**: `*` (asterisk)
- **Segment Terminator**: `~` (tilde)
- **Component Delimiter**: `:` (colon)
- **ISA Interchange Control Header**: Strict 106-character fixed-width segment with qualifiers (`ZZ`), space-padded 15-char sender/receiver IDs, date (`YYMMDD`), time (`HHMM`), and 9-digit Interchange Control Number (`ISA13`).
- **GS Functional Group Header**:
  - Functional Identifier Code: **`IM`** (*Motor Carrier Freight Details and Invoice*).
  - Sender/Receiver IDs, Date (`CCYYMMDD`), Time (`HHMM`), Group Control Number, Standard `004010`.
  - *(Note: EDI 204 uses `SM`, EDI 990 uses `GF`, EDI 214 uses `QM`, EDI 210 strictly uses `IM`).*
- **Trailers**:
  - `SE`: Transaction segment count (including ST and SE) and matching ST control number.
  - `GE`: Included sets count (`1`) and matching GS group control number.
  - `IEA`: Included groups count (`1`) and matching ISA control number.

---

### 2. Segment Hierarchy & Element Index Specifications

```
ISA  Interchange Control Header (Pos. Header, Mandatory, 106 chars)
  GS   Functional Group Header ('IM', Mandatory)
    ST   Transaction Set Header ('210', Mandatory)
    B3   Beginning Segment for Carrier's Invoice (Mandatory)
    C3   Currency (Optional)
    L11  Reference Identification (Optional/Repeatable)
    G62  Date/Time (Optional/Repeatable)
    --- Loop 0100 (Party Entity Identification) ---
      N1   Name (SH=Shipper, CN=Consignee, BT=Bill-To Party, CA=Carrier)
      N3   Address Information
      N4   Geographic Location
    --- Loop 0200 (Equipment Details) ---
      N7   Equipment Details (Vehicle Plate / Trailer)
    --- Loop 0400 (Line Item Detail Loop - LX Loop) ---
      LX   Assigned Number (Mandatory in loop)
      L5   Description, Marks and Numbers
      L0   Line Item - Quantity and Weight
      L1   Rate and Charges (Charge amount & Special Charge Code)
    --------------------------------------------------
    L3   Total Weight and Charges Summary (Mandatory)
    SE   Transaction Set Trailer (Mandatory)
  GE   Functional Group Trailer (Mandatory)
IEA  Interchange Control Trailer (Mandatory)
```

#### Detailed Segment Mapping

| Segment | Purpose | Source in Vectra Platform | Example |
|---------|---------|---------------------------|---------|
| `ST` | Transaction Set Header | Control number generator | `ST*210*0001~` |
| `B3` | Beginning Segment for Carrier's Invoice | Invoice #, Load #, Payment Method, Date, Net Due, Delivery Date, SCAC | `B3*B*INV-2026-0001*LD-1049*PP*K*20260904*191500**20260905*035*VECT~` |
| `C3` | Currency | Invoice currency (default `EUR` or `USD`) | `C3*EUR~` |
| `L11` | Reference Numbers | PO number, Bill of Lading, Shipper Reference, Carrier Pro | `L11*PO-98231*PO~`, `L11*BOL-4412*BM~`, `L11*LD-1049*SI~` |
| `G62` | Date/Time Details | Shipped Date (`11`), Delivered Date (`35`), Invoice Date (`03`) | `G62*11*20260904~`, `G62*35*20260905~` |
| `N1` Loop | Party Identification | Shipper (`SH`), Consignee (`CN`), Bill-To (`BT`), Carrier (`CA`) | `N1*BT*Acme Corporation*TX*DE811907980~` |
| `N3` / `N4` | Party Address | Street address, City, State/Province, Postal Code, Country | `N3*Industriestrasse 12~`, `N4*Munich**80331*DEU~` |
| `N7` | Equipment Details | Vehicle license plate or trailer number | `N7*TR*KP-TR-882~` |
| `LX` Loop | Assigned Line Item Sequence | Line item index (`1`, `2`, ...) | `LX*1~` |
| `L5` | Line Item Description | Commodity or charge description | `L5*1*Linehaul Freight Transport*FAK*N~` |
| `L0` | Quantity and Weight | Billed weight, weight unit, packaging type | `L0*1*24000*K*24000*G***33*PL~` |
| `L1` | Rates and Charges | Freight rate, rate qualifier (`FR`), charge amount, charge code | `L1*1*1500*FR*1500.00****400*Linehaul Freight Rate~` |
| `L1` (Accessorial) | Surcharges / Fees | Special charge code (`FSC`, `DET`, `TOL`, `LGO`) | `L1*2*180*FR*180.00****FSC*Fuel Surcharge (12%)~` |
| `L3` | Total Weight and Charges | Total gross weight, total charges amount, net amount due | `L3*24000*G***1915.00**1915.00~` |
| `SE` | Transaction Set Trailer | Total segment count (ST through SE) and control number | `SE*20*0001~` |

---

### 3. Special Charge Codes (`L108`) for Accessorials & Surcharges
In ANSI ASC X12 EDI 210, accessorial charges are identified by standardized special charge codes:
- **`400`** / blank: Linehaul Base Freight
- **`FSC`**: **Fuel Surcharge**
- **`DET`**: **Detention Charge** (facility delay exceeding free 2 hours)
- **`TOL`**: **Toll Road / Bridge Surcharge**
- **`LGO`**: **Layover / Rest Surcharge**
- **`STO`**: Stop-off / Relay Charge
- **`STR`**: Storage Charge
- **`LAB`**: Labor / Lumper Fee
- **`DSC`**: Discount

---

### 4. Delivered Load Mapping Logic & Smart-VAT

#### Load Eligibility
- Status must be `delivered` or `completed`.
- Cannot already have a finalized/paid invoice unless regenerated.

#### Customer / Bill-To Party Identification
- Extracted from primary linked `Shipment`'s `client` relation.
- Looked up in `clients` table to retrieve legal company name, VAT ID, billing address, country, email, and agreed default rate.

#### Charge Computation
- **Base Freight Charge**: Evaluated from load `agreed_rate`, shipment agreed rate, or client `default_rate_eur`.
- **Fuel Surcharge (FSC)**: Evaluated from load `fuel_surcharge_pct` (e.g. 12%) or `fuel_surcharge_amount`.
- **Accessorial Charges**: Dynamically populated or manually entered (`detention_fee`, `tolls_fee`, `layover_fee`, `other_accessorial_fees`).
- **European Smart-VAT Place-of-Supply Calculation** (`vat.service.ts`):
  - **Domestic supply (`client_country === supplier_country`)**:
    - `vat_treatment` = `'standard'`
    - `rate` = 22% (Slovenia)
    - Note: `"Domestic supply — standard SI VAT 22%."`
  - **EU B2B with valid VAT ID (`EU.has(client_country)` & valid VAT format)**:
    - `vat_treatment` = `'reverse_charge'`
    - `rate` = 0%
    - Note: `"EU B2B — reverse charge, VAT payable by the recipient (Art. 196 / place of supply Art. 44, Directive 2006/112/EC)."`
  - **Non-EU client (`!EU.has(client_country)`)**:
    - `vat_treatment` = `'export_zero'`
    - `rate` = 0%
    - Note: `"Client established outside the EU — outside the scope of EU VAT (0%)."`
- **Total Net Amount**: Base freight + FSC + accessorials.
- **Total Gross Amount**: Total net + VAT amount.

#### Database Record Persistence
- Created in `invoices` table with sequential number (`INV-2026-XXXX`), linked `load_id`, `client_id`, line items JSON, and accessorials JSON.
- Saved in `edi_transactions` with `transaction_type: '210'`, `direction: 'outbound'`, `status: 'generated'`, and `load_id`.
- Load record updated in `data_collections` (`Loads`) with `invoice_number`, `invoice_date`, `invoice_status: 'invoiced'`, and `edi_210_status: 'generated'`.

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
   - `agreed_rate` (number)
   - `fuel_surcharge_pct` (number)
   - `fuel_surcharge_amount` (number)
   - `detention_fee` (number)
   - `tolls_fee` (number)
   - `layover_fee` (number)
   - `other_accessorial_fees` (number)
   - `total_freight_amount` (number)
   - `invoice_number` (text)
   - `invoice_status` (select: `unbilled`, `drafted`, `invoiced`, `paid`)
   - `invoice_date` (text)
   - `edi_210_status` (select: `none`, `generated`, `sent`, `processed`, `error`)
   - `edi_210_control_number` (text)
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
