# Phase 70 Plan 01 Summary: Carrier EDI 210 Engine, Parser, Serializer, Migration, Service & Routes

## Execution Summary
- **Phase:** 70 (Carrier EDI 210 Freight Invoicing)
- **Plan:** 70-01 (Wave 1: Database Migration, EDI 210 Parser/Serializer, Edi210Service, Controller, Routes & Tests)
- **Requirements Satisfied:** EDI-04 ("System generates EDI 210 (Motor Carrier Freight Details and Invoice) from delivered loads with line items, accessorial charges, and fuel surcharges.")
- **Status:** Complete & Verified

---

## Changes Implemented

### 1. Database Migration (`database/migrations/065_edi_210_freight_invoicing.sql`)
- Altered `invoices` table to link freight and EDI tracking:
  - Added `load_id UUID`, `edi_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL`
  - Added `freight_charge NUMERIC(12, 2) DEFAULT 0`, `fuel_surcharge NUMERIC(12, 2) DEFAULT 0`
  - Added `accessorial_charges JSONB DEFAULT '[]'`, `line_items JSONB DEFAULT '[]'`
  - Added `carrier_scac TEXT`, `bill_to_name TEXT`, `bill_to_address TEXT`, `payment_terms TEXT DEFAULT 'PP'`
  - Created index `invoices_load_idx` on `(company_id, load_id)`.
- Updated `Loads` schema in `data_collections` across all tenant workspaces:
  - Added schema fields: `agreed_rate`, `fuel_surcharge_pct`, `fuel_surcharge_amount`, `detention_fee`, `tolls_fee`, `layover_fee`, `other_accessorial_fees`, `total_freight_amount`, `invoice_id`, `invoice_number`, `invoice_date`, `invoice_status` (`unbilled`, `drafted`, `invoiced`, `paid`), `edi_210_status` (`none`, `generated`, `sent`, `processed`, `error`), `edi_210_control_number`.
- Updated `seed_logistics_collections()` trigger function to provision new workspaces with freight invoice columns out of the box.

### 2. EDI 210 Types & Models (`apps/api/src/domains/edi/edi.types.ts`)
- Added EDI 210 segment interfaces: `B3Segment`, `C3Segment`, `N7Segment`, `L5Segment`, `L0Segment`, `L1Segment`.
- Added `Edi210LineItemLoop` (LX, L5, L0, L1) and `Edi210ParsedDocument`.
- Added DTOs: `AccessorialChargeInput`, `Generate210Dto`, `Import210Dto`, `Validate210Dto`.

### 3. EDI 210 Serializer & Parser (`apps/api/src/domains/edi/edi.serializer.ts` & `edi.parser.ts`)
- **Serializer**:
  - Implemented `formatB3`, `formatC3`, `formatN7`, `formatL5`, `formatL0`, `formatL1`, and `format210LineItem`.
  - ANSI X12 004010 functional group `GS*IM` support with proper element padding and two-decimal rate/charge formatting.
- **Parser**:
  - Implemented `parseB3`, `parseC3`, `parseN7`, `parseL5`, `parseL0`, `parseL1`, `parseL11`, `parseG62`, `parseN1`, `parseN3`, `parseN4`, `parseL3`.
  - Implemented `parse210(rawEdi: string)` with full syntax tokenization, control number checks (`ST/SE`, `GS/GE`, `ISA/IEA`), mandatory segment checks (`B3`, `N1`, line items), and two-decimal arithmetic consistency validation (`Math.abs(lineItemsSum - l3Total) < 0.01`).

### 4. Billing Repository Extension (`apps/api/src/domains/billing/billing.repository.ts`)
- Updated `InvoiceRecord` with freight and EDI columns.
- Implemented `findInvoiceByLoad(loadId: string, companyId: string)`.
- Updated `createInvoice` to persist `load_id`, `edi_transaction_id`, `freight_charge`, `fuel_surcharge`, `accessorial_charges`, `line_items`, `carrier_scac`, `bill_to_name`, `bill_to_address`, `payment_terms`.

### 5. Edi210Service (`apps/api/src/domains/edi/edi210.service.ts`)
- `generateOutbound210(companyId, loadId, options)`:
  - Enforces `delivered` or `completed` load status before invoice generation (HTTP 400 on premature invoicing).
  - Resolves carrier SCAC, tractor/trailer plate, linked shipments (`SH`), Bill-To client (`N1*BT`) from `clients` table.
  - Computes base freight rate, fuel surcharge percentage/amount, and accessorial fees (`DET`, `TOL`, `LGO`, `MSC`).
  - Evaluates Smart-VAT place-of-supply treatment (standard 22%, EU reverse charge 0%, or export).
  - Serializes ANSI ASC X12 004010 EDI 210 (`GS*IM`).
  - Persists invoice record in `invoices`, records transaction in `edi_transactions`, and updates `Loads` collection record with `invoice_status: 'invoiced'` and `edi_210_status: 'generated'`.
- `validate210(rawEdi)`:
  - Parses and validates raw X12 210 syntax, segments, and two-decimal arithmetic.
- `importInbound210(companyId, rawEdi)`:
  - Validates and parses inbound carrier EDI 210 freight bill.
  - Matches load in tenant workspace by `load_number` or invoice number.
  - Records inbound transaction and creates carrier freight bill in `invoices`.
  - Updates matched load status to `invoiced`.
- `getLoadInvoice(companyId, loadId)`:
  - Returns linked freight invoice for a given load.

### 6. Controller & Routes (`apps/api/src/domains/edi/edi.controller.ts` & `edi.routes.ts`)
- Registered authenticated endpoints:
  - `POST /api/v1/edi/loads/:loadId/invoice/210` -> `generate210Handler`
  - `GET /api/v1/edi/loads/:loadId/invoice` -> `getLoadInvoiceHandler`
  - `POST /api/v1/edi/invoice/210/validate` -> `validate210Handler`
  - `POST /api/v1/edi/invoice/210/import` -> `import210Handler`

---

## Verification Results

### Unit & Integration Tests
1. `src/domains/edi/edi210.parser.test.ts`:
   - 6/6 tests passing (parse210 with linehaul, FSC, detention, tolls; arithmetic discrepancy detection; rejection of invalid/empty docs; formatting of B3, C3, N7, line item loops).
2. `src/domains/edi/edi210.service.test.ts`:
   - 8/8 tests passing (outbound generation, load status enforcement, tax calculation, inbound carrier bill import, validation, and retrieval).
3. All EDI domain tests:
   - 42/42 tests passing across `edi.test.ts`, `edi204.service.test.ts`, `edi210.parser.test.ts`, `edi210.service.test.ts`, `edi214.parser.test.ts`, `edi214.service.test.ts`, `edi990.service.test.ts`.

### Typecheck
- `npx tsc --noEmit` in `apps/api`: **0 errors**.
