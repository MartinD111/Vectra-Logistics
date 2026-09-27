# Milestone v11.0 Requirements

**Milestone:** v11.0 Intelligent LTL Consolidation & Algorithmic Route Optimization  
**Status:** Active  

## Traceability

- **Phase 73**: LTL-01, LTL-02
- **Phase 74**: LTL-03, LTL-04
- **Phase 75**: LTL-05
- **Phase 76**: LTL-06, LTL-07
- **Phase 77**: LTL-08, LTL-09, LTL-10
- **Phase 78**: LTL-11, LTL-12

---

## Logistics Collection Bridge & Capacity (LTL-CORE)

- [x] **LTL-01**: System bridges `Shipments` and `Loads` collection records to the LTL engine, extracting pickup/delivery coordinates, cargo specifications, and active vehicle capacity.
- [x] **LTL-02**: System evaluates multi-dimensional truck capacity constraints: payload weight ($kg$, max 24,000kg), pallet spaces (EUR pallets, standard 33), and cubic volume ($m^3$, max $90m^3$).

## Matching Engine v2 & Algorithmic Optimization (LTL-ALG)

- [x] **LTL-03**: Matching Engine v2 calculates detour distance, added travel time, and marginal operating cost (€/km) for partial shipment insertions along active corridor routes.
- [x] **LTL-04**: System enforces cargo compatibility rules: temperature control regimes (ambient, refrigerated, frozen) and ADR/hazmat segregation classes.
- [x] **LTL-05**: Matching engine implements multi-shipment co-loading heuristics (freight bundling) to assemble 2 to 5 unassigned partial shipments into an optimal new consolidated multi-stop load.

## Backend Orchestration & Dispatch Synchronization (LTL-API)

- [x] **LTL-06**: Backend provides endpoints to trigger real-time LTL corridor scans (`POST /api/v1/ltl/scan`) and multi-shipment bundling (`POST /api/v1/ltl/bundle`).
- [x] **LTL-07**: One-click application of an LTL suggestion or bundle converts proposals into confirmed `Loads` and ordered `Stops` (`POST /api/v1/ltl/suggestions/:id/apply` and `/bundle/apply`) while enforcing client credit limits and emitting outbox events (`dispatch.ltl.consolidated`).

## Dispatcher Consolidation Hub & Route Visualization (LTL-UI)

- [ ] **LTL-08**: Dispatcher can access a dedicated LTL Consolidation Hub inside `/dispatch` displaying ranked insertion suggestions, profit margins, and capacity utilization gauges.
- [ ] **LTL-09**: Interactive map preview visualizes base route vs proposed detour route with numbered stop pins, detour mileage, and time impact.
- [ ] **LTL-10**: Dispatcher can review candidate bundles, adjust waypoint sequence in `StopSequenceEditor`, and commit them directly to the active dispatch queue.

## Verification, Benchmarks & Operational Runbook (LTL-VERIF)

- [ ] **LTL-11**: Automated integration test suite verifies algorithm correctness, multi-constraint enforcement (weight, pallets, ADR, temperature), and end-to-end flow from partials to consolidated load.
- [ ] **LTL-12**: Dispatcher operational runbook (`docs/LTL-CONSOLIDATION-PLAYBOOK.md`) documenting consolidation workflows, profitability thresholds, and constraint overrides.

---

## Out of Scope for v11.0

- Machine learning dynamic pricing models based on external freight exchanges (e.g. Timocom/Transporeon spot rates).
- Multi-compartment reefer trailer thermodynamic simulations.
- Fully automated autonomous dispatch without dispatcher review and confirmation.
- Cross-border customs multi-bond automated filings.
