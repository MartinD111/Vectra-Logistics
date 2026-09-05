# Vectra Platform Roadmap

## Current Milestone

**Milestone v11.0: Intelligent LTL Consolidation & Algorithmic Route Optimization**  
**Status:** In planning (0/6 phases complete)  

Deliver an intelligent LTL matching, multi-stop route optimization, and multi-shipment consolidation system connecting the Python matching-engine microservice to the Workspaces dispatching workspace.

| # | Phase | Goal | Requirements | Success Criteria |
|---|-------|------|--------------|------------------|
| 73 | Logistics Collection Bridge & Multi-Dimensional Capacity | Bridge real `Shipments` and `Loads` records with 3D capacity constraints (weight, pallets, volume) | LTL-01, LTL-02 | In planning |
| 74 | Matching Engine v2: Multi-Stop Heuristics & Detour Optimizer | Python microservice detour optimization with marginal cost, time impact, and ADR/temp rules | LTL-03, LTL-04 | In planning |
| 75 | Multi-Shipment Co-Loading & Freight Bundler | Algorithmic bundling solver grouping 2–5 partials into a new consolidated multi-stop load | LTL-05 | In planning |
| 76 | LTL Optimization API & Dispatch Synchronization | Backend endpoints for scanning, bundling, and 1-click application with credit-risk checks | LTL-06, LTL-07 | In planning |
| 77 | Interactive Consolidation Hub & Route Preview in Dispatch | Dedicated dispatch UI with capacity gauges, profit margins, and Leaflet route detour previews | LTL-08, LTL-09, LTL-10 | In planning |
| 78 | LTL End-to-End Verification, Benchmarks & Playbook | Automated integration test suite, performance benchmarks, and dispatcher operational runbook | LTL-11, LTL-12 | In planning |

---

## Phase Details

### Phase 73: Logistics Collection Bridge & Multi-Dimensional Capacity
**Goal:** Bridge active `Shipments`, `Loads`, and `Stops` collection records into the LTL domain, calculating spare capacity across payload weight, pallet spaces, and volume.  
**Requirements:** LTL-01, LTL-02  
**Success criteria:**
1. System extracts unassigned partial shipments and active freight corridors directly from `collection_records`.
2. Vehicle capacity calculator tracks remaining payload (kg, up to 24,000kg), standard EUR-pallet slots (up to 33), and cubic volume ($m^3$).
3. Real-time changes to loads and shipments invalidate and refresh candidate pools.

### Phase 74: Matching Engine v2: Multi-Stop Heuristics & Detour Optimizer
**Goal:** Upgrade the Python matching-engine microservice with multi-stop detour calculations, marginal operating costs (€/km), and cargo compatibility constraints.  
**Requirements:** LTL-03, LTL-04  
**Success criteria:**
1. Engine evaluates insertion of partial shipments into active routes with exact detour distance, added driving time, and marginal fuel/toll costs.
2. Cargo compatibility validation enforces temperature regime requirements (ambient, refrigerated, frozen) and ADR hazmat segregation rules.
3. Ranking algorithm scores suggestions based on net margin contribution (€), route efficiency, and capacity utilization.

### Phase 75: Multi-Shipment Co-Loading & Freight Bundler
**Goal:** Implement combinatorial optimization in Python to assemble multiple unassigned partial shipments into a brand-new consolidated multi-stop load.  
**Requirements:** LTL-05  
**Success criteria:**
1. Freight bundler identifies compatible partial shipments sharing geographical transit corridors.
2. Solves multi-stop pickup and delivery sequencing ensuring pickups precede corresponding deliveries.
3. Generates consolidation proposals with aggregated revenue, combined route distance, estimated trip duration, and total profit margin.

### Phase 76: LTL Optimization API & Dispatch Synchronization
**Goal:** Implement backend API endpoints and business logic to trigger scans, fetch suggestions/bundles, and commit proposals into active dispatch records.  
**Requirements:** LTL-06, LTL-07  
**Success criteria:**
1. REST endpoints `POST /api/v1/ltl/scan` and `POST /api/v1/ltl/bundle` trigger real-time solver runs.
2. Applying an insertion or bundle (`/apply`) automatically creates or mutates `Loads` records, generates sequential `Stops`, and links `Shipments`.
3. Strict credit-risk guard verifies all participating clients with HTTP 403 enforcement, and emits durable outbox events (`dispatch.ltl.consolidated`).

### Phase 77: Interactive Consolidation Hub & Route Preview in Dispatch
**Goal:** Provide a responsive visual consolidation drawer and board in `/dispatch` with interactive Leaflet route comparisons and capacity gauges.  
**Requirements:** LTL-08, LTL-09, LTL-10  
**Success criteria:**
1. Dispatchers can open the LTL Consolidation Hub to view ranked insertion suggestions and bundled freight opportunities.
2. Capacity utilization gauges display real-time weight %, pallet space count, and volume utilization.
3. Leaflet map preview displays current route vs proposed consolidated route with interactive detour waypoints, allowing sequence edits and 1-click commit to dispatch.

### Phase 78: LTL End-to-End Verification, Benchmarks & Playbook
**Goal:** Verify the full LTL optimization pipeline end-to-end, execute algorithm performance benchmarks, and publish dispatcher operational guidance.  
**Requirements:** LTL-11, LTL-12  
**Success criteria:**
1. Automated integration test suite validates full lifecycle: unassigned partials → engine scan/bundling → credit check → multi-stop load creation → route execution.
2. Performance benchmarks verify engine returns ranked suggestions within acceptable latency thresholds (< 1.5s for 50 shipments).
3. Complete operational runbook (`docs/LTL-CONSOLIDATION-PLAYBOOK.md`) published for fleet dispatchers.

---

## Archived Milestones

- **[Milestone v10.0: Carrier EDI, Direct Telematics & Dispatching Vertical Slice](milestones/v10.0-ROADMAP.md)** (Shipped: 2026-09-05) — 9 phases (64–72), 18 plans. Full logistics vertical slice: Carrier EDI exchange (204, 990, 214, 210), direct telematics & AETR tachograph engine, interactive fleet map, credit-risk semaphore guard, transactional outbox automations, and vertical slice E2E verification.
- **[Milestone v9.0: AI Project Programs & Dashboards](milestones/v9.0-ROADMAP.md)** (Shipped: 2026-09-03) — 9 phases (55–63), 16 plans. Core commercial pipeline (`intake → discuss → plan → run → metrics → dashboard`), statistics data plane, Command Center dashboard, and market pilot operational suite.
- **[Milestone v8.0: Logistics Vertical Slice](milestones/v8.0-ROADMAP.md)** (Superseded: 2026-08-12)
- **[Milestone v7.0: Mini Program v3 & Connector Lifecycle](milestones/v7.0-ROADMAP.md)** (Shipped: 2026-08-12)
- **[Milestone v6.0: Unified Workspace Hierarchy](milestones/v6.0-ROADMAP.md)** (Shipped: 2026-07-20)
- **[Milestone v5.0: Platform Foundation & Durable Execution](milestones/v5.0-ROADMAP.md)** (Shipped: 2026-07-15)
- **[Milestone v4.0: Workspace Records & Views](milestones/v4.0-ROADMAP.md)** (Shipped: 2026-07-08)
- **[Milestone v3.0: On-Premise GA](milestones/v3.0-ROADMAP.md)** (Shipped: 2026-06-30)
- **[Milestone v2.0: Workspace Engine](milestones/v2.0-ROADMAP.md)** (Shipped: 2026-06-15)
- **[Milestone v1.0: CRM Rework](milestones/v1.0-ROADMAP.md)** (Shipped: 2026-06-01)
