# Phase 88: Live Dispatch Telemetry & Vitals - Discussion Log

**Date:** 2026-09-28  
**Phase:** 88 - Live Dispatch Telemetry & Vitals  

## Live Dispatch Map Vitals Display

| Option | Description | Selected |
|--------|-------------|----------|
| Dual Display (Marker Badge + Popup) | Compact vitals badge directly attached to the vehicle marker (Fuel % and RPM indicator) + rich telemetry vitals breakdown inside the marker popup | ✓ |
| Detailed Popup & Drawer | Keep vehicle map markers clean, displaying full Fuel, RPM, consumption rate (L/h), and idle telemetry inside the click popup and inspector drawer | |
| Floating HUD Overlay | Add a persistent collapsible "Fleet Vitals HUD" strip floating over the dispatch map displaying live metrics for the selected vehicle | |

**User's choice:** Dual Display — Compact vitals badge on the vehicle marker (Fuel % and RPM indicator) + rich telemetry vitals breakdown inside the marker popup  
**Notes:** Gives dispatchers instant high-level situational awareness directly on the map canvas while keeping deep engine telemetry (consumption L/h, idle duration, coolant temp) accessible within the popup.

---

## Excessive Engine Idling Detection & Dispatch Alerting

| Option | Description | Selected |
|--------|-------------|----------|
| Ingress-Driven Idle Detection | Calculate continuous idle duration during ingestion, trigger a real-time dispatcher notification / fleet exception when exceeding the threshold (default 15 min), and show a pulsing amber idle badge on the map marker | ✓ |
| Configurable Workspace Thresholds | Allow dispatchers to configure company-wide or per-vehicle idle thresholds (e.g. 5, 10, 15, 30 min) with high-priority notifications and exception records | |
| Visual-Only Idle Indicator | Highlight idling vehicles with an amber badge on the map marker and popup without emitting persistent exception records | |

**User's choice:** Ingress-Driven Idle Detection — Calculate continuous idle duration during ingestion, trigger a real-time dispatcher notification / fleet exception when exceeding the threshold (default 15 min), and show a pulsing amber idle badge on the map marker  
**Notes:** Automatically correlates speed (0 km/h) and RPM (>400) or ignition over time. When idle duration surpasses 15 minutes, fires `telematics.idle.alert`, creates a `fleet_exceptions` record, and dispatches a notification to the company room.

---

## Real-Time Telematics Streaming & State Synchronization

| Option | Description | Selected |
|--------|-------------|----------|
| Combined Socket Stream & React Query Sync | Listen to `telematics.ping.received` via Socket.io, update marker coordinates and vitals smoothly, and synchronize the `@tanstack/react-query` cache so Dispatch Map, Fleet Management, and Control Tower views stay in sync | ✓ |
| Throttled Local Socket State | Stream socket updates directly into local component state with a 1-second throttle for maximum map rendering performance | |
| Periodic Polling with Socket Invalidation | Poll every 10 seconds for the full telematics snapshot and invalidate cache on real-time events | |

**User's choice:** Combined Socket Stream & React Query Sync — Listen to `telematics.ping.received` via Socket.io, update marker coordinates and vitals smoothly, and synchronize the `@tanstack/react-query` cache so Dispatch Map, Fleet Management, and Control Tower views stay in sync  
**Notes:** Guarantees that live telemetry received by the browser immediately updates map markers and vitals indicators without requiring full-page reloads, keeping all connected views consistent.

---

## Synthetic Demo Fleet & CAN-bus Vitals Simulation

| Option | Description | Selected |
|--------|-------------|----------|
| Dynamic CAN-bus Simulation | Extend `telematics.service.ts` demo fleet to generate realistic speed-correlated RPM (600-1800 rpm), fluctuating fuel consumption (L/h and %), and intermittent idle states so all UI widgets work seamlessly out-of-the-box | ✓ |
| Static Mock Vitals | Assign static baseline vitals to demo vehicles and only update vitals when live hardware payloads are ingested | |

**User's choice:** Dynamic CAN-bus Simulation — Extend `telematics.service.ts` demo fleet to generate realistic speed-correlated RPM (600-1800 rpm), fluctuating fuel consumption (L/h and %), and intermittent idle states so all UI widgets work seamlessly out-of-the-box  
**Notes:** Follows the established Vectra demo pattern (similar to Outlook connector and AETR demo loops), ensuring the dispatcher interface is completely runnable and demonstrable even before physical trucks send hardware pings.

---

## the agent's Discretion

- Styling of the compact vitals badge on `VehicleMarker` (fuel level bar / percentage and RPM indicator badge).
- Idle tracking state retention strategy in Redis (`telemetry:idle:{companyId}:{vehicleId}`).
- Exact threshold defaults (15 minutes idle alert trigger).

## Deferred Ideas

- Geofencing stop arrival/departure automation — Phase 89 (GEO-01 to GEO-04).
- Driver safety scorecards and DTC engine diagnostics — Phase 90 (SAFE-01 to SAFE-03, DIAG-01 to DIAG-03).
- Tachograph driver card compliance and dynamic ETA recalculation — Phase 91 (ING-02, ING-03, ETA-01).
- Mini Program Data Source & Command Center Fleet Health Widget — Phase 92 (TELE-04, PROG-01 to PROG-03).
