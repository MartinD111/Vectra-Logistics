# Phase 73: Logistics Collection Bridge & Multi-Dimensional Capacity - Context

**Gathered:** 2026-09-05
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 73 bridges real operational logistics data (`Shipments`, `Loads`, and `Stops` stored in `collection_records`) into the LTL domain (`apps/api/src/domains/ltl`), replacing hardcoded `DEMO_ROUTES` and `DEMO_PARTIALS`. It establishes a multi-dimensional truck capacity model (weight in kg up to 24,000kg, EUR pallet slots up to 33, and volume in m³ up to 90m³) evaluated stop-by-stop across route legs, and introduces event-driven cache invalidation to keep candidate pools fresh in real time.

</domain>

<decisions>
## Implementation Decisions

### Coordinate & Geocoding Resolution
- **D-01:** Persist explicit coordinates (`origin_lat`, `origin_lng`, `dest_lat`, `dest_lng`) directly in `collection_records.props` on Shipments, and `lat`, `lng` on Stops. The database migration will expand `Shipments` and `Stops` collection schemas to declare these fields.
- **D-02:** Geocoding engine uses an offline European Freight Gazetteer (instant zero-latency coordinates for major logistics hubs: Koper, Ljubljana, Maribor, Munich, Vienna, Zagreb, Milan, Graz, Salzburg, Verona, Budapest, Frankfurt, Rotterdam, etc.) with Nominatim/OpenStreetMap fallback for street-level addresses.
- **D-03:** If coordinates cannot be resolved, flag the record with `coordinates_status: 'unresolved'`, exclude it from matching engine scans, and display an amber "Unlocated" badge in the dispatch UI.

### Multi-Dimensional Capacity Model
- **D-04:** Support 3 core capacity dimensions: Payload Weight ($kg$, default max 24,000kg), EUR Pallet Slots (standard 33), and Cubic Volume ($m^3$, default max $90m^3$).
- **D-05:** Vehicle capacity defaults to standard EU semi-trailer (24,000 kg, 33 pallets, 90 m³), with configurable vehicle presets for Rigid 18t (10,000 kg / 18 pallets / 45 m³) and Van 3.5t (1,200 kg / 4 pallets / 14 m³) selectable in Loads props.
- **D-06:** Spare capacity along a multi-stop route is calculated using Step-by-Step Route Leg Simulation (delta tracking). The system simulates the sequence of pickups and dropoffs along the stops; peak onboard cargo on any transit leg determines spare capacity: `spare_capacity = min(remaining capacity across all legs)`.
- **D-07:** Volume ($m^3$) is intelligent and volumetric: if `volume_m3` is explicitly entered, use it; otherwise auto-derive from pallets (1 EUR pallet = 2.4 m³) or density fallback (1,000 kg = 3.5 m³), with manual override capability in the UI.

### Unassigned Partial Candidate Filtering
- **D-08:** A Shipment qualifies as an LTL candidate if `status == 'draft'`, its `load` relation is null/unassigned, and cargo is partial-sized (weight < 20,000 kg and pallets <= 24). Dispatchers can also set a `force_ftl: true` flag on shipments to exclude dedicated full truckloads.
- **D-09:** A Load qualifies as a candidate host route for LTL insertions if it is in `draft`, `assigned`, or `dispatched` status, has at least 2 sequenced stops with valid coordinates, and has positive spare capacity (`spare_weight >= 500kg`, `spare_pallets >= 1`, `spare_volume >= 2m³`).
- **D-10:** Shipment offered revenue rate (€) reads from `offered_rate_eur` on the Shipment props; if omitted, falls back to the client's `default_rate_eur` from CRM, or an estimated €1.60/km distance calculation.

### Real-Time Invalidation & Cache Lifecycle
- **D-11:** Candidate pools use event-driven bus invalidation: listening to `records.record.created`, `records.record.updated`, `records.record.deleted` events for Shipments, Loads, and Stops collections. Invalidation flags the company cache as dirty and emits a debounced `ltl:pool_invalidated` WebSocket event to `company:${companyId}`.
- **D-12:** When a shipment is assigned to a load or a load departs/completes, existing pending suggestions for that shipment or load are automatically marked as `stale` / `invalidated` in `ltl_suggestions`, and an `ltl:updated` socket event is broadcast to clear them from dispatch views.

### Claude's Discretion
- In-memory/Redis TTL caching structure for candidate route extraction to ensure sub-50ms performance.
- Gazetteer coordinate data dictionary structure and exact European postal-code/city alias normalization logic.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Logistics Core & Dispatching
- `database/migrations/062_logistics_core_lifecycle.sql` — Schema definition for Shipments, Loads, and Stops collections.
- `apps/api/src/domains/records/records.repository.ts` — Collection records persistence, queries, and event emission.
- `apps/api/src/domains/ltl/ltl.service.ts` — Current LTL matching orchestration layer and engine client.
- `apps/api/src/domains/ltl/ltl.repository.ts` — Persistence for `partial_loads` and `ltl_suggestions`.
- `services/matching-engine/core/ltl.py` — Python matching engine detour calculation and insertion scoring.
- `docs/DISPATCH-PLAYBOOK.md` — Operational dispatcher rules, credit risk, and stop sequencing.
- `.planning/REQUIREMENTS.md` — Active v11.0 milestone requirements (LTL-01, LTL-02).
- `.planning/ROADMAP.md` — Phase 73 scope, dependencies, and success criteria.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/domains/records/records.repository.ts`: Provides `listRecords`, `findRecord`, `createRecord`, `updateRecord` with durable event emission.
- `apps/api/src/core/realtime/bus.ts`: `emitToRoom` for live WebSocket broadcasting to company rooms (`company:${companyId}`).
- `apps/api/src/core/events/activityLog.ts`: `recordEvent` for auditing LTL scans, candidate extractions, and suggestion actions.
- `apps/workspaces/src/components/maps/tracking.utils.ts`: `filterUnlocatedLoads` utility for identifying unlocated freight.

### Established Patterns
- DDD domain organization in `apps/api/src/domains/[domain]/`: controller, service, repository, routes.
- Schema expansion via idempotent SQL migrations in `database/migrations/NNN_*.sql`.
- REST API endpoints authenticated via JWT and scoped by `companyId`.
- Real-time updates pushed over Socket.io and cached via TanStack React Query on frontend.

### Integration Points
- `apps/api/src/domains/ltl/ltl.service.ts`: Replace `DEMO_ROUTES` and `DEMO_PARTIALS` with live queries against `recordsRepository` for collections 'Shipments', 'Loads', 'Stops'.
- `apps/api/src/domains/records/records.routes.ts` / events: Hook into record creation/update to emit candidate pool invalidation.
- `database/migrations/073_ltl_collection_bridge.sql`: Expand collection schemas to include coordinates, volumetric dimensions, vehicle presets, and offered rates.

</code_context>

<specifics>
## Specific Ideas

- Standard EU semi-trailer defaults: 24,000 kg weight, 33 EUR-pallets (1.2m x 0.8m), 90 m³ cubic volume.
- Volumetric default conversion: 1 EUR pallet ≈ 2.4 m³ (assuming standard 2.5m internal cargo height allowance).
- Step-by-step route leg delta tracking prevents intermediate trailer overloading on multi-stop consolidation routes.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within Phase 73 scope. Algorithmic multi-stop TSP-TW and cargo compatibility (temperature regimes, ADR) are scheduled for Phase 74; freight bundling heuristics are scheduled for Phase 75.

</deferred>

---

*Phase: 73-logistics-collection-bridge-multi-dimensional-capacity*
*Context gathered: 2026-09-05*
