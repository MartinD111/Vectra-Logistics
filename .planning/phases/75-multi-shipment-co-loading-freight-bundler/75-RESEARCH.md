# Phase 75 Research: Multi-Shipment Co-Loading & Freight Bundler

## Objective
Implement combinatorial optimization in Python (FastAPI/Matching Engine) to assemble multiple unassigned partial shipments into a brand-new consolidated multi-stop load. This satisfies requirement **LTL-05**.

## Existing Code Context
- `services/matching-engine/core/ltl.py`: Contains `match_partials` which handles inserting partials into *existing* active routes.
- `services/matching-engine/core/insertion.py`: Contains `find_optimal_insertion` which finds the best insertion of a single pickup and dropoff into a sequenced route, calculating detour logic and verifying capacity feasibility.
- `services/matching-engine/core/compatibility.py`: Contains `check_cargo_compatibility` handling ADR segregation, temperature regime, and food-grade rules.
- `services/matching-engine/core/cost.py`: Calculates detour percentages and financial margins.

## Implementation Strategy

### 1. New Module: `bundler.py`
We will create `services/matching-engine/core/bundler.py` to house the new bundling algorithm `build_bundles(partials: List[Dict], max_detour_pct: float, max_shipments_per_bundle: int = 5)`.

### 2. Seed Selection Strategy (Longest Distance First)
- Filter `partials` to only include those with valid coordinates and `weight > 0`.
- Sort `partials` by the base distance between their pickup and dropoff coordinates descending.
- The longest shipment acts as the initial "seed route", determining the primary corridor.
- Its pickup and dropoff become `stop 0` and `stop 1`.

### 3. Iterative Flexible Insertion (Greedy)
- For each seed, start a new `bundle_route` with standard maximum capacity constraints (e.g., 24,000kg, 33 pallets, 90m3).
- Iterate through the remaining `partials` as candidates for co-loading.
- Use `find_optimal_insertion` (from `insertion.py`) to test inserting the candidate into the current `bundle_route`.
- If an insertion is found (capacity holds on all transit legs and the detour doesn't exceed the 30% `max_detour_pct` geofence compared to the seed's base distance), the shipment is accepted.
- To make this iterative, we need a new helper `apply_insertion(stops, legs, pickup_stop, dropoff_stop, p_idx, d_idx)` that mutates the route state (inserting the new stops and updating leg remaining capacities), so the next candidate evaluates against the updated sequence.

### 4. Constraint Handling
- **Shipment Count Limit:** Keep adding shipments until `max_shipments_per_bundle` (e.g., 5) is reached, or no more candidates fit.
- **Cargo Compatibility:** The bundle inherits the strictest constraints of its members. E.g., if one shipment requires ADR, the bundle must assume an ADR certified truck. `check_cargo_compatibility` can be used pairwise, or we can accumulate a bundle-level list of ADR classes and check if the candidate conflicts with any existing class in the bundle.
- **Capacity:** The helper function must decrement `spare_weight_kg`, `spare_pallets`, and `spare_volume_m3` for all legs between the candidate's `pickup_idx` and `dropoff_idx`.

### 5. Ranking Objective
- For each generated bundle (containing 2 to 5 shipments), aggregate the total revenue (`rate_eur` of all members).
- Calculate the total distance of the multi-stop sequence.
- Compute the base operating cost for that distance using `cost.py` defaults.
- The `margin_eur` = `total_revenue - operating_cost`.
- Sort all generated bundles by `margin_eur` descending so the most profitable combinations surface first.

### 6. Data Model Outputs
The algorithm will return a list of bundle dictionaries shaped for the upcoming API orchestration (Phase 76):
- `bundle_id`: Unique generated string/UUID.
- `shipment_ids`: List of partial IDs in the bundle.
- `stops`: The ordered sequence of stops (pickups and deliveries).
- `legs`: The connecting transit legs with capacity snapshots.
- `metrics`: Total revenue, operating cost, profit margin, total distance, detour metrics relative to seed.

## Risk & Considerations
- **Combinatorial Explosion:** Exhaustive search across all shipments is too slow. The greedy longest-seed-first approach ensures O(N^2) performance which is suitable for real-time.
- **Capacity Updates:** When inserting a stop, the existing leg is split into two, and capacities must be correctly copied to the new legs, then decremented across the entire new transit span.

## Validation Architecture

To satisfy Nyquist validation requirements, the implementation will be validated through the following approaches:

### 1. Unit Tests for undler.py
- **State Mutation:** Test the pply_insertion helper to verify that inserting new stops correctly splits existing transit legs and decrements spare_weight_kg, spare_pallets, and spare_volume_m3 exactly between the pickup and dropoff indices.
- **Seed Selection:** Verify that partials are properly sorted by straight-line or base distance, and the longest shipment correctly seeds the initial bundle route.
- **Greedy Generation:** Run a deterministic set of 10+ dummy shipments and verify the resulting bundles match manual expected combinations, respecting the 2 to 5 shipment limit.

### 2. Capacity & Constraint Validation
- **Overlap Enforcement:** Test scenarios where multiple shipments fit within the truck's total weight limits but exceed them at specific overlapping route legs. Ensure the bundle rejects the insertion.
- **Compatibility Aggregation:** Verify that adding a shipment with strict requirements (e.g., ADR class_3) correctly forces the bundle's dr_classes list to update, and subsequent incompatible shipments (e.g., class_1) are correctly rejected using check_cargo_compatibility.

### 3. Integration with ind_optimal_insertion
- **Detour Geofence:** Ensure that the 30% max_detour_pct is evaluated against the *seed* route's original base distance and does not drift or compound incorrectly during successive multi-step insertions.
- **Profit Margin Calculation:** Verify the financial formulas (revenue aggregation minus cost calculations from cost.py) correctly surface the most profitable bundles at the top of the output array.
