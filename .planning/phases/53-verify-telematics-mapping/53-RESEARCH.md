# Phase 53: Verify Telematics Mapping - Research

## Executive Summary

Phase 53 addresses the verification gaps remaining from Phase 47, focusing on formalizing test coverage and proof for **EXEC-03** (Automated stop arrival/departure status updates via Samsara/Geotab webhooks) and **EXEC-04** (Real-time map rendering active loads and stops).

This research establishes the exact schema requirements for real Samsara and Geotab webhook payloads, defines the defensive frontend safeguards required for graceful degradation when GPS coordinates are missing or null, outlines the unit and integration test suites, and sets up the template for `53-VERIFICATION.md`.

---

## Requirement Traceability

| Requirement ID | Description | Component / Location | Verification Method |
|---|---|---|---|
| **EXEC-03** | System automatically updates stop arrival/departure status based on Samsara/Geotab connector events | `apps/api/src/domains/connectors/webhooks/` | Unit & integration tests for Samsara HMAC / Geotab signature validation, payload normalization, manual override precedence, and Socket.io room broadcasts |
| **EXEC-04** | User can view real-time map displaying active loads and stops | `apps/workspaces/src/components/maps/` | Unit tests for `LiveTrackingMap.tsx` and `LoadMarker.tsx`, Leaflet mocking, empty state rendering, and null coordinate handling |

---

## Existing Codebase Audit

### 1. Webhook Infrastructure (`apps/api/src/domains/connectors/webhooks/`)

- [samsara.ts](file:///c:/Users/marti/AMS%20d.o.o/vectra-platform/apps/api/src/domains/connectors/webhooks/samsara.ts):
  - Function: `validateAndParseSamsara(req: Request)`
  - Validates `x-samsara-signature` header if `SAMSARA_WEBHOOK_SECRET` is configured.
  - Normalizes Samsara geofence entry/exit events into standard `NormalizedGeofenceEvent` schema (`companyId`, `vehicleId`, `driverId`, `geofence_status: 'entered' | 'exited'`, `coordinates: { lat, lng }`, `timestamp`).

- [geotab.ts](file:///c:/Users/marti/AMS%20d.o.o/vectra-platform/apps/api/src/domains/connectors/webhooks/geotab.ts):
  - Function: `validateAndParseGeotab(req: Request)`
  - Validates `x-geotab-signature` or `authorization` header if `GEOTAB_WEBHOOK_SECRET` is configured.
  - Normalizes Geotab zone entry/exit events (`status: 'enter' | 'exit'`) into standard `NormalizedGeofenceEvent` schema.

- [index.ts](file:///c:/Users/marti/AMS%20d.o.o/vectra-platform/apps/api/src/domains/connectors/webhooks/index.ts):
  - Route handler: `handleWebhook(req: Request, res: Response)` mounted at `POST /api/v1/connectors/webhooks/:provider`.
  - Checks if load has `manual_override: true` set on DB record or body; if true, status becomes `'manual_override'` and real-time socket broadcast is suppressed (dispatcher judgement wins).
  - Emits real-time event via `emitToRoom(room, 'load.location.updated', payload)` for non-overridden updates.
  - Fallback coordinates: Defaults to `{ lat: 45.0, lng: 15.0 }` if coordinates are undefined in incoming payload.

*Current Gap:* No automated unit test suite exists for `connectors/webhooks/` (samsara, geotab, handleWebhook).

### 2. Frontend Map Components (`apps/workspaces/src/components/maps/`)

- [LiveTrackingMap.tsx](file:///c:/Users/marti/AMS%20d.o.o/vectra-platform/apps/workspaces/src/components/maps/LiveTrackingMap.tsx):
  - Dynamically imports `react-leaflet` components (`MapContainer`, `TileLayer`) with `{ ssr: false }` to avoid SSR window errors.
  - Renders `MapSkeleton` while mounting or loading dynamic components.
  - Listens to `load.location.updated` socket event via `@vectra/data` hook `useSocketEvent`.
  - Displays empty state overlay ("No active GPS signals") when `activeLoads.length === 0`.

- [LoadMarker.tsx](file:///c:/Users/marti/AMS%20d.o.o/vectra-platform/apps/workspaces/src/components/maps/LoadMarker.tsx):
  - Custom Leaflet `L.divIcon` marker with status colors (Blue: In Transit, Emerald: Arrived, Rose: Delayed, Slate: Disconnected).
  - Renders map popup with load name, driver name, and current status.

*Current Gaps:*
1. Direct property access on `coordinates.lat` in `LoadMarker.tsx` throws `TypeError` if `coordinates` object is `null`, `undefined`, or missing required `lat`/`lng` properties.
2. In `LiveTrackingMap.tsx`, active loads with invalid coordinates are passed directly to `LoadMarker`, which can crash Leaflet or React rendering.
3. No unit tests exist for map marker positioning and coordinate validation logic.

---

## Technical Decisions & Architecture

### 1. Webhook Payload & Schema Verification

To guarantee robustness against production Samsara and Geotab payloads:
- **Samsara Mock Payload Schema:**
  - Standard Geofence Event: `{ eventType: 'geofence_entry', companyId: 'comp-1', data: { vehicle: { id: 'veh-101' }, driver: { id: 'drv-202' }, location: { latitude: 45.8153, longitude: 15.9665 } }, eventTime: '2026-08-12T20:00:00Z' }`.
  - Exit Event: `{ eventType: 'geofence_exit', ... }` -> parsed as `geofence_status: 'exited'`, status `'departed'`.
- **Geotab Mock Payload Schema:**
  - Standard Zone Event: `{ status: 'Enter', companyId: 'comp-1', deviceId: 'dev-303', latitude: '46.0569', longitude: '14.5058', dateTime: '2026-08-12T20:00:00Z' }`.
  - Exit Event: `{ status: 'Exit', ... }` -> parsed as `geofence_status: 'exited'`, status `'departed'`.
- **Signature & Security Tests:**
  - Test valid HMAC signature header matching raw body.
  - Test invalid / forged signature header returning HTTP 401.
  - Test missing signature header when secret is required returning HTTP 401.
- **Manual Override Precedence:**
  - Test payload for a load where `manual_override === true` -> response status is `'manual_override'` and no socket message is broadcasted.

### 2. Map UI & Coordinate Safeguards (Graceful Degradation)

To ensure the map UI never crashes due to malformed or missing GPS data:
1. **Harden `LoadMarker.tsx`:**
   ```typescript
   if (!coordinates || typeof coordinates.lat !== 'number' || typeof coordinates.lng !== 'number' || isNaN(coordinates.lat) || isNaN(coordinates.lng)) {
     return null; // Gracefully degrade without throwing React runtime error
   }
   ```
2. **Harden `LiveTrackingMap.tsx`:**
   ```typescript
   const validActiveLoads = activeLoads.filter(
     (item) => item.coordinates && typeof item.coordinates.lat === 'number' && typeof item.coordinates.lng === 'number' && !isNaN(item.coordinates.lat) && !isNaN(item.coordinates.lng)
   );
   ```
   - Render `LoadMarker` instances using `validActiveLoads`.
   - Render "No active GPS signals" empty state overlay when `validActiveLoads.length === 0`.

### 3. Test Runner Architecture

- **Backend Tests (`apps/api`):**
  - Path: `apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts`
  - Runner: `node --require ts-node/register --test` (standard native Node test runner used across `apps/api`).
- **Frontend Map Logic Tests (`apps/workspaces`):**
  - Path: `apps/workspaces/src/components/maps/LiveTrackingMap.test.ts`
  - Runner: Plain-Node assert smoke test script pattern (matching `treeFilters.test.ts` and `durableAction.test.ts`).

---

## Plan of Work for Phase 53

1. **Task 1: Add Map Component Coordinate Safeguards & Unit Tests**
   - Update `LoadMarker.tsx` and `LiveTrackingMap.tsx` with non-null and numeric coordinate validations.
   - Create `apps/workspaces/src/components/maps/LiveTrackingMap.test.ts` asserting coordinate validation, filtering of malformed GPS objects, and state updates.

2. **Task 2: Build Webhook Backend Test Suite**
   - Create `apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts`.
   - Test Samsara & Geotab entry/exit normalization with real provider payload schemas.
   - Test signature verification, 401 failure paths, 400 bad provider, missing coordinates, manual override suppression, and socket room emission.

3. **Task 3: Execute Tests & Generate `53-VERIFICATION.md`**
   - Run verification test suites.
   - Compile `53-VERIFICATION.md` demonstrating closed gaps from Phase 47 and 100% compliance with EXEC-03 and EXEC-04.

---

## RESEARCH COMPLETE
