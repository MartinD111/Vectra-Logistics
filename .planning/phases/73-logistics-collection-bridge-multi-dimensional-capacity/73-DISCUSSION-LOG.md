# Phase 73: Logistics Collection Bridge & Multi-Dimensional Capacity - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-05T15:50:00Z
**Phase:** 73-logistics-collection-bridge-multi-dimensional-capacity
**Areas discussed:** Coordinate & Geocoding Resolution, Multi-Dimensional Capacity Model, Unassigned Partial Candidate Filtering, Real-Time Invalidation & Cache Lifecycle

---

## Coordinate & Geocoding Resolution

| Option | Description | Selected |
|--------|-------------|----------|
| Persist explicit coordinates in collection_records.props | Expand Shipments schema with origin/destination lat/lng and Stops with lat/lng, auto-resolved on record save or address input | ✓ |
| Dynamic on-the-fly resolution with Redis cache | Keep text addresses in collection records, geocode during LTL scan and cache coordinates by normalized address | |
| Hybrid with dispatcher override | Auto-geocode and persist to props on save, but allow dispatchers to manually adjust pin/coordinates in Load Builder drawer | |

**User's choice:** Persist explicit coordinates in collection_records.props — Expand Shipments schema with origin/destination lat/lng and Stops with lat/lng, auto-resolved on record save or address input
**Notes:** Explicit coordinates allow fast querying and indexing.

| Option | Description | Selected |
|--------|-------------|----------|
| Offline European Freight Gazetteer + OSM Fallback | Instant zero-latency offline resolution for major European cities/ports (Koper, Munich, Vienna, etc.) with Nominatim/OSM fallback for street-level addresses | ✓ |
| Pure OSM/Nominatim Geocoding Service with DB Cache | Query external geocoding API for all locations, storing resolved coordinates in a persistent geocache table | |
| You decide (Claude's discretion) | Implement robust offline hub lookup with graceful fallback | |

**User's choice:** Offline European Freight Gazetteer + OSM Fallback
**Notes:** Provides zero-latency resolution for core European freight lanes without third-party rate limits.

| Option | Description | Selected |
|--------|-------------|----------|
| Flag unlocated and exclude from LTL candidate pool | Mark record with coordinates_status: 'unresolved', exclude from matching engine scans, and show an amber 'Unlocated' badge in dispatch UI | ✓ |
| Block creation/save until coordinates are confirmed | Reject save if neither gazetteer nor OSM can find coordinates | |
| Default to nearest national capital / regional hub with low confidence score | Fall back to default regional hub | |

**User's choice:** Flag unlocated and exclude from LTL candidate pool
**Notes:** Prevents crashing or distorting algorithm distances while alerting dispatchers.

---

## Multi-Dimensional Capacity Model

| Option | Description | Selected |
|--------|-------------|----------|
| Vehicle Type Presets with Standard Semi-Trailer Default | Default every load to standard EU semi-trailer (24,000 kg, 33 EUR pallets, 90 m³), with presets for Rigid 18t (10t/18pal/45m³) and Van 3.5t (1.2t/4pal/14m³) configurable in Loads props | ✓ |
| Fixed global constants | Hardcode 24,000 kg, 33 EUR pallets, and 90 m³ across the board for all loads | |
| Fully custom numeric inputs per Load | Dispatcher manually specifies max_weight_kg, max_pallets, max_volume_m3 on every load record | |

**User's choice:** Vehicle Type Presets with Standard Semi-Trailer Default
**Notes:** Balances standardized European fleet defaults with flexibility for rigid trucks and sprinters.

| Option | Description | Selected |
|--------|-------------|----------|
| Route Leg Simulation (Step-by-Step Delta Tracking) | Simulate load progression stop-by-stop along the sequence; calculate peak onboard cargo on every leg, ensuring spare capacity = min(remaining capacity across all legs) | ✓ |
| Flat Aggregate Sum | Conservatively sum all shipments currently assigned to the load, regardless of intermediate dropoff locations | |
| Origin/Destination Only | Check capacity only at initial pickup and final destination legs | |

**User's choice:** Route Leg Simulation (Step-by-Step Delta Tracking)
**Notes:** Critical for multi-stop LTL; prevents trailer overloading on intermediate transit segments.

| Option | Description | Selected |
|--------|-------------|----------|
| Intelligent Volumetric Derivation with Manual Override | If volume_m3 is entered, use it; otherwise auto-derive from pallets (1 EUR pallet = 2.4 m³) or weight density fallback, with manual override option in UI | ✓ |
| Strict Explicit Input | Make volume_m3 a required field on all shipments; unentered volume defaults to 0 and blocks consolidation | |
| You decide (Claude's discretion) | Implement standard industry volumetric conversions with graceful fallback | |

**User's choice:** Intelligent Volumetric Derivation with Manual Override
**Notes:** Eliminates friction when shippers supply only weight and pallet count.

---

## Unassigned Partial Candidate Filtering

| Option | Description | Selected |
|--------|-------------|----------|
| Status 'draft' with no load relation + LTL sizing threshold | Include all shipments where status = 'draft', load is empty, and cargo is partial-sized (< 20,000 kg and <= 24 pallets), with optional 'Force FTL' toggle to exclude dedicated full truckloads | ✓ |
| Explicit 'LTL Partial' Checkbox | Require dispatchers/shippers to explicitly mark a shipment as 'Eligible for LTL Consolidation' on creation | |
| Pure unassigned status only | Consider 100% of unassigned shipments regardless of size or weight | |

**User's choice:** Status 'draft' with no load relation + LTL sizing threshold
**Notes:** Automatically identifies viable partials without requiring tedious manual checkboxes.

| Option | Description | Selected |
|--------|-------------|----------|
| Pre-transit & en-route loads with spare capacity | Include loads in 'draft', 'assigned', and 'dispatched' statuses with valid stop coordinates and positive spare capacity (spare_weight >= 500kg, pallets >= 1, volume >= 2m³) | ✓ |
| Pre-dispatch only ('draft' & 'assigned') | Only allow consolidating loads before they are marked 'dispatched' or 'in_transit' | |
| All non-delivered loads | Include any load that has not yet completed its final delivery stop | |

**User's choice:** Pre-transit & en-route loads with spare capacity
**Notes:** Allows co-loading during planning as well as opportunistic pickups while trucks are en route.

| Option | Description | Selected |
|--------|-------------|----------|
| Shipment offered_rate_eur with CRM fallback | Add offered_rate_eur to Shipments schema; if blank, fall back to client's default_rate_eur or a €1.60/km distance estimate | ✓ |
| Strict client agreement rate | Only use the contracted client default_rate_eur from the CRM clients table | |
| You decide (Claude's discretion) | Provide flexible rate extraction with sensible fallback estimation | |

**User's choice:** Shipment offered_rate_eur with CRM fallback
**Notes:** Guarantees revenue valuation for every shipment candidate.

---

## Real-Time Invalidation & Cache Lifecycle

| Option | Description | Selected |
|--------|-------------|----------|
| Event-driven bus invalidation with debounced WebSocket broadcast | Listen to record mutation events; mark company candidate cache dirty, and emit 'ltl:pool_invalidated' over socket.io so dispatch UI refreshes candidate counts in real time | ✓ |
| Direct synchronous cache eviction in records service | When Shipments, Loads, or Stops are updated, immediately evict matching cache keys | |
| Manual scan & polling fallback | Invalidate only on explicit dispatcher scan button click or 30s background poll | |

**User's choice:** Event-driven bus invalidation with debounced WebSocket broadcast
**Notes:** Seamlessly keeps dispatchers in sync without heavy database polling.

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-Expire Stale Suggestions | Mark pending suggestions as 'stale' / 'invalidated' when their shipment is assigned or load departs, broadcasting 'ltl:updated' to remove them from dispatcher queues | ✓ |
| Hard Delete Invalid Suggestions | Delete stale suggestions from the database immediately when underlying records change | |
| Passive Overwrite on Next Scan | Retain suggestions until the next explicit scan cleans them up | |

**User's choice:** Auto-Expire Stale Suggestions
**Notes:** Cleans up obsolete suggestions while keeping an audit trail.

---

## Claude's Discretion

- In-memory/Redis TTL caching structure for candidate route extraction to ensure sub-50ms performance.
- Gazetteer coordinate data dictionary structure and exact European postal-code/city alias normalization logic.

## Deferred Ideas

- None — discussion stayed within Phase 73 scope.
