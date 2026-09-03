# Phase 67: Interactive Fleet & Dispatch Map - Context

**Gathered:** 2026-09-03  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Interactive dispatcher tracking map (TELEM-04) rendering real-time vehicle telemetry, multi-stop corridor routes with leg progression, interactive popups with AETR tachograph (EC 561-2006) compliance gauges and direct load inspection actions, with graceful fallback for vehicles and loads lacking valid GPS fixes via a floating unlocated loads drawer.

Carrier EDI exchange engines (Phases 68–70) and durable outbox events (Phase 71) remain out of scope for this phase.
</domain>

<decisions>
## Implementation Decisions

### Map Placement & Dispatch Workspace Integration
- **D-01:** Integrated Tab & Split-Screen in `/dispatch`:
  - Add a dedicated **"Fleet Map"** view to the `/dispatch` workspace page alongside the existing "Loads" and "Shipments" tabs (`activeTab: 'loads' | 'shipments' | 'map'`).
  - On the "Loads" tab, introduce a **Split View toggle** (`Table + Map`), allowing dispatchers to view the tabular load queue alongside an interactive live map without switching contexts.
  - Un-gate the navigation item or ensure smooth cross-linking so dispatchers can immediately access the full-screen fleet map.
- **D-02:** Bi-directional Selection Synchronization:
  - Selecting or hovering a load row in the table centers the map viewport and highlights its corridor and assigned vehicle.
  - Clicking a vehicle marker or stop pin on the map highlights the load and provides a one-click action to open the slide-over `LoadBuilderDrawer`.

### Corridor Route Progression & Polyline Rendering
- **D-03:** Sequenced Multi-Stop Corridor Polylines:
  - Load corridors are built from the sequenced stops (`stopsCollection` linked by `props.load`, ordered by `sequence_index`).
  - Render Leaflet `Polyline` geometry linking sequenced stops and the vehicle's live coordinates.
- **D-04:** Dynamic Leg Status Styling & Stop Pins:
  - **Completed Legs:** Muted/solid subtle line for stops already departed or completed (`props.status === 'departed' | 'delivered'`).
  - **Active In-Transit Leg:** Vibrant dashed primary line (e.g. blue/indigo with pulsing or flowing animation) connecting the vehicle's live GPS fix to the upcoming destination stop.
  - **Upcoming Legs:** Dotted neutral line for future pending stops (`props.status === 'pending'`).
  - **Numbered Stop Pins:** Custom Leaflet DivIcons rendering numbered pins (1, 2, 3...) color-coded by stop type (`pickup` vs `delivery`) and stop state (`pending`, `arrived`, `departed`).

### Vehicle Markers, AETR Tachograph Badges & Interactive Popups
- **D-05:** Real-Time Vehicle Markers:
  - Custom vehicle DivIcon featuring a directional truck SVG, vehicle plate badge, and status-colored border (`emerald-500` for on-time/in-transit, `amber-500` for AETR warning/delayed, `rose-500` for AETR violation).
  - Updates in real-time when `load.location.updated` WebSocket events arrive or polling refreshes occur.
- **D-06:** Rich Interactive Leaflet Popups:
  - Clicking any vehicle marker opens a Leaflet popup featuring:
    - Vehicle plate, driver name, and current speed (`km/h`).
    - Integrated mini `TachographRing` visualizing continuous driving time against the 4.5h limit, remaining time to break, and compliance status badge (`AETR OK`, `Rest in Xm`, or `AETR VIOLATION`).
    - Assigned load reference, corridor summary (e.g. "Koper → Munich"), and ETA progression.
    - Prominent **"Inspect Load"** button that opens `LoadBuilderDrawer` for immediate stop reordering, status overrides, or document attachments.

### Missing GPS Handling & Unlocated Loads Roster
- **D-07:** Floating "Unlocated Loads" Drawer / Badge:
  - In the map viewport, render a floating pill badge showing the count of active/dispatched loads without live GPS fixes (e.g. `2 Loads Without GPS`).
  - Clicking the badge expands a slide-out drawer or bottom strip displaying the list of unlocated loads with assigned carrier/driver, origin/destination text, and direct "Inspect" action.
- **D-08:** Graceful Coordinate Fallbacks:
  - For stops or demo loads with named logistics cities (e.g. Koper, Zagreb, Munich, Vienna, Milan, Rotterdam) but no explicit coordinates, provide deterministic coordinate resolution from standard European logistics hubs.
  - Loads with completely missing location data are never dropped silently; they are flagged with `NO GPS FIX` status badges in the unlocated drawer.

### the agent's Discretion
- Exact split-view ratio on `/dispatch` (e.g. 50/50 split or 60/40 table/map).
- Map tile layer styling (OpenStreetMap default with dark mode tile filter or Carto Voyager).
- FitBounds animation smoothing when switching between selected loads.
- Polling refresh interval for fallback synchronization (default 30 seconds).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project & Requirements
- `.planning/PROJECT.md` — Core value, architecture constraints, and non-negotiables.
- `.planning/REQUIREMENTS.md` — TELEM-04 requirement specification.
- `.planning/ROADMAP.md` — Phase 67 goals and success criteria.

### Prior Phase Context
- `.planning/phases/64-logistics-core-records-load-builder/64-CONTEXT.md` — Load, stop, and shipment collection schemas (`collection_records`).
- `.planning/phases/65-credit-risk-semaphore-dispatch-guard/65-CONTEXT.md` — Load assignment guard, credit-risk semaphore, and dispatch modals.
- `.planning/phases/66-direct-telematics-tachograph-engine/66-CONTEXT.md` — Samsara/Geotab connectors, AETR tachograph compliance engine, and WebSocket broadcast events.

### Frontend Components & Maps
- `apps/workspaces/src/components/maps/LiveTrackingMap.tsx` — Existing base dynamic Leaflet map container and socket event listener.
- `apps/workspaces/src/components/maps/LoadMarker.tsx` — Current marker component to be upgraded with rich popups and AETR rings.
- `apps/workspaces/src/components/maps/MapSkeleton.tsx` — SSR fallback loader for dynamic Leaflet components.
- `apps/workspaces/src/components/projectPage/YardMapCanvas.tsx` — Example `FitBounds` helper and custom `L.divIcon` implementations.
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx` — `TachographRing` component and AETR status badge styling.
- `apps/workspaces/src/app/(routes)/dispatch/page.tsx` — Main dispatch workspace with tabs, load table, and `LoadBuilderDrawer`.
- `apps/workspaces/src/components/dispatch/LoadBuilderDrawer.tsx` — Load drawer opened from map popups.

### Telematics & APIs
- `apps/workspaces/src/lib/api/fleet.api.ts` — `TelematicsVehicle`, `DriverCompliance`, and `TelematicsSnapshot` types.
- `apps/workspaces/src/lib/hooks/useFleet.ts` — `useTelematics` and `useDriversCompliance` hooks.
- `apps/api/src/domains/fleet/telematics.service.ts` — Demo vehicle simulation, `DEMO_CORRIDORS`, and AETR limit calculations.
- `apps/api/src/workers/telematics.worker.ts` — `load.location.updated` and `stop.status.updated` socket broadcast events.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `MapContainer` and `TileLayer` dynamically imported with `{ ssr: false, loading: () => <MapSkeleton /> }` in `LiveTrackingMap.tsx`.
- `TachographRing` in `FleetTelematicsBlock.tsx`: SVG tachograph circular gauge with continuous driving arc, remaining time, and warning/violation colors.
- `useSocketEvent<ActiveLoadLocation>('load.location.updated', ...)`: Real-time listener for incoming vehicle coordinates.
- `useRecords(loadsCollection?.id)` and `useRecords(stopsCollection?.id)`: React Query hooks managing collection records in `/dispatch`.
- `DEMO_CORRIDORS`: Preset coordinates for European transport routes (Koper, Munich, Ljubljana, Vienna, Zagreb, Milan, Rotterdam, etc.) in `telematics.service.ts`.

### Established Patterns
- Next.js dynamic loading with `ssr: false` for all Leaflet map components to avoid SSR `window` errors.
- Custom styled markers via `L.divIcon` with Tailwind CSS classes.
- Real-time updates via Socket.io rooms keyed to `company:${companyId}`.
- Collection record props stored as JSONB with lifecycle statuses (`draft`, `assigned`, `dispatched`, `in_transit`, `delivered`).

### Integration Points
- `apps/workspaces/src/app/(routes)/dispatch/page.tsx`: Integrate Map tab, split-screen toggle, and selection state.
- `apps/workspaces/src/components/maps/LiveTrackingMap.tsx`: Enhance to support full corridor rendering, sequenced stops, and unlocated loads drawer.
- `apps/workspaces/src/components/maps/LoadMarker.tsx`: Upgrade to render vehicle icons and rich popups with mini tachograph gauges.

</code_context>

<specifics>
## Specific Ideas

- Clicking "Inspect Load" inside a map vehicle popup should seamlessly open the `LoadBuilderDrawer` for that load without changing the current map view.
- When in Split View on `/dispatch`, selecting a row in the loads table should auto-pan the map to that vehicle and highlight its active corridor.
- Numbered stop pins (1..N) along the corridor should clearly differentiate between pickup (e.g. green circle with up arrow) and delivery (e.g. blue circle with down arrow).
- The floating "Unlocated Loads" drawer should list loads that are in `assigned` or `dispatched` state but lack GPS fixes, giving the dispatcher clear visibility into blind spots.

</specifics>

<deferred>
## Deferred Ideas

- EDI 204 Load Tender generation and EDI 990 Response processing — Phase 68 (EDI-01, EDI-02).
- EDI 214 Shipment Status message ingestion and serialization — Phase 69 (EDI-03).
- EDI 210 Freight Invoicing generation — Phase 70 (EDI-04).
- Dispatch outbox events and workflow notifications — Phase 71 (DISPATCH-04, EXEC-01).

</deferred>

---

*Phase: 67-interactive-fleet-dispatch-map*  
*Context gathered: 2026-09-03*