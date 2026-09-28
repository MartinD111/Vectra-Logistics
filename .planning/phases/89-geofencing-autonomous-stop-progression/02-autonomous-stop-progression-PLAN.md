# Plan 2: Autonomous Stop Progression & PWA Integration

**Objective:** Implement time-window and tachometer logic for Arrival/Departure transitions, emit state changes, and auto-confirm them if the driver doesn't interact.

## Context
To minimize dispatcher manual work and respect the "autonomous" requirement, the system must detect when a vehicle arrives or departs a stop geofence. To avoid false positives (GPS bounce, stopping at a traffic light near a gate), we use a time-window threshold (e.g. 3 minutes inside geofence at <2km/h) combined with tachometer signals (e.g. switching to 'Rest'/'Other Work'). When triggered, it flags as "Likely Arrived" for the Driver PWA to confirm, falling back to an auto-confirm after 30 minutes.

## Implementation Steps
1. **Dwell Time Tracking (Redis):**
   - In `apps/api/src/domains/fleet/telematics-ingress.service.ts` (or a dedicated geofence handler), track geofence status.
   - If the vehicle is inside the active stop's geofence (`calculateDistanceMeters < radius`) and `speed_kmh < 2`, track the continuous dwell duration using a Redis key (e.g., `telemetry:geofence_dwell:{vehicleId}`).
   - If the vehicle is outside the geofence and `speed_kmh > 15`, track the exit duration in Redis.
2. **Event Trigger Logic:**
   - **Likely Arrived:** If dwell time >= 3 minutes (or CAN-bus tachometer payload indicates 'Rest'/'Work' while inside the geofence), emit an internal event: `telematics.stop.likely_arrived`.
   - **Likely Departed:** If exit time >= 1 minute (driving away), emit `telematics.stop.likely_departed`.
3. **Load State Updates:**
   - Add new `trip_status` intermediate values to `TelematicsVehicle` (and relevant database schemas) if necessary: `'suggested_arrival'`, `'suggested_departure'`.
   - The fleet/projects service listens to these internal events and updates the load/stop status to the "suggested" states. It emits Socket.io events (`company:${companyId}`) to update the dispatch map UI.
4. **Auto-Approve Sweeper:**
   - Create a background job (or extend an existing cron/sweeper) that queries for loads in `'suggested_arrival'` or `'suggested_departure'` states.
   - If the state timestamp is older than 30 minutes (configurable fallback), auto-upgrade the state to `'arrived'` or `'in_transit'` (departed).
   - Emit the final Socket.io event for the state upgrade.

## Acceptance Criteria
- Vehicle dwelling < 2km/h for 3 minutes inside a 500m geofence transitions the stop to `suggested_arrival`.
- Vehicle moving > 15km/h for 1 minute outside the geofence transitions the stop to `suggested_departure`.
- The background sweeper successfully auto-confirms stale suggested states after 30 minutes, transitioning them to fully `arrived` or `in_transit`.
