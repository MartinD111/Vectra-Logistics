# Phase 80 Research: Margin Rules & Dispatch Packets

## Context & Objectives
Phase 80 implements automated margin evaluation rules (TENDER-01) and automated Rate Confirmation & BOL dispatch packet compilation and transmission (DISPATCH-01) for Milestone v12.0.

Autonomous tendering must never offer loads that lose money or breach contractual brokerage margins. When profitable loads (>15% margin) are accepted by a carrier, the platform must immediately compile professional Rate Confirmation and Bill of Lading documents and transmit them via Microsoft Graph API with full Outlook Sent folder synchronization.

---

## Technical Architecture & Component Breakdown

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Tendering Pipeline                              │
│   (Load Creation / LTL Consolidation / Carrier Match Proposal)        │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
       ┌───────────────────────────────────────────────────────────┐
       │   apps/api/src/domains/tendering/margin.service.ts         │
       │   Method: evaluateLoadMargin(companyId, loadId)           │
       ├───────────────────────────────────────────────────────────┤
       │ 1. Calculate: net_margin_pct = (rev - cost) / rev * 100   │
       │ 2. Compare against threshold (Default 15% or override)    │
       └────────────────────────────┬──────────────────────────────┘
                                    │
                ┌───────────────────┴───────────────────┐
                ▼                                       ▼
    Margin >= 15% (Auto-Approved)           Margin < 15% (Low Margin)
    `approval_status: 'approved'`           `approval_status: 'pending_review'`
    Cleared for Waterfall Tendering         Routed to Manual Review Queue
    (Proceeds to Phase 81)                  (Dispatcher override endpoint)
                                                        │
                                                        ▼
                                            Manual Dispatcher Approval
                                            `POST /loads/:id/margin-approve`
                                                        │
                                                        ▼
       ┌───────────────────────────────────────────────────────────┐
       │   Carrier Tender Acceptance Event (EDI 990 / API Accept)  │
       └────────────────────────────┬──────────────────────────────┘
                                    │
                                    ▼
       ┌───────────────────────────────────────────────────────────┐
       │   apps/api/src/domains/tendering/                         │
       │   dispatch-packet.service.ts                              │
       ├───────────────────────────────────────────────────────────┤
       │ 1. Compile in-memory Rate Confirmation PDF (PDFKit)       │
       │ 2. Compile in-memory BOL / CMR Document PDF (PDFKit)      │
       │ 3. Check Microsoft Graph OAuth token (OutlookService)     │
       │ 4. Send via POST /me/sendMail (saveToSentItems: "true")   │
       │    or record simulated outbox if Outlook unconnected      │
       │ 5. Insert audit record in `dispatch_packets` table        │
       │ 6. Emit outbox event `dispatch.packet.transmitted`        │
       └───────────────────────────────────────────────────────────┘
```

---

## Margin Rules & Review Queue (TENDER-01)

### 1. Calculation & Threshold Resolution
- Given customer agreed revenue $R$ and estimated/target carrier cost $C$:
  $$\text{Net Margin EUR} = R - C$$
  $$\text{Margin \%} = \frac{R - C}{R} \times 100.0$$
- If $R \le 0$: Margin is evaluated as $0\%$.
- Threshold resolution hierarchy:
  1. Customer-specific minimum margin (if configured in client record props).
  2. Corridor-specific minimum margin (if configured in corridor config).
  3. Company default margin threshold (`default_margin_threshold_pct`, default: `15.0%`).

### 2. State Transitions & Manual Override
- `approval_status`:
  - `'approved'`: Automatically assigned if $\text{Margin \%} \ge \text{threshold}$. Load can be tendered autonomously.
  - `'pending_review'`: Assigned if $\text{Margin \%} < \text{threshold}$. Triggers `dispatch.load.review_required` event.
  - `'rejected'`: Dispatcher explicitly declines tendering the load.
- Dispatcher Override Endpoint:
  - `POST /api/v1/tendering/loads/:id/margin-approve`
  - Allows an authorized dispatcher to approve a low-margin load with an optional justification note.
  - Sets `approval_status = 'approved'`, `approval_reason = 'MANUAL_DISPATCHER_OVERRIDE'`, and records `approved_by` and `approved_at`.

---

## PDF Document Compilation Architecture (DISPATCH-01)

Documents are compiled entirely in memory using `pdfkit` (streaming into a memory buffer), avoiding filesystem race conditions and temp file cleanup:

### 1. Rate Confirmation (`Rate_Confirmation_{load_number}.pdf`)
- Document specifications:
  - Page setup: Standard A4 / Letter, 40pt margins, professional typography.
  - Header: Broker company branding, contact information, load number (`LD-XXXXXX`), order date.
  - Carrier Details: Carrier Name, SCAC, MC/DOT Number, Carrier Contact Email/Phone.
  - Financial Terms:
    - Agreed Linehaul Freight Rate.
    - Fuel Surcharge, Detention rate per hour, Toll reimbursement terms.
    - Payment Terms (e.g. Net 30, QuickPay options).
  - Stop Schedule:
    - Pickup Stop: Location Name, Street, City, Postal Code, Country, Scheduled Pickup Window, Reference/PO Numbers.
    - Delivery Stop: Location Name, Street, City, Postal Code, Country, Scheduled Delivery Window, Reference/Delivery Numbers.
    - Intermediate stops (if multi-stop / consolidated LTL).
  - Instructions & Signatures:
    - Dispatch instructions, check-in requirements, tracking policy.
    - Carrier acceptance signature block with date and printed name.

### 2. Bill of Lading / CMR (`BOL_{load_number}.pdf`)
- Document specifications:
  - Standard freight waybill format conforming to European CMR / US Straight Bill of Lading conventions.
  - Parties:
    - Shipper / Consignor (Facility name, address, phone).
    - Consignee / Delivery party (Facility name, address, phone).
    - Bill of Lading reference number.
  - Carrier & Vehicle:
    - Carrier name, Tractor Plate, Trailer Plate, Driver name/phone.
  - Cargo Table:
    - Handling units, packaging type (EUR pallets, boxes).
    - Description of articles, total weight in kg, cubic volume in m³.
    - Dangerous Goods declaration (ADR Class, UN Number, Packing Group or "NON-HAZARDOUS").
    - Temperature control instructions (e.g. Ambient, Reefer +2°C to +6°C).
  - Shipper certification and Carrier receipt acknowledgment blocks.

---

## Transmission & Microsoft Graph Synchronization (DISPATCH-01)

### 1. Microsoft Graph API Integration
- Utilizes existing OAuth provider in `apps/api/src/domains/outlook/outlook.service.ts`:
  - Invokes `outlookService.getFreshAccessToken(companyId)` to obtain a valid Bearer token.
- Calls Microsoft Graph endpoint:
  `POST https://graph.microsoft.com/v1.0/me/sendMail`
- Request Payload:
  ```json
  {
    "message": {
      "subject": "Rate Confirmation & BOL - Load {loadNumber} - {carrierName}",
      "body": {
        "contentType": "HTML",
        "content": "<p>Dear {carrierName},</p><p>Please find attached the official Rate Confirmation and Bill of Lading for Load <strong>{loadNumber}</strong>.</p><p>Agreed Freight Rate: <strong>€{agreedRate}</strong></p><p>Best regards,<br/>{companyName} Dispatch Team</p>"
      },
      "toRecipients": [
        {
          "emailAddress": { "address": "{carrierEmail}" }
        }
      ],
      "attachments": [
        {
          "@odata.type": "#microsoft.graph.fileAttachment",
          "name": "Rate_Confirmation_{loadNumber}.pdf",
          "contentType": "application/pdf",
          "contentBytes": "{base64EncodedRateConPdf}"
        },
        {
          "@odata.type": "#microsoft.graph.fileAttachment",
          "name": "BOL_{loadNumber}.pdf",
          "contentType": "application/pdf",
          "contentBytes": "{base64EncodedBolPdf}"
        }
      ]
    },
    "saveToSentItems": "true"
  }
  ```
- **Sent Folder Guarantee**: Setting `"saveToSentItems": "true"` instructs Microsoft Graph to save a copy directly into the dispatcher's Outlook Sent Items folder, satisfying requirement DISPATCH-01.

### 2. Simulated Outbox Fallback (D-06)
- If Microsoft Graph credentials are not connected or running in demo mode:
  - Full PDFs are generated in memory.
  - Record inserted into `dispatch_packets` table with status `'simulated'`.
  - Notification emitted via Socket.io (`dispatch:packet_simulated`).
  - Does not block execution; logs audit entry and shows warning banner.

---

## Database Migration: `081_margin_rules_dispatch_packets.sql`

1. **Table `dispatch_packets`**:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE`
   - `load_id UUID NOT NULL`
   - `carrier_id UUID`
   - `carrier_scac TEXT`
   - `recipient_email TEXT NOT NULL`
   - `transmission_channel TEXT NOT NULL CHECK (transmission_channel IN ('graph_api', 'simulated', 'edi'))`
   - `status TEXT NOT NULL CHECK (status IN ('sent', 'simulated', 'failed'))`
   - `rate_con_filename TEXT NOT NULL`
   - `bol_filename TEXT NOT NULL`
   - `pdf_data JSONB` (metadata: page counts, file sizes, document hashes)
   - `sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `error_message TEXT`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

2. **Schema Extension for `Loads`**:
   - `approval_status`: select (`approved`, `pending_review`, `rejected`)
   - `approval_reason`: text
   - `margin_pct`: number
   - `approved_by`: text
   - `approved_at`: text
   - `dispatch_packet_id`: text

---

## Verification & Testing Plan

1. **Margin Evaluation Tests (`margin.service.test.ts`)**:
   - Margin $\ge 15\%$ auto-approves (`approval_status: 'approved'`).
   - Margin $< 15\%$ routes to review queue (`approval_status: 'pending_review'`).
   - Manual approval transitions load to `'approved'` and records dispatcher ID.
2. **PDF Generation Tests (`packet-pdf.test.ts`)**:
   - Generates valid binary PDF buffers for Rate Confirmation and BOL.
   - Verifies PDF signatures, structure, and text content without exceptions.
3. **Dispatch Packet Transmission Tests (`dispatch-packet.service.test.ts`)**:
   - Dispatches via Graph API when Outlook is connected, verifying `saveToSentItems: "true"` and base64 attachments.
   - Falls back gracefully to simulated outbox when Outlook is disconnected.
   - End-to-end trigger upon EDI 990 carrier acceptance (`actionCode === 'A'`).

---

## RESEARCH COMPLETE
