---
wave: 1
depends_on: []
files_modified:
  - apps/api/src/domains/connectors/connectors.routes.ts
  - apps/api/src/domains/connectors/webhooks/index.ts
  - apps/api/src/domains/connectors/webhooks/samsara.ts
  - apps/api/src/domains/connectors/webhooks/geotab.ts
  - apps/workspaces/src/components/maps/LiveTrackingMap.tsx
  - apps/workspaces/src/components/maps/LoadMarker.tsx
  - apps/workspaces/src/components/maps/MapSkeleton.tsx
autonomous: true
---

# Phase 47: Telematics & Mapping

## Goal
Real-time map views and automated arrival via Samsara/Geotab webhooks.

## Requirements Covered
- **EXEC-03**: System automatically updates stop arrival/departure status based on Samsara/Geotab connector events.
- **EXEC-04**: User can view real-time map displaying active loads and stops.

## Tasks

### Backend: Webhook Routes and Validation
<task>
  <action>
    1. Create `apps/api/src/domains/connectors/webhooks/index.ts` exporting a new Express Router.
    2. Add `router.post('/:provider', handleWebhook)` endpoint.
    3. Register this router in `apps/api/src/domains/connectors/connectors.routes.ts` under `/webhooks` BEFORE the `authenticateToken` middleware, as webhooks use HMAC/token validation instead of JWTs.
    4. Create `apps/api/src/domains/connectors/webhooks/samsara.ts` and `geotab.ts` to export provider-specific validation functions. For now, implement basic secret-checking logic (e.g., checking `req.headers['x-samsara-signature']` against a configured secret).
  </action>
  <read_first>
    - apps/api/src/domains/connectors/connectors.routes.ts
  </read_first>
  <acceptance_criteria>
    - `connectors.routes.ts` contains `router.use('/webhooks', webhookRouter)`
    - `index.ts` contains `router.post('/:provider', handleWebhook)`
  </acceptance_criteria>
</task>

### Backend: Status Update Logic & Realtime Broadcast
<task>
  <action>
    1. In the `handleWebhook` function, after validating the provider, parse the payload for `vehicleId`, `driverId`, `geofence_status` ('entered' or 'exited').
    2. Look up the active load in `collection_records` where the driver or vehicle matches.
    3. Find the next pending stop. If the stop does NOT have a `manual_override` flag set to true, update its status to `arrived` (if entered) or `departed` (if exited).
    4. Emit a `socket.io` event `load.location.updated` to the `companyId` room with the payload `{ loadId, vehicleId, status, coordinates }`.
  </action>
  <read_first>
    - apps/api/src/domains/records/records.service.ts
    - apps/api/src/core/realtime/socket.ts
  </read_first>
  <acceptance_criteria>
    - `handleWebhook` includes a check for `manual_override`
    - `handleWebhook` calls `bus.emitToRoom(room, 'load.location.updated', payload)`
  </acceptance_criteria>
</task>

### Frontend: Map Skeleton and Load Marker Components
<task>
  <action>
    1. Create `apps/workspaces/src/components/maps/MapSkeleton.tsx` returning a div with classes `w-full h-full bg-slate-200 animate-pulse rounded-md dark:bg-slate-800`.
    2. Create `apps/workspaces/src/components/maps/LoadMarker.tsx` which takes `{ load, coordinates, status }`.
    3. Render a `react-leaflet` `Marker` with a custom `L.divIcon`.
    4. The icon should have colors based on status: `text-blue-600` for `In Transit`, `text-emerald-600` for `Arrived`.
    5. Add a `Popup` displaying the load name, driver name, and status, styled as a Vectra UI card (`bg-white shadow-sm p-2`).
  </action>
  <read_first>
    - .planning/phases/47-telematics-mapping/47-UI-SPEC.md
  </read_first>
  <acceptance_criteria>
    - `MapSkeleton.tsx` contains `bg-slate-200 animate-pulse`
    - `LoadMarker.tsx` contains `<Marker>` and `<Popup>` from `react-leaflet`
  </acceptance_criteria>
</task>

### Frontend: Live Tracking Map Component
<task>
  <action>
    1. Create `apps/workspaces/src/components/maps/LiveTrackingMap.tsx`.
    2. Dynamically import `react-leaflet` components (`MapContainer`, `TileLayer`) with `{ ssr: false }`.
    3. Use `socket.io-client` (via existing realtime hooks) to listen for the `load.location.updated` event.
    4. Maintain an internal state of active loads and their coordinates.
    5. Render the map using standard OpenStreetMap tiles (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`).
    6. Map over active loads and render `<LoadMarker>` for each.
    7. If no active loads are present, display an empty state overlay: "No active GPS signals".
  </action>
  <read_first>
    - apps/workspaces/src/components/maps/LoadMarker.tsx
  </read_first>
  <acceptance_criteria>
    - `LiveTrackingMap.tsx` contains `ssr: false` dynamic import.
    - Component listens to `load.location.updated` socket event.
    - Handles empty state with "No active GPS signals" text.
  </acceptance_criteria>
</task>
