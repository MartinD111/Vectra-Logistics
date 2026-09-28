# Plan 1: Geofences & Corridor Deviation

**Objective:** Extend route stops with geofence properties and implement geospatial utilities to detect corridor deviations.

## Context
We need a robust way to know if a truck is inside the geofence of its active stop, and whether it has deviated from the straight-line corridor between its current origin and destination.

## Implementation Steps
1. **Types Update:**
   - Modify `apps/api/src/domains/ltl/ltl.types.ts` `EngineRouteStop` to add `geofence_radius_m?: number`. (Default fallback will be 500m).
2. **Geospatial Utility:**
   - Create or update `apps/api/src/domains/fleet/geo.utils.ts` (or add inline to `telematics-ingress.service.ts`).
   - Implement `calculateDistanceMeters(lat1, lng1, lat2, lng2)` using the Haversine formula.
   - Implement `distanceToLineSegmentMeters(ptLat, ptLng, startLat, startLng, endLat, endLng)` to calculate the cross-track distance from the current position to the straight line segment connecting the origin and destination stops.
3. **Corridor Deviation Logic:**
   - In `apps/api/src/domains/fleet/telematics-ingress.service.ts`, when processing a ping, if the vehicle has an active dispatched load (`trip_status === 'in_transit'` or `'dispatched'`), determine its current route segment (origin to next stop).
   - Check if `distanceToLineSegmentMeters` > 20000 (20km).
   - If true, emit a Socket.io event: `telematics.corridor.deviation` and log an exception via `exceptionsService.create` with type `route_deviation` so it appears on the dispatcher's radar.

## Acceptance Criteria
- Haversine and cross-track distance calculations are accurate.
- A telemetry ping that deviates >20km from the route segment successfully triggers a `route_deviation` exception and socket event.
