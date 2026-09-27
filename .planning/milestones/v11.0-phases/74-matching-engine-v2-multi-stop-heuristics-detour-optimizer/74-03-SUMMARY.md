# Phase 74 Plan 03 Summary: API Candidate Extraction & End-to-End Bridge Integration

## Implementation Overview

Successfully implemented and verified all tasks in Plan 74-03:

1. **Cargo Compatibility & Multi-Stop Extraction (`apps/api/src/domains/ltl/ltl.service.ts`)**:
   - Updated `extractCandidatePartials`:
     - Extracted temperature regime (`temp_regime`: `ambient` | `refrigerated` | `frozen`), temperature limits (`temp_min_c`, `temp_max_c`), ADR hazardous cargo class (`adr_class`), and food-grade compliance flag (`is_food_grade`).
     - Preserved all existing filtering rules (draft status, non-assigned, non-FTL, weight and pallet thresholds) and coordinate resolution via European gazetteer.
   - Updated `extractCandidateRoutes`:
     - Extracted trailer equipment type (`equipment_type`), ADR vehicle certification (`adr_certified`), and current temperature regime (`current_temp_regime`).
     - Mapped sequenced load stops to `EngineRouteStop[]` retaining stop IDs, sequence indices, stop types (`pickup`, `delivery`, `relay`), coordinates, and location names.
     - Mapped simulated route legs to `EngineRouteLeg[]` capturing leg-by-leg spare capacity (`spare_weight_kg`, `spare_pallets`, `spare_volume_m3`).
     - Aggregated co-loaded shipment ADR classes into `adr_classes` array and checked for food-grade cargo.
   - Updated `scan`:
     - Dispatches enriched candidate routes and partials to Python matching engine (`POST /ltl-match`).
     - Passes `pickup_stop_idx`, `dropoff_stop_idx`, `detour_cost_eur`, `spare_after_kg`, `spare_after_pallets`, and `spare_after_volume_m3` to `ltlRepository.upsertSuggestion`.
     - Preserved candidate pool caching (60s TTL), event-driven dirty marking on record mutations, and debounced WebSocket notifications.

2. **Multi-Stop Insertion & Detour Cost Persistence (`apps/api/src/domains/ltl/ltl.repository.ts`)**:
   - Expanded `LtlSuggestion` interface and numeric casting function `numSuggestion` with:
     - `pickup_stop_idx?: number | null`
     - `dropoff_stop_idx?: number | null`
     - `detour_cost_eur?: number | null`
     - `spare_after_kg?: number | null`
     - `spare_after_pallets?: number | null`
     - `spare_after_volume_m3?: number | null`
   - Updated `upsertSuggestion` SQL query and parameter array to insert and return all 6 new fields to/from `ltl_suggestions`.

3. **End-to-End Integration Tests (`apps/api/src/domains/ltl/ltl.service.test.ts`)**:
   - Added test verifying extraction of temperature regime, temperature bounds, ADR class, and food-grade flag for candidate partials.
   - Added test verifying extraction of sequenced stops, leg capacities, equipment type, and ADR certification for candidate routes.
   - Added test for `scan` flow verifying enriched payload transmission to `/ltl-match`, persistence of insertion indexes and detour costs, and real-time WebSocket suggestion broadcast.

## Verification Results

### API TypeScript Check
```powershell
cd apps/api
npx tsc --noEmit
```
Output:
- Clean exit code 0, 0 errors.

### API Integration Test Suite
```powershell
cd apps/api
node --require ts-node/register --test src/domains/records/cargo_compatibility_074.test.ts src/domains/ltl/capacity.test.ts src/domains/ltl/gazetteer.test.ts src/domains/ltl/ltl.service.test.ts
```
Output:
- `Multi-Dimensional Capacity Calculator & Leg Simulator`: 9 tests passed
- `European Logistics Gazetteer`: 7 tests passed
- `LTL Service Integration Tests`: 10 tests passed
- `Migration 074 Cargo Compatibility & Multi-Stop Schema`: 5 tests passed
- Total: 31 passed, 0 failed.

### Matching Engine Test Suite
```powershell
cd services/matching-engine
python -m pytest tests
```
Output:
- `test_compatibility.py`: 12 tests passed
- `test_cost.py`: 6 tests passed
- `test_insertion.py`: 6 tests passed
- `test_ltl.py`: 5 tests passed
- Total: 29 passed in 0.06s, 0 failed.
