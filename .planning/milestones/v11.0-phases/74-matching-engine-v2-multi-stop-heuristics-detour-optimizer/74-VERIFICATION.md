---
phase: 74
slug: matching-engine-v2-multi-stop-heuristics-detour-optimizer
status: passed
score: 2/2
created: 2026-09-05
---

# Phase 74: Matching Engine v2 Multi-Stop Heuristics & Detour Optimizer — Verification Report

**Phase Goal:** Upgrade the Python matching-engine microservice with multi-stop detour calculations, marginal operating costs (€/km), and cargo compatibility constraints.  
**Requirements:** LTL-03, LTL-04  
**Verification Date:** 2026-09-05  
**Status:** PASSED (Score: 2/2)

---

## 1. Executive Summary

Phase 74 delivers Matching Engine v2 for the Vectra platform, introducing multi-stop detour route insertion heuristics, marginal linehaul operating costs, and stringent international cargo compatibility validation. Host routes with sequenced stops and intermediate transit legs are evaluated for partial shipment pickup and dropoff insertion across all candidate leg index pairs $(i, j)$ ($0 \le i \le j \le N-2$). The algorithm identifies the optimal pair minimizing added detour distance while strictly guaranteeing that 3D capacity feasibility (weight, pallets, volume) holds across every transit leg in the onboard span $[i, j]$.

In addition, Phase 74 implements comprehensive cargo compatibility checks based on trailer equipment capabilities, active temperature regimes (ambient, refrigerated, frozen), ADR 7.5.2 dangerous goods mixed-loading segregation matrices, and ADR 7.5.4 food-grade contamination isolation.

All automated test suites execute with 100% pass rates:
- **Node.js API Domain Tests:** 31/31 tests passed across 11 suites (`cargo_compatibility_074.test.ts`, `capacity.test.ts`, `gazetteer.test.ts`, `ltl.service.test.ts`).
- **Python Matching Engine Tests:** 29/29 tests passed across 4 test suites (`test_compatibility.py`, `test_cost.py`, `test_insertion.py`, `test_ltl.py`).
- **TypeScript Typecheck:** Clean compilation across `apps/api` via `npx tsc --noEmit` (0 errors).

---

## 2. Requirement Traceability Matrix

| Requirement ID | Description | Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| **LTL-03** | Matching Engine v2 calculates detour distance, added travel time, and marginal operating cost (€/km) for partial shipment insertions along active corridor routes. | **VERIFIED** | • `services/matching-engine/core/cost.py`: Implements `calculate_detour_metrics` with European linehaul cost constants: base rate €1.20/km (fuel, tolls, wage, wear), active reefer surcharge +€0.10/km, added stop handling time (30 min per stop, 60 min total), and custom rate override support.<br>• `services/matching-engine/core/insertion.py`: Implements `find_optimal_insertion` evaluating all $(i, j)$ candidate stop pairs along multi-stop host routes, enforcing onboard leg 3D capacity feasibility, and minimizing detour km within `max_detour_pct`.<br>• `services/matching-engine/core/ltl.py`: Computes bottleneck spare capacity, net margin (€), and 0–100 match score.<br>• `apps/api/src/domains/ltl/ltl.repository.ts`: Persists `pickup_stop_idx`, `dropoff_stop_idx`, `detour_cost_eur`, `spare_after_kg`, `spare_after_pallets`, and `spare_after_volume_m3` in `ltl_suggestions`.<br>• Automated tests: 6 tests in `test_cost.py`, 6 tests in `test_insertion.py`, and 10 tests in `ltl.service.test.ts`. |
| **LTL-04** | System enforces cargo compatibility rules: temperature control regimes (ambient, refrigerated, frozen) and ADR/hazmat segregation classes. | **VERIFIED** | • Database migration `074_cargo_compatibility.sql`: Expands `Shipments` schema with `temp_regime`, `temp_min_c`, `temp_max_c`, `adr_class`, and `is_food_grade`; expands `Loads` schema with `equipment_type`, `adr_certified`, `current_temp_regime`, and `temp_setpoint_c`; updates `seed_logistics_collections()` trigger.<br>• `services/matching-engine/core/compatibility.py`: Enforces trailer capability vs cargo regime (rejects refrigerated/frozen on curtainsiders/dry vans), single-temp reefer thermostat conflict isolation (no chilled + frozen co-loading), ADR vehicle certification requirement, ADR 7.5.2 mixed-loading isolation (Class 1 explosives isolated from Classes 2–9; Class 5 oxidizers isolated from flammables), and ADR 7.5.4 food-grade vs Class 6 toxic substances segregation.<br>• `apps/api/src/domains/ltl/ltl.service.ts`: Extracts compatibility fields from candidate partials and host loads, forwarding them to `/ltl-match`.<br>• Automated tests: 5 tests in `cargo_compatibility_074.test.ts`, 12 tests in `test_compatibility.py`, and 3 integration tests in `ltl.service.test.ts`. |

---

## 3. Codebase Must-Haves Audit

### 1. `database/migrations/074_cargo_compatibility.sql`
- **Idempotency:** Safe updates to `data_collections` schemas and `seed_logistics_collections()` trigger function; `ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS` for all 6 new columns.
- **Shipments Compatibility Schema:** Declares `temp_regime` (ambient, refrigerated, frozen), `temp_min_c`, `temp_max_c`, `adr_class` (none, classes 1–9), and `is_food_grade`.
- **Loads Trailer Capabilities Schema:** Declares `equipment_type` (ambient_curtainsider, reefer_single, reefer_multi, dry_van), `adr_certified`, `current_temp_regime`, and `temp_setpoint_c`.
- **Suggestions Table Expansion:** Added `pickup_stop_idx`, `dropoff_stop_idx`, `detour_cost_eur`, `spare_after_kg`, `spare_after_pallets`, and `spare_after_volume_m3`.

### 2. `services/matching-engine/core/compatibility.py`
- **ADR Segregation Matrix:** `PROHIBITED_ADR_PAIRS` and `is_adr_pair_prohibited` enforce international dangerous goods mixed loading rules (ADR 7.5.2).
- **ADR Certification Gate:** Rejects hazmat cargo when `adr_certified` is false.
- **Food-Grade Protection:** Rejects co-loading of Class 6 toxic substances with food-grade goods (ADR 7.5.4).
- **Thermal Regime Verification:** Rejects chilled/frozen cargo on non-refrigerated equipment; isolates chilled and frozen goods on single-compartment reefers (`reefer_single`).

### 3. `services/matching-engine/core/cost.py`
- **Marginal Cost Constants:** `DEFAULT_BASE_COST_PER_KM = 1.20` (€/km for fuel, tolls, driver wage, wear); `DEFAULT_REEFER_SURCHARGE_KM = 0.10` (€/km cooling surcharge).
- **Added Travel Time:** Evaluates driving time at 70 km/h average + 30 minutes handling per stop (60 minutes total for pickup + dropoff).
- **Detour Metrics Function:** `calculate_detour_metrics` returns detour percentage, marginal cost (€), added travel time (min), and effective cost rate (€/km).

### 4. `services/matching-engine/core/insertion.py`
- **Multi-Stop Insertion Algorithm:** `find_optimal_insertion` iterates over all $(i, j)$ pairs for $0 \le i \le j \le N-2$.
- **Intermediate Capacity Pruning:** Validates that weight, pallet, and volume constraints are satisfied across all intermediate onboard transit legs in $[i, j]$.
- **Detour Geometry:** Calculates accurate highway network detour additions $\Delta d$ for both single-leg ($i = j$) and multi-leg ($i < j$) insertions.
- **Detour Percentage Cap:** Filters out proposals exceeding `max_detour_pct`.

### 5. `services/matching-engine/core/ltl.py`
- **Orchestration Integration:** Integrates `check_cargo_compatibility`, `calculate_detour_metrics`, and `find_optimal_insertion`.
- **Backward Compatibility:** Seamlessly normalizes 2-stop legacy point-to-point routes without explicit stops or legs.
- **Bottleneck Spare Capacity:** Tracks remaining capacity across the onboard transit span $[i, j]$ for `spare_after_kg`, `spare_after_pallets`, and `spare_after_volume_m3`.
- **Ranking & Scoring:** Sorts suggestions by net margin (`margin_eur` desc) with 0–100 match scoring.

### 6. `services/matching-engine/main.py`
- **Pydantic Contracts:** Defines `RouteStop`, `RouteLeg`, `LtlRoute`, `LtlPartial`, `LtlSuggestion`, and `LtlMatchRequest`.
- **FastAPI Endpoints:** Exposes `POST /ltl-match` delegating to `match_partials` with optional `max_detour_pct` and `cost_per_km` parameters, while maintaining `/ping`, `/match`, and `/batch-match`.

### 7. `apps/api/src/domains/ltl/ltl.types.ts`
- **Type Definitions:** Exports `TemperatureRegime`, `AdrClass`, `EquipmentType`, `EnginePoint`, `EngineRouteStop`, and `EngineRouteLeg`.
- **Enriched Interfaces:** Enriches `EngineRoute`, `EnginePartial`, `EngineSuggestion`, and `CandidatePoolCacheEntry` to mirror matching engine contracts.

### 8. `apps/api/src/domains/ltl/ltl.service.ts`
- **Partial Extraction:** `extractCandidatePartials` extracts temperature regime, temperature range, ADR class, and food-grade flag from `Shipments` collection records.
- **Route Extraction:** `extractCandidateRoutes` resolves equipment type, ADR certification, current temperature regime, sequenced stops, and leg-by-leg spare capacities.
- **Scan Pipeline:** `scan()` coordinates cached/live candidate pools, invokes `POST /ltl-match`, persists suggestions with multi-stop indices and detour costs, and broadcasts live WebSocket events (`ltl:suggestion`).

### 9. `apps/api/src/domains/ltl/ltl.repository.ts`
- **Model Expansion:** Enriches `LtlSuggestion` interface and `numSuggestion` parser with `pickup_stop_idx`, `dropoff_stop_idx`, `detour_cost_eur`, `spare_after_kg`, `spare_after_pallets`, and `spare_after_volume_m3`.
- **Persistence:** Updates `upsertSuggestion` to insert and return all multi-stop and remaining capacity attributes.

---

## 4. Automated Test Verification Results

### 4.1 Node.js API Domain Tests
**Command:**
```powershell
cd apps/api
node --require ts-node/register --test \
  src/domains/records/cargo_compatibility_074.test.ts \
  src/domains/ltl/capacity.test.ts \
  src/domains/ltl/gazetteer.test.ts \
  src/domains/ltl/ltl.service.test.ts
```

**Output:**
```text
▶ Multi-Dimensional Capacity Calculator & Leg Simulator
  ▶ resolveVehicleCapacity
    ✔ resolves standard vehicle presets: semi-trailer, rigid 18t, van 3.5t (1.616ms)
    ✔ respects custom manual capacity overrides (0.21ms)
  ✔ resolveVehicleCapacity (2.6086ms)
  ▶ deriveVolumeM3
    ✔ returns explicit volume rounded to 1 decimal place (0.3209ms)
    ✔ derives volume from EUR pallet count (1 EUR pallet = 2.4 m3) (0.1611ms)
    ✔ derives volume from cargo density fallback (1,000 kg ≈ 3.5 m3) (0.1295ms)
    ✔ returns 0 when no volumetric or cargo information is provided (0.137ms)
  ✔ deriveVolumeM3 (1.0509ms)
  ▶ simulateRouteLegCapacity
    ✔ simulates 4-stop route correctly computing onboard cargo, remaining capacity, and bottleneck spare (0.6743ms)
    ✔ detects intermediate overload when intermediate pickup pushes trailer over capacity even if final leg is empty (0.3347ms)
    ✔ inherits cargo metrics from linked shipment when stop metrics are not explicitly specified (0.2828ms)
  ✔ simulateRouteLegCapacity (1.5564ms)
✔ Multi-Dimensional Capacity Calculator & Leg Simulator (5.9068ms)
▶ European Logistics Gazetteer
  ✔ contains at least 30 European freight hubs and ports (0.9685ms)
  ✔ normalizes location strings by stripping diacritics, punctuation, and extra whitespace (0.3398ms)
  ✔ resolves standard European hubs with exact coordinates (3.6426ms)
  ✔ normalizes diacritics and foreign city names to resolve coordinates (0.3788ms)
  ✔ resolves key port and intermodal aliases to the correct hubs (0.3586ms)
  ✔ returns status unresolved and (0,0) coordinates for unknown addresses (0.9592ms)
  ✔ caches resolved results in memory so repeated calls do not re-evaluate (0.1783ms)
✔ European Logistics Gazetteer (7.7725ms)
▶ LTL Service Integration Tests
  ▶ extractCandidatePartials
    ✔ extracts eligible draft partials and excludes assigned, force_ftl, and overweight/over-pallet shipments (1.1528ms)
    ✔ resolves coordinates from gazetteer if coordinates missing in props (2.2173ms)
    ✔ extracts temperature regime, ADR class, and food-grade flag (0.2863ms)
  ✔ extractCandidatePartials (4.2735ms)
  ▶ extractCandidateRoutes
    ✔ extracts valid routes with >= 2 stops and bottleneck spare capacity (0.9306ms)
    ✔ excludes loads with < 2 stops or overloaded legs (0.3239ms)
    ✔ extracts sequenced stops, leg capacities, equipment type, and ADR certification (0.3184ms)
  ✔ extractCandidateRoutes (1.7597ms)
  ▶ Candidate Pool Cache & Invalidation
    ✔ invalidateCandidatePool marks cached entry as dirty (0.264ms)
    ✔ onRecordMutation marks suggestions as stale and emits ltl:updated when shipment is assigned (0.351ms)
    ✔ onRecordMutation marks suggestions as stale and emits ltl:updated when load departs (in_transit) (0.2167ms)
  ✔ Candidate Pool Cache & Invalidation (0.9858ms)
  ▶ scan flow with matching engine v2
    ✔ passes multi-stop and compatibility fields to matching engine and persists insertion indexes (16.879ms)
  ✔ scan flow with matching engine v2 (17.0037ms)
✔ LTL Service Integration Tests (24.4977ms)
▶ Migration 074 Cargo Compatibility & Multi-Stop Schema
  ✔ migration file 074_cargo_compatibility.sql exists (0.5723ms)
  ✔ declares all required cargo compatibility fields for Shipments schema (0.2951ms)
  ✔ declares all equipment and temperature fields for Loads schema (0.2341ms)
  ✔ updates seed_logistics_collections trigger function with expanded compatibility schemas (0.2298ms)
  ✔ alters ltl_suggestions with multi-stop insertion and capacity columns (0.2335ms)
✔ Migration 074 Cargo Compatibility & Multi-Stop Schema (2.3685ms)
ℹ tests 31
ℹ suites 11
ℹ pass 31
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

### 4.2 Python Matching Engine Unit Tests
**Command:**
```powershell
cd services/matching-engine
python -m unittest discover -s tests -p "test_*.py"
```

**Output:**
```text
.............................
----------------------------------------------------------------------
Ran 29 tests in 0.001s

OK
```

Breakdown:
- `test_compatibility.py`: 12 tests passed (temperature controls, single/multi reefer, ADR classes, food-grade rules)
- `test_cost.py`: 6 tests passed (marginal costs, reefer surcharges, custom rates, stop handling time)
- `test_insertion.py`: 6 tests passed (optimal $(i, j)$ leg selection, onboard intermediate overload pruning, max detour cutoff)
- `test_ltl.py`: 5 tests passed (3D capacity fit/rejection, backward compatibility with legacy 2-stop routes)

### 4.3 TypeScript Strict Typecheck
**Command:**
```powershell
cd apps/api
npx tsc --noEmit
```
**Output:** Clean exit code 0, zero errors.

---

## 5. Security & Threat Mitigations (ASVS Level 1)

| Threat ID | Threat Description | Mitigation in Implementation | Status |
| :--- | :--- | :--- | :--- |
| **T-74-01** | Malicious or malformed migration SQL corrupting schema definitions | Migration `074_cargo_compatibility.sql` uses idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` and updates existing collections by exact JSON structure. Verified by automated tests. | **MITIGATED** |
| **T-74-02** | Injection / type mismatch in matching engine communication payload | Pydantic data schemas in `main.py` validate types, bounds, and structures. API domain uses TypeScript strict contracts. | **MITIGATED** |
| **T-74-03** | Incompatible hazmat co-loading causing regulatory violation or physical risk | ADR 7.5.2 segregation matrix and ADR 7.5.4 food-grade checks reject non-compliant pairings deterministically before route evaluation. | **MITIGATED** |
| **T-74-04** | Route overloading causing axle / gross vehicle weight limit violations | Multi-stop insertion evaluates remaining capacity across *every* individual transit leg in the onboard span $[i, j]$, rejecting any insertion exceeding limits. | **MITIGATED** |

---

## 6. Conclusion

Phase 74 has achieved all defined objectives:
- Multi-stop insertion heuristics evaluate optimal leg pairs and prune intermediate overloads.
- Marginal operating costs (€/km base + reefer surcharge + added handling time) provide accurate economic gating.
- Cargo compatibility matrices enforce temperature control and ADR/hazmat segregation.
- Database schemas, API candidate extraction, repository persistence, and matching engine endpoints are fully operational and verified by 60 automated tests.

**Phase Score: 2/2 Requirements Satisfied.**
