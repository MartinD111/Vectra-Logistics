# Milestone v10.0 Requirements

**Milestone:** v10.0 Carrier EDI, Direct Telematics & Dispatching Vertical Slice  
**Status:** Active  

## Traceability

- **Phase 64**: DISPATCH-01, DISPATCH-02
- **Phase 65**: DISPATCH-03
- **Phase 66**: TELEM-01, TELEM-02, TELEM-03
- **Phase 67**: TELEM-04
- **Phase 68**: EDI-01, EDI-02
- **Phase 69**: EDI-03
- **Phase 70**: EDI-04
- **Phase 71**: DISPATCH-04, EXEC-01, EXEC-02
- **Phase 72**: VERIF-01, VERIF-02

---

## Core Operations & Dispatching (DISPATCH)

- [x] **DISPATCH-01**: User can create, manage, and query shipments and loads as first-class collection records with complete lifecycle states (`draft`, `assigned`, `dispatched`, `in_transit`, `delivered`, `completed`, `cancelled`).
- [x] **DISPATCH-02**: Dispatcher can use a load builder to define, reorder, and sequence multi-stop pickup and delivery points with manual stop status overrides.
- [x] **DISPATCH-03**: System enforces credit-risk semaphore guard during load assignment: displays visual warning for at-risk clients and hard-blocks over-limit client assignments with HTTP 403 via `action.load.assign`.
- [x] **DISPATCH-04**: Dispatcher can assign carriers, drivers, and fleet equipment (tractor/trailer) to loads with automatic assignment auditing.

## Direct Telematics & Tachograph (TELEM)

- [x] **TELEM-01**: System provides direct connector integration and webhook handling for Samsara and Geotab telematics feeds, with live polling fallback.
- [x] **TELEM-02**: System automatically triggers stop arrival and departure events based on telematics geofence entries and exits.
- [x] **TELEM-03**: System calculates real-time driver tachograph / AETR (EC 561-2006) driving-hour compliance (continuous driving, daily/weekly limits, remaining time, warning and violation flags).
- [x] **TELEM-04**: Dispatcher can monitor fleet on an interactive Leaflet tracking map displaying active loads, GPS coordinates, corridor routes, ETA progression, and vehicle status markers.

## Carrier EDI Exchange (EDI)

- [x] **EDI-01**: System provides an ANSI ASC X12 EDI 204 (Motor Carrier Load Tender) engine supporting generation of outbound tenders and parsing/validation of inbound tenders.
- [x] **EDI-02**: System supports EDI 990 (Response to a Load Tender) to process tender acceptances and rejections, updating load status accordingly.
- [x] **EDI-03**: System generates and ingests EDI 214 (Transportation Carrier Shipment Status Message) for automated milestone check-ins, location timestamps, and exception reporting.
- [x] **EDI-04**: System generates EDI 210 (Motor Carrier Freight Details and Invoice) from delivered loads with line items, accessorial charges, and fuel surcharges.

## Execution & Notifications (EXEC)

- [x] **EXEC-01**: Dispatch actions emit durable outbox events (`dispatch.load.assigned`, `dispatch.load.dispatched`, `dispatch.load.completed`, `dispatch.exception.alert`).
- [x] **EXEC-02**: Dispatch events trigger automated notifications and workflow automations (including carrier/shipper email notifications and webhook dispatches).

## Verification & Documentation (VERIF)

- [ ] **VERIF-01**: End-to-end integration test suite verifies the full vertical slice: Tender (204) → Accept (990) → Credit-Risk Guard → Dispatch → Telematics/Tachograph → Status (214) → Delivery → Freight Invoice (210).
- [ ] **VERIF-02**: Dispatcher operational runbook (`DISPATCH-PLAYBOOK.md`) and EDI integration specification (`EDI-INTEGRATION-GUIDE.md`) documented and verified against the implementation.

---

## Out of Scope for v10.0

- Full warehouse WMS inventory management (separate future milestone).
- Air and maritime container booking modules.
- Third-party commercial TMS public marketplace apps.
- Autonomous load dispatching without dispatcher oversight.
