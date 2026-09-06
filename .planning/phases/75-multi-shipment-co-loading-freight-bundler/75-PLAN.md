---
gsd_plan_version: 1.0
phase: 75
depends_on: []
files_modified:
  - services/matching-engine/core/bundler.py
  - services/matching-engine/tests/test_bundler.py
autonomous: true
requirements: [LTL-05]
---

# Phase 75 Plan: Multi-Shipment Co-Loading & Freight Bundler

## Goal
Implement combinatorial optimization in Python (FastAPI/Matching Engine) to assemble multiple unassigned partial shipments into a brand-new consolidated multi-stop load.

## Requirements
- LTL-05

## must_haves
- New `bundler.py` module containing `apply_insertion` and `build_bundles`.
- Algorithm selects seed route by longest distance.
- Greedy iterative insertion enforcing capacity limits and a 30% max detour.
- Compatibility checks enforced correctly across the bundle.
- Output ranked by descending profit margin (`margin_eur`).
- Pytest unit tests for insertion splits and bundling logic.

## Tasks

### Wave 1: Core Insertion Helper

<task>
<id>task-1-apply-insertion</id>
<description>Create apply_insertion helper to update route state with new stops</description>
<read_first>
- services/matching-engine/core/insertion.py
- services/matching-engine/core/cost.py
</read_first>
<action>
Create `services/matching-engine/core/bundler.py`.
Add imports: `import uuid`, `from typing import List, Dict, Any, Tuple`, `from core.scorer import calculate_distance`.
Define function:
`def apply_insertion(stops: List[Dict[str, Any]], legs: List[Dict[str, Any]], pickup_stop: Dict[str, Any], dropoff_stop: Dict[str, Any], p_idx: int, d_idx: int, weight_kg: float, pallets: float, volume_m3: float) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:`

Implementation instructions:
- Deep copy `stops` and `legs` to avoid mutating originals.
- Use `calculate_distance` to compute distances for the newly formed legs.
- Scenario A (`p_idx == d_idx`):
  - Insert `pickup_stop` at `p_idx + 1` and `dropoff_stop` at `p_idx + 2`.
  - Replace `legs[p_idx]` with 3 new legs: (stop[p_idx] -> pickup), (pickup -> dropoff), (dropoff -> stop[p_idx + 3]).
  - The middle leg (pickup -> dropoff) must have `spare_weight_kg`, `spare_pallets`, and `spare_volume_m3` decremented by the shipment's constraints. The other two legs retain the original `legs[p_idx]` capacity.
- Scenario B (`p_idx < d_idx`):
  - Insert `pickup_stop` at `p_idx + 1` and `dropoff_stop` at `d_idx + 2`.
  - Replace `legs[p_idx]` with 2 legs: (stop[p_idx] -> pickup) and (pickup -> stop[p_idx + 2]).
  - Replace `legs[d_idx + 1]` with 2 legs: (stop[d_idx + 1] -> dropoff) and (dropoff -> stop[d_idx + 3]).
  - For all legs strictly between `p_idx + 1` and `d_idx + 1` inclusive, decrement their `spare_weight_kg`, `spare_pallets`, and `spare_volume_m3`.
- Return the mutated `(stops, legs)`.
</action>
<acceptance_criteria>
- `services/matching-engine/core/bundler.py` contains `def apply_insertion(`
- The function signature exactly matches the specified arguments.
</acceptance_criteria>
</task>

### Wave 2: Bundling Optimization Loop

<task>
<id>task-2-build-bundles</id>
<description>Implement build_bundles to generate ranked consolidation options</description>
<read_first>
- services/matching-engine/core/bundler.py
- services/matching-engine/core/insertion.py
- services/matching-engine/core/compatibility.py
</read_first>
<action>
Append `build_bundles` to `services/matching-engine/core/bundler.py`.
Add imports:
`from core.insertion import find_optimal_insertion`
`from core.compatibility import check_cargo_compatibility`
`from core.cost import DEFAULT_BASE_COST_PER_KM`
`from core.scorer import calculate_distance`

Define function:
`def build_bundles(partials: List[Dict[str, Any]], max_detour_pct: float = 30.0, max_shipments_per_bundle: int = 5) -> List[Dict[str, Any]]:`

Implementation instructions:
1. Filter `partials` keeping those where `weight_kg > 0` and lat/lng exist for pickup and dropoff.
2. Calculate base distance for all filtered partials via `calculate_distance(pickup_lat, pickup_lng, dropoff_lat, dropoff_lng)`.
3. Sort filtered partials descending by base distance.
4. Create an empty list `bundles`. Loop over each partial as a `seed`. Initialize bundle:
   `bundle_id` = `str(uuid.uuid4())`
   `shipment_ids` = `[seed["id"]]`
   `stops` = `[seed["pickup"], seed["dropoff"]]`
   `legs` = `[{ "spare_weight_kg": 24000 - seed["weight_kg"], "spare_pallets": 33 - seed["pallets"], "spare_volume_m3": 90 - seed["volume_m3"] }]`
   `adr_classes` = `[seed["adr_class"]]` if seed.get("adr_class") and seed.get("adr_class") != "none" else `[]`
   `is_food_grade` = `seed.get("is_food_grade", False)`
   `temp_regime` = `seed.get("temp_regime", "ambient")`
   `total_revenue` = `seed.get("rate_eur", 0.0)`
   `seed_base_dist` = base distance of seed.
   `max_detour_km_allowed` = `seed_base_dist * (max_detour_pct / 100.0)`
5. Inner loop over remaining partials (candidates not in `shipment_ids`). Break if `len(shipment_ids) >= max_shipments_per_bundle`.
6. Call `check_cargo_compatibility` with:
   `equipment_type="reefer_single"`, `load_temp_regime=temp_regime`, `load_adr_classes=adr_classes`, `load_is_food_grade=is_food_grade`, `adr_certified=True`, `partial_temp_regime=cand.get("temp_regime", "ambient")`, `partial_adr_class=cand.get("adr_class", "none")`, `partial_is_food_grade=cand.get("is_food_grade", False)`.
7. If compatible, calculate `current_bundle_dist` (sum of distances between current `stops`). `remaining_detour_km = (seed_base_dist + max_detour_km_allowed) - current_bundle_dist`.
   If `remaining_detour_km <= 0`, skip candidate.
   `dynamic_detour_pct = (remaining_detour_km / current_bundle_dist) * 100.0`
8. Call `find_optimal_insertion(stops, legs, (cand["pickup"]["lat"], cand["pickup"]["lng"]), (cand["dropoff"]["lat"], cand["dropoff"]["lng"]), cand["weight_kg"], cand["pallets"], cand["volume_m3"], dynamic_detour_pct)`.
9. If an insertion is found (returns dict), call `apply_insertion` with `p_idx` and `d_idx` from the result. Append candidate ID, update `total_revenue`, append to `adr_classes` if needed, set `is_food_grade` to True if candidate is food grade.
10. After candidate loop ends, verify `len(shipment_ids) > 1`. ONLY if true:
    Calculate `total_distance` of all legs in the final bundle.
    `operating_cost = total_distance * DEFAULT_BASE_COST_PER_KM`.
    `margin_eur = total_revenue - operating_cost`.
    Append `{"bundle_id": bundle_id, "shipment_ids": shipment_ids, "stops": stops, "legs": legs, "metrics": {"total_revenue": total_revenue, "operating_cost": operating_cost, "margin_eur": margin_eur, "total_distance": total_distance, "detour_pct": ((total_distance - seed_base_dist) / seed_base_dist) * 100 }}` to `bundles`.
11. Return `bundles` sorted by `metrics["margin_eur"]` descending.
</action>
<acceptance_criteria>
- `services/matching-engine/core/bundler.py` contains `def build_bundles(`
- `grep -q check_cargo_compatibility services/matching-engine/core/bundler.py` exits 0
- `grep -q find_optimal_insertion services/matching-engine/core/bundler.py` exits 0
- `grep -q "reefer_single" services/matching-engine/core/bundler.py` exits 0
</acceptance_criteria>
</task>

### Wave 3: Pytest Verification

<task>
<id>task-3-test-bundler</id>
<description>Write unit tests for the bundler module</description>
<read_first>
- services/matching-engine/core/bundler.py
</read_first>
<action>
Create file `services/matching-engine/tests/test_bundler.py`.
Import `apply_insertion` and `build_bundles` from `core.bundler`.

Implement Pytest functions:
1. `test_apply_insertion_same_leg`: Provide `stops` of length 2 and `legs` of length 1 with `spare_weight_kg=24000`. Call `apply_insertion` with `p_idx=0, d_idx=0, weight_kg=1000, pallets=1, volume_m3=1`. Assert the returned `stops` length is 4 and `legs` length is 3, with the middle leg `spare_weight_kg == 23000`.
2. `test_apply_insertion_diff_leg`: Provide `stops` of length 3 and `legs` of length 2. Call `apply_insertion` with `p_idx=0, d_idx=1, weight_kg=1000, pallets=1, volume_m3=1`. Assert returned `stops` length is 5 and `legs` length is 4.
3. `test_build_bundles_overlap_enforcement`: Provide 2 candidates where their combined weights fit the max capacity overall, but exceed it *only* during an overlapping transit leg. Assert they are not bundled.
4. `test_build_bundles_seed_selection`: Verify the longest shipment (largest base distance) is selected as the seed route for the primary bundle.
5. `test_build_bundles_greedy_generation`: Provide 10 dummy shipments with compatible coordinates. Verify `build_bundles` successfully generates multiple valid bundles, strictly respecting the max shipments per bundle limit (default 5).
6. `test_build_bundles_detour_geofence`: Provide a scenario where an initial candidate is inserted cleanly, but a second candidate would cause the total distance to exceed 1.3x the *original* seed distance. Ensure the second candidate is rejected due to geofence drift limits.
7. `test_build_bundles_profit_margin_calculation`: Assert that `metrics["margin_eur"]` is calculated correctly based on aggregated revenue minus `total_distance * DEFAULT_BASE_COST_PER_KM`, and that bundles are sorted by this value descending.
8. `test_build_bundles_compatibility_rejection`: Provide a seed with `temp_regime="ambient"` and a candidate with `temp_regime="frozen"`. Assert `build_bundles` does NOT put them in the same bundle.
</action>
<acceptance_criteria>
- `services/matching-engine/tests/test_bundler.py` exists
- `pytest services/matching-engine/tests/test_bundler.py` exits 0
</acceptance_criteria>
</task>

## Verification
- Verify `pytest services/matching-engine/tests/test_bundler.py` passes all tests.
- Verify `bundler.py` integrates seamlessly with `compatibility.py` and `insertion.py` without cyclic imports.

