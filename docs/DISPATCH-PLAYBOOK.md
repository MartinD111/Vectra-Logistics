# Vectra Dispatcher Operational Playbook

Welcome to the **Vectra Dispatcher Operational Playbook**. This handbook defines the end-to-end operational procedures, safety guardrails, lifecycle states, and escalation protocols for freight dispatchers, fleet controllers, and operations managers operating the Vectra Workspaces platform.

---

## 1. System Architecture & Navigation

The Vectra Dispatching module is accessible within the Workspaces application at `/dispatch`. It integrates real-time fleet telematics, multi-stop load building, automated carrier EDI exchange, credit-risk guardrails, and event-driven automations into a unified operational canvas.

### Workspace Layout & Panels
- **Operational Metrics Bar**: Real-time KPI tallies for Total Loads, Active/In-Transit Loads, Delivered Loads, and Active Fleet Telematics Units.
- **Top Action Toolbar**:
  - `Create Load`: Manually initialises a new load in `draft` lifecycle status.
  - `Import EDI 204`: Ingests an electronic load tender file (`.x12`, `.edi`, `.txt`) or raw text from shippers.
  - `EDI History`: Slide-over audit drawer displaying inbound/outbound ANSI X12 transactions and control numbers.
  - `Dispatch Automations`: Slide-over drawer managing durable outbox events and carrier webhook registrations.
- **Main View Tabs**:
  - `Loads Table`: Tabular overview of all loads with status badges, client credit-risk semaphore warnings, carrier/driver assignments, sequenced stops count, tender states, and quick actions (`Assign`, `Tender`, `990`, `Open Builder`). Supports Table-Only and Split View.
  - `Shipments Table`: Unassigned and assigned cargo shipments ready for load consolidation.
  - `Fleet Map`: Interactive full-screen or split-view Leaflet map rendering live vehicle positions, route corridors, traffic status, and waypoint markers.
- **Slide-Over Drawers & Modals**:
  - `LoadBuilderDrawer`: Multi-stop waypoint sequencing, client credit-risk check, carrier equipment assignment, and EDI actions.
  - `DispatchExceptionModal`: Incident and transit delay reporting.
  - `EdiTenderModal`: Carrier EDI 204 tender generator and transmission interface.
  - `EdiResponseModal`: Carrier EDI 990 acceptance/rejection simulator and ingestion interface.

---

## 2. Load Lifecycle State Machine

Every load in Vectra follows a strict, unidirectional state machine. Dispatchers must not attempt to skip lifecycle stages.

```
 [ Inbound EDI 204 / Manual Draft ]
                 │
                 ▼
             ┌───────┐
             │ draft │◀────────────────────────┐
             └───┬───┘                         │
                 │ (Assign Equipment & Driver) │ (Re-Tender on Decline)
                 ▼                             │
            ┌──────────┐                       │
            │ assigned │                       │
            └───┬──────┘                       │
                 │ (Tender EDI 204 / Accept)   │
                 ▼                             │
            ┌──────────┐  (Decline EDI 990)    │
            │ tendered ├───────────────────────┘
            └───┬──────┘
                 │ (Acceptance EDI 990 & Dispatch)
                 ▼
           ┌────────────┐
           │ dispatched │
           └───┬────────┘
                 │ (Depart First Stop / In Transit EDI 214)
                 ▼
           ┌────────────┐
           │ in_transit │
           └───┬────────┘
                 │ (Complete Delivery Stop / EDI 214 D1)
                 ▼
            ┌───────────┐
            │ delivered │
            └───┬───────┘
                 │ (POD & Invoicing EDI 210 Approved)
                 ▼
            ┌───────────┐
            │ completed │
            └───────────┘
```

### Lifecycle State Definitions
1. **`draft`**: Load container initialized; stops and cargo attached; unassigned to carrier/driver.
2. **`tendered`**: Load transmitted to carrier via EDI 204; awaiting EDI 990 acceptance or decline.
3. **`assigned`**: Equipment (tractor/trailer) and vetted driver assigned; credit-risk check passed.
4. **`dispatched`**: Driver received instructions; underway to pickup facility. Emits `dispatch.load.dispatched`.
5. **`in_transit`**: Pickup completed; vehicle moving along transit corridor toward delivery terminal. Emits EDI 214 `AF`.
6. **`delivered`**: Final delivery stop completed; cargo unloaded and signed for on Proof of Delivery (POD). Emits EDI 214 `D1`.
7. **`completed`**: Documentation approved; freight invoice (EDI 210) generated; outbox event `dispatch.load.completed` recorded.
8. **`cancelled`**: Load voided prior to dispatch; releases linked shipments and assets back to the planning pool.

---

## 3. Load Builder & Stop Sequencing

The `LoadBuilderDrawer` allows dispatchers to construct complex multi-stop loads with pickup, delivery, and cross-dock relay waypoints.

### Stop Configuration
Each stop record defines:
- **Stop Type**: `pickup` (LD), `delivery` (UL), or `relay` (cross-dock transfer).
- **Facility & Address**: Street, postal code, city, country, and landmark notes.
- **Appointment Window**: Early and late timestamp bounds (`eta`).
- **Special Instructions**: Dock appointment numbers, driver PPE requirements, gate access codes.
- **Commodity Specifications**: Gross weight (kg/lbs), pallet counts, cube volume, temperature control parameters.

### Reordering Stops
- Dispatchers can reorder stops using the drag handles in `StopSequenceEditor`.
- Reordering re-indexes `sequence_index` (1, 2, 3...) across all linked stops and ensures pickup stops precede delivery stops.
- Manual status overrides (`pending`, `arrived`, `departed`, `completed`) are audited with dispatcher user ID and timestamp.

---

## 4. Credit-Risk Semaphore & Dispatch Guard Protocols

> [!IMPORTANT]
> Dispatchers **cannot** bypass client credit limits. The credit guard is enforced by the backend API at the database transaction level (HTTP 403 Forbidden).

### Semaphore Indicator States
The visual semaphore renders in the `LoadBuilderDrawer` and `Loads Table`:
- 🟢 **Green (Approved / Solvent)**: Client credit utilization is under 80% of limit. Dispatch assignment proceeds normally.
- 🟡 **Amber (High Risk / Warning)**: Client credit utilization is between 80% and 99% of limit. Dispatchers should notify Billing Manager before assignment.
- 🔴 **Red Frosted Glass (Blocked / Over Limit)**: Outstanding balance plus current load rate exceeds client credit limit. The `Assign Load` button is hard-disabled and strikes with an explicit error:
  `Credit limit exceeded for [Client]: outstanding €X + €Y > limit €Z. Settle open invoices or raise the limit.`

### Financial Escalation Procedure
When assignment is blocked:
1. Contact the Billing Department or Financial Controller.
2. Verify pending bank payments or unallocated settlements from the client.
3. If prepayment has cleared, Billing marks the open invoices as `paid`, reducing `outstanding_balance` and unlocking the semaphore.
4. If a temporary limit increase is approved, Billing adjusts `credit_limit` in the CRM module.

---

## 5. Equipment & Driver Assignment

### Carrier & Equipment Validation
Before dispatching:
- **Carrier Vetting**: Verify active carrier status, insurance expiration, and safety rating.
- **Tractor & Trailer Plates**: Enter verified license plates (e.g. `LJ-VF-101` tractor, `LJ-TR-902` trailer).
- **Driver Verification**: Select assigned driver and input notification email/phone.

### Assignment Execution
1. Click `Assign Equipment & Driver` in the `LoadBuilderDrawer`.
2. The platform performs the atomic credit guard assertion.
3. The load transitions to `assigned`, logs `assigned_at` and `assigned_by`, and emits the durable event `dispatch.load.assigned`.

---

## 6. Direct Telematics & Fleet Map Monitoring

Vectra connects directly to vehicle telematics hardware (Samsara, Geotab, or local OBD-II/FMS gateways) to stream live GPS, speed, and heading.

### Fleet Map Markers & Corridors
- **Vehicle Markers**: Trucks display plate numbers, speed in km/h, driver name, and status badges (`in_transit`, `idle`, `stopped`).
- **Corridor Routes**: Rendered polyline depicting route origin, current vehicle location, destination waypoint, and route completion progress (%).
- **Geofence Automation**:
  - When a vehicle enters the designated 500m geofence polygon of a stop, the stop status automatically advances to `arrived`.
  - When the vehicle departs the geofence, the stop advances to `departed` and triggers an outbound EDI 214 status update.

### Telematics Signal Loss Procedure
If a vehicle stops reporting coordinates for > 15 minutes:
1. Check the telematics indicator pill on the map.
2. Contact the driver directly to confirm safety and location.
3. If an equipment breakdown has occurred, open `DispatchExceptionModal` and log an incident.

---

## 7. Tachograph & AETR / EC 561-2006 Compliance

All commercial European freight operations must comply with Regulation (EC) No 561/2006 (AETR). The platform calculates driver compliance in real-time.

### Legal Limits
- **Continuous Driving**: Maximum 4.5 hours (270 minutes). Requires a mandatory uninterrupted break of at least 45 minutes (or 15 min followed by 30 min).
- **Daily Driving**: Maximum 9 hours (540 minutes). Can be extended to 10 hours twice per week.
- **Weekly Driving**: Maximum 56 hours (3,360 minutes).
- **Fortnightly Driving**: Maximum 90 hours accumulated across two consecutive weeks.

### Dispatcher Escalation Protocol
- **Warning (< 30 Minutes Remaining)**: Amber badge. The dispatcher must identify upcoming motorway service areas or authorized safe parking facilities along the route corridor.
- **Violation (0 Minutes Remaining / Exceeded)**: Red violation banner. The vehicle must be instructed to halt immediately at the nearest exit. Dispatching additional legs to a driver in violation is prohibited.

---

## 8. Transit Exception Reporting & Escalation

When unexpected transit interruptions occur, dispatchers must log them via the `DispatchExceptionModal`.

### Incident Categories
- `breakdown`: Mechanical failure, tire blowout, reefer engine failure.
- `accident`: Collision or traffic incident requiring police report.
- `route_deviation`: Detour due to road closures, tunnel maintenance, or border congestion.
- `aetr_violation`: Exceeded driving hours due to traffic congestion.
- `delay`: Customer loading delay, port terminal congestion.
- `weather_hold`: Snow, flooding, or severe weather ban.

### Escalation Workflow
1. Select Severity: `Warning` (minor delay < 2 hours) or `Critical` (cargo risk, tractor immobilized, delay > 4 hours).
2. Input affected stop, current location, and estimated delay in minutes.
3. Click `Submit Exception`.
4. The system updates the load, emits the durable event `dispatch.exception.alert`, and transmits an EDI 214 status message with exception code `SD` to the shipper.

---

## 9. Automations & Webhook Management

The `DispatchAutomationsDrawer` provides full visibility into event-driven background processing.

### Live Outbox Stream
All dispatch actions emit guaranteed durable events stored in PostgreSQL:
- `dispatch.load.assigned`
- `dispatch.load.dispatched`
- `dispatch.load.completed`
- `dispatch.exception.alert`

### Webhook Subscriptions
- Operations teams can register external webhook endpoints for carriers or 3PL partners.
- Every webhook transmission carries a cryptographic `X-Vectra-Signature` header calculated using `HMAC-SHA256(payload, secret)`.
- Failed webhook attempts are retried with exponential backoff up to 5 times.
