# Milestone v8.0 Requirements

## Traceability
- **Phase 43**: CORE-01, CORE-02, CORE-06
- **Phase 44**: CORE-03, CORE-04
- **Phase 45**: CORE-05
- **Phase 46**: EXEC-01, EXEC-02
- **Phase 47**: EXEC-03, EXEC-04
- **Phase 48**: NOTIF-01, NOTIF-02

## Core Operations & Data Models (CORE)
- [ ] **CORE-01**: User can create and manage lifecycle of shipments as collection records
- [ ] **CORE-02**: User can build loads by grouping multiple shipments together
- [ ] **CORE-03**: User can assign carriers and drivers to a load
- [ ] **CORE-04**: User can define and reorder a sequence of stops for a load
- [ ] **CORE-05**: System blocks load assignment to clients who exceed their credit limit, with visual indicator and 403 response
- [ ] **CORE-06**: User can manage shipments, loads, and stops using unified collection views (board/table)

## Execution & Telematics (EXEC)
- [ ] **EXEC-01**: User can view driver status updates (dispatched, arrived, loaded, in transit, delivered)
- [ ] **EXEC-02**: Dispatchers can manually override stop statuses
- [ ] **EXEC-03**: System automatically updates stop arrival/departure status based on Samsara/Geotab connector events
- [ ] **EXEC-04**: User can view real-time map displaying active loads and stops

## Notifications & Actions (NOTIF)
- [ ] **NOTIF-01**: System sends basic email notifications upon load assignment
- [ ] **NOTIF-02**: Load dispatch actions emit events to trigger mini-program workflows (e.g. Gmail)

## Future Requirements
- App Store / package catalog (deferred to future milestone)
- Offline licensing / support bundle for on-prem

## Out of Scope
- Direct API routes bypassing the `actions` domain (must reuse durable actions)
- Separate bespoke tables for shipments/loads (must reuse `collection_records`)
