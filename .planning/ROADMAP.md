# Roadmap: Milestone v13.0

**4 phases** | **4 requirements mapped**

| # | Phase | Goal | Requirements | Status |
|---|-------|------|--------------|--------|
| 83 | Spot Market Providers & Config | Multi-tenant encrypted storage for Timocom/Transporeon credentials | SPOT-01 | Completed |
| 84 | Live Rate Intelligence | Fetch and cache spot market rates for route segments | SPOT-02 | Pending |
| 85 | Auto-Publishing Workflow | Extend waterfall engine to publish to exchanges upon exhaustion | SPOT-03 | Pending |
| 86 | Control Tower UI Extension | Add spot market lane and rate overlays to the dashboard | SPOT-04 | Pending |

## Phase Details

### Phase 83: Spot Market Providers & Config
**Status:** Completed
**Goal:** Implement encrypted storage and API configuration for freight exchange providers per workspace.
**Requirements:** SPOT-01

### Phase 84: Live Rate Intelligence
**Status:** Pending
**Goal:** Build a backend service to query Transporeon/Timocom APIs for average route rates and compare against internal margins.
**Requirements:** SPOT-02

### Phase 85: Auto-Publishing Workflow
**Status:** Pending
**Goal:** Hook into the end of the Phase 81 waterfall cascade. When internal carriers are exhausted, dispatch the load to the spot exchange.
**Requirements:** SPOT-03

### Phase 86: Control Tower UI Extension
**Status:** Pending
**Goal:** Update the Kanban board to include a "Spot Market" lane and enhance TenderCard with spot rate badges.
**Requirements:** SPOT-04
