# Phase 73 Plan 02 Summary: Multi-Dimensional Capacity Calculator & Matching Engine v2 Capacity

## Implementation Overview

Successfully executed all tasks in Plan 73-02 covering requirement **LTL-02**:
1. **Multi-Dimensional Capacity Calculator & Leg Simulator (`apps/api/src/domains/ltl/capacity.ts`)**:
   - Implemented `VehicleCapacityLimits`, `StopCargoDelta`, `RouteLegCapacity`, and `RouteLegSimulation` interfaces.
   - Defined `VEHICLE_PRESETS`:
     - `semi_trailer_24t`: 24,000 kg payload, 33 EUR pallets, 90.0 m³ volume.
     - `rigid_18t`: 10,000 kg payload, 18 EUR pallets, 45.0 m³ volume.
     - `van_3_5t`: 1,200 kg payload, 4 EUR pallets, 14.0 m³ volume.
   - Implemented `resolveVehicleCapacity` to apply preset defaults with optional manual overrides.
   - Implemented `deriveVolumeM3` with 3-tier fallback logic: explicit `volume_m3`, EUR pallet conversion ($1\text{ EUR pallet} = 2.4\text{ m}^3$), cargo density fallback ($1,000\text{ kg} \approx 3.5\text{ m}^3$), and zero fallback.
   - Implemented `simulateRouteLegCapacity`:
     - Sequences stops chronologically.
     - Inherits weight/pallets/volume from linked shipments when omitted from stop properties.
     - Simulates cargo delta step-by-step (accumulating on pickup, reducing on delivery).
     - Records leg-by-leg onboard cargo and remaining capacity.
     - Identifies route bottleneck spare capacity as $\min(\text{remaining capacity across all transit legs})$.
     - Detects intermediate route leg overloads (`isOverloaded: true`, `hasOverload: true`).
2. **TypeScript Capacity Unit Tests (`apps/api/src/domains/ltl/capacity.test.ts`)**:
   - Tests preset resolution and custom manual overrides.
   - Tests volumetric derivation rules (explicit volume, pallet count conversion, density fallback, empty fallback).
   - Tests multi-stop route simulation with 4 stops (Pickup A, Pickup B, Delivery A, Delivery B), checking peak onboard values, leg-by-leg metrics, and bottleneck spare calculation.
   - Tests intermediate overload detection (e.g. intermediate pickup pushing vehicle beyond limits even if later delivered).
   - Tests cargo metrics inheritance from linked shipments.
   - 9/9 tests passed.
3. **Python Matching Engine 3D Capacity Gatekeeper (`services/matching-engine/core/ltl.py`)**:
   - Updated `match_partials` in `core/ltl.py` to evaluate:
     - Payload weight: $kg \le \text{spare\_kg}$.
     - Pallet spaces: $\text{pallets} \le \text{spare\_pallets}$.
     - Cubic volume: $\text{volume\_m3} \le \text{spare\_volume\_m3}$.
   - Added robust type conversions and numeric boundary safeguards against NaN/invalid inputs.
   - Output suggestion dictionary enriched with updated remaining spare metrics:
     - `spare_after_kg`
     - `spare_after_pallets`
     - `spare_after_volume_m3`
4. **Python Matching Engine Unit Tests (`services/matching-engine/tests/test_ltl.py`)**:
   - Test 1: Fits all 3 dimensions -> generates valid suggestion with score and margin.
   - Test 2: Rejects partial when weight exceeds `spare_kg`.
   - Test 3: Rejects partial when pallets exceed `spare_pallets` even if weight fits.
   - Test 4: Rejects partial when volume exceeds `spare_volume_m3` even if weight and pallets fit.
   - Test 5: Verifies accurate calculation of `spare_after_kg`, `spare_after_pallets`, and `spare_after_volume_m3`.
   - 5/5 tests passed in 0.001s.

## Verification Results

### TypeScript Unit Tests
```powershell
cd apps/api
node --require ts-node/register --test src/domains/ltl/capacity.test.ts
```
Output:
- `Multi-Dimensional Capacity Calculator & Leg Simulator`: 9 tests passed (2.8ms).

### Python Unit Tests
```powershell
cd services/matching-engine
python -m unittest discover -s tests -p "test_*.py"
```
Output:
- `TestLtl3DCapacity`: 5 tests passed (0.001s).
- All 5 test cases OK.
