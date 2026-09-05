# Phase 75 Context: Multi-Shipment Co-Loading & Freight Bundler

## Canonical References
- `ROADMAP.md` (Phase 75)
- `REQUIREMENTS.md` (LTL-05)
- `services/matching-engine/core/ltl.py` (Existing single-shipment matching logic to reuse/extend)
- `services/matching-engine/core/insertion.py` (Existing insertion optimization)
- `services/matching-engine/core/compatibility.py` (Existing compatibility checks)

## Code Context
- The matching engine currently has `match_partials` in `ltl.py` which inserts one partial into an *existing* active route.
- The new logic (LTL-05) needs to assemble a bundle from scratch using purely unassigned shipments (2 to 5 shipments).
- Existing functions like `calculate_detour_metrics`, `check_cargo_compatibility`, and `find_optimal_insertion` should be reused or adapted.
- The optimization logic needs a heuristic approach (e.g. seed selection, then iterative insertion) since exhaustive TSP for 10 stops is computationally heavy for real-time.

## Implementation Decisions

### 1. Seed Selection Strategy
**Decision:** Longest distance first.
**Rationale:** Creates a strong core corridor to build around. The longest partial shipment dictates the primary direction, and smaller/shorter shipments can be inserted as detours along this corridor.

### 2. Stop Sequencing Rule
**Decision:** Flexible (Pickups & Deliveries can interleave).
**Rationale:** Allows maximum efficiency. As long as a shipment's pickup occurs before its delivery, and the truck's capacity (weight, pallets, volume) is never exceeded at any point (leg) on the route, any sequence is valid. (e.g., P1, P2, D1, P3, D2, D3).

### 3. Bundling Geofence / Detour Tolerance
**Decision:** Dynamic percentage.
**Rationale:** Max 30% added distance relative to the seed route. This scales appropriately with the length of the route and reuses the existing `DEFAULT_MAX_DETOUR_PCT` logic.

### 4. Ranking Objective for Output Bundles
**Decision:** Max total profit margin.
**Rationale:** The engine should rank candidate bundles by absolute profit (Total Revenue of all shipments in the bundle minus the calculated operating cost of the total distance).

## The agent's Discretion
- **Algorithm structure:** How exactly to implement the iterative greedy insertion for the bundle.
- **Time Window handling:** Validating pickup/delivery windows if they become a factor.
- **Data models:** The specific shape of the bundle output JSON to ensure compatibility with Phase 76 (API orchestration).
- **Bundle Limits:** Enforcing the 2 to 5 shipments constraint efficiently.

## Deferred Ideas
- None noted in this session.
