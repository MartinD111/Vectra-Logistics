# Milestone v12.0 Requirements

## Autonomous Tendering (TENDER)
- [x] **TENDER-01**: System automatically evaluates load profit margin against configured thresholds, routing >15% to auto-tender and <15% to dispatcher manual review queue.
- [x] **TENDER-02**: System dynamically scores and ranks available carriers based on historical EDI performance metrics (on-time delivery, acceptance rate) using the Python Matching Engine.
- [x] **TENDER-03**: System executes a time-based waterfall tendering state machine (via BullMQ) that sequentially offers loads to ranked carriers and automatically withdraws/re-routes upon timeout.

## Automated Dispatch (DISPATCH)
- [x] **DISPATCH-01**: System automatically compiles and transmits Rate Confirmation and BOL via Microsoft Graph API (Outlook Sent folder sync) or EDI immediately upon carrier acceptance.

## Real-time Monitoring (MONITOR)
- [ ] **MONITOR-01**: Dispatchers can view a real-time (Socket.io) control tower dashboard showing the funnel of active autonomous tenders, with plain-language audit logs and manual override controls.

## Future Requirements
*(None deferred yet)*

## Out of Scope
- Multi-leg tendering across multiple carriers for a single load (deferred to complex logistics routing milestone).
- Spot market dynamic pricing boards (Timocom, Transporeon) (candidate for v13.0).

## Traceability
- TENDER-01 -> Phase 80
- TENDER-02 -> Phase 79
- TENDER-03 -> Phase 81
- DISPATCH-01 -> Phase 80
- MONITOR-01 -> Phase 82
