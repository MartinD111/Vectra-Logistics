# Phase 73 Plan 03 Summary: Logistics Collection Bridge, Invalidation & Dispatch UI Enablers

## Implementation Overview

Successfully executed all tasks in Plan 73-03, covering requirements **LTL-01** and **LTL-02**:

1. **LTL Engine Types & Repository Lifecycle Expansion (`apps/api/src/domains/ltl/ltl.types.ts`, `apps/api/src/domains/ltl/ltl.repository.ts`)**:
   - Created `EnginePoint`, `EngineRoute`, `EnginePartial`, `EngineSuggestion`, and `CandidatePoolCacheEntry` type interfaces.
   - Expanded `LtlSuggestion` interface in repository to include `shipment_id` and `load_id` foreign references and `'stale'` status.
   - Updated `upsertSuggestion` to support either `shipment_id` or `partial_load_id`, enforcing at-most-one active suggested state per candidate.
   - Added `setSuggestionsStatusByShipment` and `setSuggestionsStatusByLoad` to update suggestion status (e.g. to `'stale'`).

2. **Collection Record Bridge & Demo Elimination (`apps/api/src/domains/ltl/ltl.service.ts`)**:
   - Completely eliminated hardcoded `DEMO_ROUTES` and `DEMO_PARTIALS` constants.
   - Implemented `extractCandidatePartials`:
     - Queries `Shipments` collection records.
     - Enforces business eligibility filters: `status === 'draft'`, unassigned (`!p.load`), `p.force_ftl !== true`, $0 < \text{weight} < 20,000\text{ kg}$, and $\text{pallets} \le 24$.
     - Resolves missing coordinates through offline European Freight Gazetteer lookup. If still unresolved, flags record `coordinates_status = 'unresolved'` and excludes from candidate pool.
     - Computes volumetric metric via `deriveVolumeM3` and offered rate (or distance-derived baseline).
   - Implemented `extractCandidateRoutes`:
     - Queries `Loads`, `Stops`, and `Shipments` collection records.
     - Filters loads with status `draft`, `assigned`, or `dispatched` and $\ge 2$ sequenced stops.
     - Verifies and resolves stop coordinates.
     - Simulates multi-stop leg capacity with `simulateRouteLegCapacity`.
     - Excludes loads with any leg overload or bottleneck spare capacity $< 500\text{ kg}$, $< 1\text{ pallet}$, or $< 2.0\text{ m}^3$.
   - Updated `scan`:
     - Extracts candidates or reads cached pool.
     - Calls FastAPI matching engine `/ltl-match`.
     - Persists suggestions with `shipment_id` and `load_id`.
     - Pushes `ltl:suggestion` via real-time WebSocket room and logs `ltl.scan.suggested` activity event.

3. **Candidate Pool Caching & Event-Driven Invalidation (`apps/api/src/domains/ltl/ltl.service.ts`, `apps/api/src/domains/records/records.service.ts`, `apps/api/src/domains/records/records.repository.ts`)**:
   - Implemented `candidatePoolCache` with 60s TTL.
   - Added debounced `invalidateCandidatePool` emitting `ltl:pool_invalidated` WebSocket event.
   - Added `onRecordMutation` hook:
     - Automatically marks pending suggestions referencing assigned shipments or departed loads (`in_transit`, `delivered`, `completed`, `cancelled`) as `status = 'stale'` and broadcasts `ltl:updated`.
     - Triggers candidate pool invalidation for mutated `shipments`, `loads`, or `stops`.
   - Wired `onRecordMutation` into `createRecord`, `updateRecord`, and `deleteRecord` in `records.service.ts`.
   - Added `deleteRecord` to `records.repository.ts` and `records.service.ts`.

4. **Integration Test Suite (`apps/api/src/domains/ltl/ltl.service.test.ts`)**:
   - Verified candidate partial extraction filters (excludes assigned, `force_ftl`, and overweight/over-pallet shipments).
   - Verified gazetteer coordinate resolution on unlocated shipments.
   - Verified candidate route extraction (excludes $< 2$ stops, overloaded legs, and insufficient bottleneck capacity).
   - Verified candidate pool cache dirtying on invalidation.
   - Verified suggestion auto-eviction (`stale`) and `ltl:updated` websocket emission on record mutations.
   - 7/7 tests passed.

5. **Dispatch UI Enhancements (`apps/workspaces/src/components/dispatch/LoadBuilderDrawer.tsx`, `apps/workspaces/src/components/dispatch/StopSequenceEditor.tsx`, `apps/workspaces/src/app/(routes)/dispatch/page.tsx`)**:
   - Added Vehicle Preset selector (`semi_trailer_24t`, `rigid_18t`, `van_3_5t`, `custom`) to `LoadBuilderDrawer.tsx`.
   - Added interactive 3D Capacity Gauges for Weight ($kg$), Pallets, and Derived Volume ($m^3$) with green ($\le 85\%$), amber ($> 85\%$), and red ($> 100\%$) progress indicators.
   - Persisted `vehicle_preset`, `max_weight_kg`, `max_pallets`, and `max_volume_m3` in `onSaveLoad` payload.
   - Added amber "Unlocated" badge next to unlocated stops and shipments in `LoadBuilderDrawer.tsx`, `StopSequenceEditor.tsx`, and `dispatch/page.tsx`.
   - Added `pallets` and `volume_m3` inputs to Quick Create Shipment form in `dispatch/page.tsx`.

## Verification Results

### Backend Integration & Domain Tests
```powershell
cd apps/api
node --require ts-node/register --test src/domains/ltl/capacity.test.ts src/domains/ltl/gazetteer.test.ts src/domains/ltl/ltl.service.test.ts
```
Output:
- `Multi-Dimensional Capacity Calculator & Leg Simulator`: 9 passed
- `European Logistics Gazetteer`: 7 passed
- `LTL Service Integration Tests`: 7 passed
- Total: 23 passed, 0 failed.

### Matching Engine Unit Tests
```powershell
cd services/matching-engine
python -m unittest discover tests
```
Output:
- 5 passed in 0.000s, OK.

### TypeScript Compilation
- `apps/api`: `tsc` clean build (exit code 0).
- `apps/workspaces`: `tsc` clean build across all dispatch components (`LoadBuilderDrawer.tsx`, `StopSequenceEditor.tsx`, `dispatch/page.tsx`).
