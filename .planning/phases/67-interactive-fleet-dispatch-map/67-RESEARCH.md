# Phase 67: Interactive Fleet & Dispatch Map - Research

## Context and Goal
The goal of Phase 67 is to implement an interactive fleet and dispatch tracking map inside the Vectra workspace. It fulfills requirement `TELEM-04`:
- **TELEM-04**: Dispatcher can monitor fleet on an interactive Leaflet tracking map displaying active loads, GPS coordinates, corridor routes, ETA progression, and vehicle status markers.
- **Success Criteria 1**: Leaflet map renders real-time vehicle markers, current routes, and corridor progression with responsive popups.
- **Success Criteria 2**: Graceful fallback on missing GPS coordinates with clear status badges.

---

## Existing Code & Architecture Analysis

### 1. Leaflet Dynamic Loading & SSR Safety
- **`apps/workspaces/src/components/maps/LiveTrackingMap.tsx`**:
  - Dynamically imports `react-leaflet` components (`MapContainer`, `TileLayer`) with `{ ssr: false, loading: () => <MapSkeleton /> }` to prevent `window is not defined` errors during Next.js SSR.
  - Dynamically imports `'leaflet/dist/leaflet.css'`.
  - Uses `useSocketEvent<ActiveLoadLocation>('load.location.updated', ...)` for real-time WebSocket pings.
- **`apps/workspaces/src/components/projectPage/YardMapCanvas.tsx`**:
  - Demonstrates `FitBounds` component pattern using `useMap()` and `map.invalidateSize()` after a mount tick to ensure correct canvas sizing.
  - Demonstrates `L.divIcon` styling for custom interactive asset markers.
- **Architecture Requirement**:
  - All Leaflet-dependent components (`MapContainer`, `TileLayer`, `Marker`, `Polyline`, `Popup`) must only mount client-side.
  - Helper functions (filtering valid loads, calculating corridor segments, leg status resolution, fallback coordinate lookups) must be separated into a pure utility module (`tracking.utils.ts`) so they can be unit tested in Node.js without `window` runtime issues.

### 2. Dispatch Workspace Integration
- **`apps/workspaces/src/app/(routes)/dispatch/page.tsx`**:
  - Current state:
    - Tab switcher: `activeTab: 'loads' | 'shipments'`.
    - Data sources: `loads` (`useRecords(loadsCollection?.id)`), `shipments` (`useRecords(shipmentsCollection?.id)`), `stops` (`useRecords(stopsCollection?.id)`).
    - Drawer management: `selectedLoadId` opens `LoadBuilderDrawer`.
    - Modal management: `assigningLoad` opens `LoadAssignmentModal`.
  - Enhancement for Phase 67:
    - Add `'map'` to `activeTab`: `'loads' | 'shipments' | 'map'`.
    - On `'loads'` tab: Add a Split View toggle (`Table Only` vs `Split Screen`), rendering the table alongside a responsive half-width tracking map.
    - On `'map'` tab: Render a full-height interactive dispatcher command map.
    - Synchronize selection: clicking a load in the table highlights its vehicle marker and corridor; clicking a vehicle marker or "Inspect Load" in a popup opens `LoadBuilderDrawer(selectedLoadId)`.

### 3. Corridor Routes & Sequenced Stop Polylines
- **Stop Collection Records Schema** (`collection_records` for `stops`):
  - `props.load`: Associated load record ID.
  - `props.sequence_index`: Sequence order (1, 2, 3...).
  - `props.stop_type`: `'pickup'` | `'delivery'`.
  - `props.status`: `'pending'` | `'arrived'` | `'departed'` | `'delivered'`.
  - `props.location_name` & `props.address`: Physical address string.
  - `props.eta`: Estimated arrival time ISO string.
- **Corridor Geometry & Leg Progression**:
  - Ordered stops define the transport corridor vertices.
  - When stops lack explicit lat/lng props, resolve standard coordinates via predefined European logistics hub centroids (`Koper`, `Munich`, `Zagreb`, `Vienna`, `Milan`, `Ljubljana`, `Rotterdam`, etc.).
  - Polyline legs are categorized into three visual states:
    1. **Completed Legs**: Subtle muted solid line (`#94a3b8` slate-400) between passed stops (`departed` / `delivered`).
    2. **Active Leg**: Vibrant dashed line (`#3b82f6` blue-500) connecting the vehicle's live coordinates to the next immediate destination stop.
    3. **Upcoming Legs**: Dotted line (`#cbd5e1` slate-300) between future stops (`pending`).
  - Stop pins: Render numbered badges `1`, `2`, `3` with pickup/delivery icons (`PackageCheck` / `Truck`).

### 4. Vehicle Markers & Tachograph Compliance Popups
- **`FleetTelematicsBlock.tsx` & `telematics.service.ts`**:
  - `useTelematics()` fetches `TelematicsSnapshot` with live/demo vehicle coordinates, trip statuses, speed, and `aetr` compliance.
  - `TachographRing` component renders continuous driving hours against the 4.5h limit, remaining time to break, and compliance status (`ok`, `warning`, `violation`).
- **Interactive Popup**:
  - Clicking a vehicle marker opens a Leaflet popup showing:
    - Vehicle plate & driver name.
    - Speed (km/h) & trip status badge.
    - Mini `TachographRing` visual gauge.
    - Assigned load reference and corridor progress percentage.
    - Button: `Inspect Load` (triggers `setSelectedLoadId(loadId)` to open `LoadBuilderDrawer`).

### 5. Missing GPS Handling & Unlocated Loads Roster
- **Failure Mode**: Loads in `assigned`, `dispatched`, or `in_transit` state where no vehicle GPS fix has been received, or stops have unresolvable coordinates.
- **Mitigation & UI**:
  - A floating badge pill in the map overlay showing `N Loads Offline / No GPS`.
  - Clicking opens a slide-out strip or bottom drawer listing unlocated loads with `NO GPS FIX` badges, carrier/driver details, and a direct `Inspect` button.
  - Prevents blind spots and ensures every dispatched load is accountable even during telematics outages.

---

## Threat Modeling & Security (ASVS L1)

- **Threat (T-67-01): DOM/XSS Injection in Map Markers and Popups**:
  - *Risk:* Malicious load reference numbers, stop address strings, or driver names containing HTML/script tags injected via `L.divIcon({ html: ... })`.
  - *Mitigation:* All dynamic values passed into marker HTML strings must be strictly escaped using `escapeHtml()` or rendered via standard React JSX components inside `Popup`.
- **Threat (T-67-02): Multi-Tenant Location Leakage**:
  - *Risk:* Socket listener or telematics queries leaking vehicles from other tenants.
  - *Mitigation:* Socket events are published to tenant-scoped rooms `company:${companyId}`. Map queries fetch records exclusively scoped to current company ID.
- **Threat (T-67-03): Dispatcher Blind Spot / False Assurance**:
  - *Risk:* A vehicle whose telematics disconnected is displayed as stationary or silently omitted, causing dispatchers to miss delays.
  - *Mitigation:* Disconnected/stale signals (>15 min old) display clear `Disconnected` warning badges, and loads without fixes are explicitly collected in the Unlocated Loads drawer.

---

## Validation Architecture

### 1. Pure Unit Tests (`tracking.utils.test.ts`)
- File: `apps/workspaces/src/components/maps/tracking.utils.test.ts`.
- Command: `npx tsx apps/workspaces/src/components/maps/tracking.utils.test.ts`.
- Tests:
  - Coordinate filtering (`filterValidLoads`).
  - Sequenced stop corridor generation and leg styling classification (completed, active, upcoming).
  - Hub geocoding fallback for standard European logistics locations.
  - Unlocated load detection and status categorization.
  - HTML escaping for custom DivIcons.

### 2. Next.js Production Build
- Command: `npm run build` in `apps/workspaces`.
- Verifies: Dynamic Leaflet imports compile cleanly without SSR window errors across all static and dynamic routes.

### 3. API Typecheck
- Command: `npx tsc --noEmit` in `apps/api`.
- Verifies: No regressions across backend domain types.