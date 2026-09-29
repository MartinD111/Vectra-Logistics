# Milestone v14.0 Roadmap: Direct Fleet IoT & CAN-bus Telematics

| Phase | Title | Goal | Requirements | Status |
|---|---|---|---|---|
| **Phase 87** | Telemetry Ingress & Foundation | Setup webhook/MQTT ingestion pipeline and parse raw CAN-bus payloads. | ING-01 | Completed |
| **Phase 88** | Live Dispatch Telemetry & Vitals | Display real-time fuel, RPM, and idle states on the active dispatch map and stream them. | TELE-01, TELE-02, TELE-03, ETA-02 | Completed |
| **Phase 89** | Geofencing & Autonomous Stop Progression | Correlate telemetry with geofences to automate load arrivals and departures. | GEO-01, GEO-02, GEO-03, GEO-04 | Completed |
| **Phase 90** | Driver Behavior & Diagnostic Intelligence | Aggregate CAN-bus events to generate safety scorecards and read DTC engine codes. | SAFE-01, SAFE-02, SAFE-03, DIAG-01, DIAG-02, DIAG-03 | Completed |
| **Phase 91** | Advanced Compliance & ETA Engine | Dynamically recalculate ETAs and alert on tachograph/movement violations. | ING-02, ING-03, ETA-01 | Completed |
| **Phase 92** | Mini Program Integration & Command Center | Expose all telematics data and events to the Mini Program Builder and AI Command Center. | TELE-04, PROG-01, PROG-02, PROG-03 | Completed |

## Phase Details

### Phase 87: Telemetry Ingress & Foundation
**Goal:** Setup webhook/MQTT ingestion pipeline and parse raw CAN-bus payloads.
**Requirements:** ING-01
**Success Criteria:**
1. System exposes a secure endpoint capable of receiving Teltonika/Ruptela payloads via HTTP/MQTT.
2. Raw payloads are parsed, normalized into a standard telematics schema, and securely stored.
3. Health check endpoints confirm active ingestion without packet loss.

### Phase 88: Live Dispatch Telemetry & Vitals
**Goal:** Display real-time fuel, RPM, and idle states on the active dispatch map and stream them.
**Requirements:** TELE-01, TELE-02, TELE-03, ETA-02
**Success Criteria:**
1. Dispatch map overlays live fuel and RPM data dynamically over vehicle markers.
2. Dispatcher receives a notification when a vehicle idles beyond the configured threshold.
3. System efficiently streams real-time consumption rates via WebSockets to connected clients.

### Phase 89: Geofencing & Autonomous Stop Progression
**Goal:** Correlate telemetry with geofences to automate load arrivals and departures.
**Requirements:** GEO-01, GEO-02, GEO-03, GEO-04
**Success Criteria:**
1. Loads are automatically transitioned to "Arrived" when entering a destination geofence and speed drops to 0.
2. Loads transition to "Departed" upon geofence exit and route speed resumption.
3. Dispatch is immediately alerted if movement occurs outside the planned corridor or yard geofence.

### Phase 90: Driver Behavior & Diagnostic Intelligence
**Goal:** Aggregate CAN-bus events to generate safety scorecards and read DTC engine codes.
**Requirements:** SAFE-01, SAFE-02, SAFE-03, DIAG-01, DIAG-02, DIAG-03
**Success Criteria:**
1. System correctly parses and logs harsh braking and rapid acceleration events.
2. Dispatchers receive high-priority system alerts for severe DTC engine warnings.
3. A safety scorecard is generated per driver and maintenance logs are automatically tracked by odometer.

### Phase 91: Advanced Compliance & ETA Engine
**Goal:** Dynamically recalculate ETAs and alert on tachograph/movement violations.
**Requirements:** ING-02, ING-03, ETA-01
**Success Criteria:**
1. Dispatch is alerted if a truck moves without a valid driver card inserted.
2. Dispatch is alerted if engine activity is detected during a designated "Rest" period.
3. Live ETAs on active loads are recalculated based on actual vehicle speed and remaining AETR driving time.

### Phase 92: Mini Program Integration & Command Center
**Goal:** Expose all telematics data and events to the Mini Program Builder and AI Command Center.
**Requirements:** TELE-04, PROG-01, PROG-02, PROG-03
**Success Criteria:**
1. Users can query telemetry and driver scores via a new Mini Program Data Source Block.
2. Users can trigger Mini Programs natively from CAN-bus events (e.g., severe DTC alert).
3. AI Command Center features a Fleet Health Widget and can generate AI charts from fleet health datasets.
