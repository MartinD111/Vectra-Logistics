# Vectra Logistics: Carrier & Shipper EDI Integration Specification

**ANSI ASC X12 Release 004010 Implementation Standard**  
Version 10.0 — Production Reference

---

## 1. Integration Architecture & EDI Standards

The Vectra Logistics Platform supports bidirectional Electronic Data Interchange (EDI) exchange with freight shippers, motor carriers, and third-party logistics (3PL) partners using the **ANSI ASC X12 Release 004010** standard.

### 1.1 Envelope Hierarchy
All EDI interchanges follow standard three-tier envelope nesting:
1. **Interchange Envelope (ISA / IEA)**: Outer envelope defining sender and receiver interchange IDs, security qualifiers, control numbers, and routing delimiters.
2. **Functional Group Envelope (GS / GE)**: Middle envelope grouping related transaction sets under a single functional identifier (e.g. `SM` for tenders, `GF` for responses, `QM` for status, `IM` for invoices).
3. **Transaction Set Envelope (ST / SE)**: Inner payload envelope containing the domain-specific business segments.

```
ISA (Interchange Control Header)
  GS (Functional Group Header - e.g., SM / GF / QM / IM)
    ST (Transaction Set Header - e.g., 204 / 990 / 214 / 210)
      [Data Segments ...]
    SE (Transaction Set Trailer)
  GE (Functional Group Trailer)
IEA (Interchange Control Trailer)
```

### 1.2 Delimiters
Vectra standardizes on the following default delimiters (detected automatically from ISA01-ISA16):
- **Element Separator**: `*` (Asterisk, ASCII 42)
- **Segment Terminator**: `~` (Tilde, ASCII 126) followed by optional `\n` (Newline)
- **Sub-element / Component Separator**: `>` (Colon or Greater-Than, ASCII 62)
- **Interchange Control Number**: 9 digits, zero-padded (e.g. `000000042`)

---

## 2. EDI 204: Motor Carrier Load Tender

### 2.1 Purpose & Use Case
The EDI 204 transaction set is used by shippers to tender a shipment to Vectra, or by Vectra to tender loads to contracted external carriers. Inbound 204 documents automatically create draft `Loads`, `Shipments`, and sequential `Stops` within Vectra.

### 2.2 Segment Directory

| Segment | Description | Mandatory | Repetition | Key Elements / Qualifiers |
| :--- | :--- | :--- | :--- | :--- |
| `ST` | Transaction Set Header | Yes | 1 | `ST01=204`, `ST02=ControlNumber` |
| `B2` | Beginning Segment for Tender | Yes | 1 | `B202=SCAC`, `B204=ShipmentId`, `B206=PaymentMethod (PP/CC)` |
| `B2A` | Set Purpose | Yes | 1 | `B2A01=00` (Original), `B2A02=LT` (Load Tender) |
| `L11` | Reference Identification | No | >1 | `L1102=BM` (Bill of Lading), `PO` (Purchase Order), `SI` (Shipper ID) |
| `G62` | Date/Time References | No | >1 | `G6201=10` (Requested Ship Date), `68` (Delivery Requested) |
| `N1` | Party Identification Loop | Yes | >1 | `N101=SH` (Shipper), `CN` (Consignee), `BT` (Bill-To), `SF` (Ship From) |
| `N3` | Party Street Address | No | 2 | `N301=Address Line 1`, `N302=Address Line 2` |
| `N4` | Geographic Location | Yes | 1 | `N401=City`, `N402=State/Province`, `N403=PostalCode`, `N404=Country` |
| `S5` | Stop-off Details Loop | Yes | >1 | `S501=StopSeq`, `S502=LD` (Load/Pickup) or `UL` (Unload/Delivery) |
| `OID` | Order Identification Detail | No | 1 per stop | `OID01=OrderRef`, `OID03=Weight`, `OID04=WeightUnit (K/L)` |
| `L3` | Total Weight and Charges | Yes | 1 | `L301=GrossWeight`, `L302=WeightQualifier (G)`, `L305=ChargeAmount` |
| `SE` | Transaction Set Trailer | Yes | 1 | `SE01=SegmentCount`, `SE02=ControlNumber` |

### 2.3 Compliant Raw EDI 204 Example
```edi
ISA*00*          *00*          *ZZ*SHIPPERSYSTEM  *ZZ*VECTRAPLATFORM *260905*0800*U*00401*000000101*0*P*:~
GS*SM*SHIPPERSYSTEM*VECTRAPLATFORM*20260905*0800*101*X*004010~
ST*204*0001~
B2**VECT**LD-2026-4401**PP~
B2A*00*LT~
L11*PO-98214*PO~
L11*BOL-4401-SI*BM~
G62*10*20260906*I*0800~
N1*SH*Continental Auto Parts*93*SH-992~
N3*Vojkovo Nabrezje 38~
N4*Koper**6000*SVN~
S5*1*LD*22500*K*24*PL~
G62*10*20260906*U*0900~
N1*SF*Koper Port Logistic Hub~
N3*Vojkovo Nabrezje 38~
N4*Koper**6000*SVN~
OID*PO-98214**22500*K*24*PL~
S5*2*UL*22500*K*24*PL~
G62*68*20260907*U*1400~
N1*ST*Munich Parts Distribution Depot~
N3*Industriestrasse 14~
N4*Munich*BY*80331*DEU~
L3*22500*G***2100.00~
SE*22*0001~
GE*1*101~
IEA*1*000000101~
```

---

## 3. EDI 990: Response to a Load Tender

### 3.1 Purpose & Use Case
The EDI 990 transaction set is transmitted by carriers to accept or decline a tendered load. When received by Vectra:
- **Action Code `A` (Accepted)**: Sets load tender state to `accepted` and moves draft status to `assigned`.
- **Action Code `D` (Declined)**: Records rejection notes in load audit history and returns load to `draft` for re-tendering.

### 3.2 Segment Directory

| Segment | Description | Mandatory | Key Elements |
| :--- | :--- | :--- | :--- |
| `ST` | Transaction Set Header | Yes | `ST01=990`, `ST02=ControlNumber` |
| `B1` | Beginning Segment for Response | Yes | `B101=SCAC`, `B102=ShipmentId / LoadNumber`, `B103=ResponseDate`, `B104=ActionCode (A=Accept, D=Decline)` |
| `N9` | Reference Identification | No | `N901=CN` (Carrier Reference), `N902=ReferenceNumber` |
| `K1` | Remarks / Decline Reason | No | Free-text carrier note (e.g. equipment availability, rate discrepancy) |
| `SE` | Transaction Set Trailer | Yes | `SE01=SegmentCount`, `SE02=ControlNumber` |

### 3.3 Compliant Raw EDI 990 Example
```edi
ISA*00*          *00*          *ZZ*VECT           *ZZ*VECTRAPLATFORM *260905*0830*U*00401*000000102*0*P*:~
GS*GF*VECT*VECTRAPLATFORM*20260905*0830*102*X*004010~
ST*990*0002~
B1*VECT*LD-2026-4401*20260905*A~
N9*CN*CR-2026-881~
K1*Tender accepted. Equipment assigned: Tractor LJ-VF-101 / Trailer LJ-TR-902~
SE*6*0002~
GE*1*102~
IEA*1*000000102~
```

---

## 4. EDI 214: Shipment Status Message

### 4.1 Purpose & Use Case
The EDI 214 transaction set communicates real-time milestone updates, departure/arrival events, and en-route transit exceptions. Vectra both ingests inbound carrier 214s (updating stop statuses) and generates outbound 214s for shippers.

### 4.2 Standard Milestone Status Codes

| Code | Standard Meaning | Vectra Trigger |
| :--- | :--- | :--- |
| `AF` | Departed Pickup Terminal / Loading Facility | Vehicle exited origin geofence (`departed`). |
| `X3` | Arrived at Pickup Facility | Vehicle entered origin geofence (`arrived`). |
| `X1` | Arrived at Delivery Location | Vehicle entered destination geofence (`arrived`). |
| `D1` | Completed Delivery | Cargo unloaded, POD verified (`delivered`). |
| `CD` | Carrier Dispatched | Driver dispatched towards pickup waypoint. |
| `SD` | Shipment Delay | Traffic congestion, border clearance delay, AETR rest hold. |

### 4.3 Compliant Raw EDI 214 Example
```edi
ISA*00*          *00*          *ZZ*VECTRAPLATFORM *ZZ*SHIPPERSYSTEM  *260906*0930*U*00401*000000103*0*P*:~
GS*QM*VECTRAPLATFORM*SHIPPERSYSTEM*20260906*0930*103*X*004010~
ST*214*0003~
B10*BOL-4401-SI*LD-2026-4401*VECT~
L11*PO-98214*PO~
LX*1~
AT7*AF*NS***20260906*0930*LT~
MS1*Koper**SVN~
MS2*VECT*LJ-VF-101~
SE*8*0003~
GE*1*103~
IEA*1*000000103~
```

---

## 5. EDI 210: Motor Carrier Freight Details & Invoice

### 5.1 Purpose & Use Case
The EDI 210 transaction set invoices delivered freight, accessorial charges, and fuel surcharges. Vectra generates compliant EDI 210 documents with European Smart-VAT treatment (Standard 22%, Reverse Charge 0%, Export Zero-rated) and multi-currency billing (EUR/USD/GBP).

### 5.2 Accessorial Charge Codes

| Charge Code | Standard Description | Example Line Usage |
| :--- | :--- | :--- |
| `400` | Base Linehaul Freight Charge | Agreed transport rate between origin and destination. |
| `FSC` | Fuel Surcharge | Percentage-based or flat mileage fuel escalation. |
| `DET` | Facility / Dock Detention | Charge for loading/unloading delay exceeding 2h free time. |
| `LUM` | Lumper Service Fee | Third-party pallet handling and unloading fee. |
| `TOL` | Highway / Tunnel Toll Surcharge | Reimbursable motorway or bridge tolls (e.g. ASFINAG/DARS). |
| `LGO` | Driver Layover Charge | Overnight hold due to facility closure or customs pause. |
| `STO` | Intermediate Stop-off Charge | Additional fee for secondary multi-stop drops. |

### 5.3 Compliant Raw EDI 210 Example
```edi
ISA*00*          *00*          *ZZ*VECTRAPLATFORM *ZZ*CLIENTBILLING  *260907*1600*U*00401*000000104*0*P*:~
GS*IM*VECTRAPLATFORM*CLIENTBILLING*20260907*1600*104*X*004010~
ST*210*0004~
B3**INV-2026-9901*LD-2026-4401*PP*K*20260907*2350.00*20260907*035*VECT~
C3*EUR~
L11*LD-2026-4401*SI*Load Number~
L11*BOL-4401-SI*BM*Bill of Lading~
G62*11*20260907~
G62*35*20260907~
N1*SH*Continental Auto Parts~
N4*Koper**6000*SVN~
N1*CN*Munich Parts Distribution Depot~
N4*Munich*BY*80331*DEU~
N1*BT*Acme Continental Shipper*TX*DE987654321~
N3*Industriestrasse 14~
N4*Munich*BY*80331*DEU~
N7*TR*LJ-VF-101*TL~
LX*1~
L5*1*Linehaul Freight Transport*FAK*N~
L0*1*22500*G*22500*G***24*PL**K~
L1*1*2100.00*FR*2100.00****400****Linehaul Base Freight~
LX*2~
L5*2*Fuel Surcharge (10%)*FSC*ZZ~
L1*2*10.00*FR*210.00****FSC****Fuel Surcharge 10%~
LX*3~
L5*3*Facility Detention Surcharge*DET*ZZ~
L1*3*40.00*FR*40.00****DET****Facility Detention Surcharge~
L3*22500*G***2350.00**2350.00****K~
SE*26*0004~
GE*1*104~
IEA*1*000000104~
```

---

## 6. REST APIs & Outbound Webhook Security

Trading partners can interact with Vectra programmatically via REST API or subscribe to real-time event webhooks.

### 6.1 Inbound Ingestion API Endpoints
All API requests require Bearer token authentication: `Authorization: Bearer <API_TOKEN>`.

- `POST /api/v1/edi/204`
  - **Body**: `{ "rawEdi": "ISA*00*..." }`
  - **Response**: `{ "success": true, "load_id": "rec-123", "load_number": "LD-2026-4401", "stop_ids": [...] }`
- `POST /api/v1/edi/990`
  - **Body**: `{ "rawEdi": "ISA*00*..." }`
  - **Response**: `{ "success": true, "action": "A", "tender_status": "accepted", "lifecycle_status": "assigned" }`
- `POST /api/v1/edi/214`
  - **Body**: `{ "rawEdi": "ISA*00*..." }`
  - **Response**: `{ "success": true, "milestones_processed": 1, "load_status": "in_transit" }`
- `POST /api/v1/edi/210`
  - **Body**: `{ "rawEdi": "ISA*00*..." }`
  - **Response**: `{ "success": true, "invoice_id": "inv-123", "matched_load_id": "rec-123" }`

### 6.2 Outbound Generation API Endpoints
- `POST /api/v1/edi/204/generate` -> Generates tender 204 from load parameters.
- `POST /api/v1/edi/214/generate` -> Generates milestone 214 from load stop events.
- `POST /api/v1/edi/210/generate` -> Generates freight invoice 210 for delivered loads.

---

### 6.3 Webhook Signature Verification (HMAC-SHA256)

Outbound dispatch events (`dispatch.load.assigned`, `dispatch.load.dispatched`, `dispatch.load.completed`, `dispatch.exception.alert`) push signed JSON payloads to your endpoint.

#### Headers Included in Webhook Delivery
- `X-Vectra-Signature`: Hex-encoded HMAC-SHA256 signature in the format `sha256=<signature>`.
- `X-Vectra-Timestamp`: Unix timestamp (seconds or milliseconds) when the webhook was generated.
- `Content-Type`: `application/json`

#### Node.js Verification Example
```javascript
const crypto = require('crypto');

function verifyVectraWebhook(rawBody, signatureHeader, secret) {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expectedSignature = signatureHeader.slice(7);
  const computedSignature = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(computedSignature, 'utf8'),
    Buffer.from(expectedSignature, 'utf8')
  );
}
```

#### Python Verification Example
```python
import hmac
import hashlib

def verify_vectra_webhook(raw_payload: bytes, signature_header: str, secret: str) -> bool:
    if not signature_header or not signature_header.startswith("sha256="):
        return False
    expected_signature = signature_header[7:]
    computed_signature = hmac.new(
        secret.encode('utf-8'),
        raw_payload,
        hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(computed_signature, expected_signature)
```

---

## 7. Troubleshooting & Validation Checklist

### 7.1 Common EDI Syntax Errors

| Error Code | Issue Description | Remediation Step |
| :--- | :--- | :--- |
| `ERR_SEG_COUNT` | Segment count in `SE01` does not equal actual segment count between `ST` and `SE`. | Ensure `SE01` counts both `ST` and `SE` segments inclusive. |
| `ERR_MISSING_MANDATORY` | Mandatory segment (e.g. `B2`, `B3`, `N1`, `L3`) omitted. | Verify all required header and trailer segments are present. |
| `ERR_DATE_FORMAT` | Date string does not match `CCYYMMDD` or time does not match `HHMM`. | Format dates as 8 digits (e.g. `20260905`) and times as 4 digits (e.g. `0830`). |
| `ERR_CREDIT_BLOCK` | Inbound tender accepted but assignment rejected with HTTP 403. | Customer has exceeded credit limit; contact Billing Department for credit increase. |
| `ERR_INVALID_STATUS` | Attempted 210 generation for load in `draft` or `assigned` status. | Load must be in `delivered` or `completed` status before generating invoice. |

### 7.2 Partner Onboarding Checklist
- [ ] Provide trading partner interchange ID (`ISA06` / `ISA08`) and qualifier (`ZZ`).
- [ ] Agree on communications protocol (REST Webhook or direct AS2/SFTP).
- [ ] Exchange HMAC-SHA256 webhook secret keys (`whsec_...`).
- [ ] Transmit test 204 tender with usage indicator `T` (`ISA15=T`).
- [ ] Verify automated 990 acceptance response.
- [ ] Confirm receipt of 214 departure (`AF`) and delivery (`D1`) milestone check-ins.
- [ ] Validate final EDI 210 invoice against carrier rate sheet.
