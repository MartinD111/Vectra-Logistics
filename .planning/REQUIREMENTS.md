# Milestone v14.0 Requirements
**Direct Fleet IoT & CAN-bus Telematics**

## 1. Telemetry & Vitals (TELE)
- [x] **TELE-01**: System streams real-time fuel level and consumption rates.
- [x] **TELE-02**: Dispatch map displays live engine RPM tracking.
- [x] **TELE-03**: System triggers an alert when the engine is idling beyond a configured threshold.
- [ ] **TELE-04**: Command Center provides a Fleet Health Widget summarizing active DTCs, low fuel, and fleet-wide idle times.

## 2. Driver Behavior & Safety (SAFE)
- [ ] **SAFE-01**: System detects and logs harsh braking events from CAN-bus data.
- [ ] **SAFE-02**: System detects and logs rapid acceleration events from CAN-bus data.
- [ ] **SAFE-03**: System generates a driver safety scorecard based on aggregated CAN-bus events.

## 3. Maintenance & Diagnostics (DIAG)
- [ ] **DIAG-01**: System reads and decodes Diagnostic Trouble Codes (DTCs) from the engine.
- [ ] **DIAG-02**: System triggers high-priority alerts to dispatchers for severe engine warnings.
- [ ] **DIAG-03**: System automatically logs maintenance records based on odometer readings.

## 4. Geofencing & Stop Automation (GEO)
- [x] **GEO-01**: System triggers alerts when a vehicle enters or exits a yard geofence with the engine running.
- [x] **GEO-02**: System alerts dispatch if CAN-bus movement is detected outside the planned route corridor.
- [x] **GEO-03**: System automatically marks a load stop as "Arrived" when entering a destination geofence with zero speed.
- [x] **GEO-04**: System automatically marks a load stop as "Departed" when exiting a destination geofence and resuming route speed.

## 5. Ingress & Compliance (ING)
- [x] **ING-01**: System exposes a unified webhook/MQTT endpoint to ingest raw CAN-bus payloads from European telematics hardware.
- [ ] **ING-02**: System alerts dispatch if vehicle movement is detected without an active tachograph driver card.
- [ ] **ING-03**: System alerts dispatch if engine activity occurs while the tachograph is set to "Break/Rest" mode.

## 6. Live Dispatch & ETA (ETA)
- [ ] **ETA-01**: System dynamically recalculates load ETAs based on live CAN-bus speed and AETR remaining drive time.
- [x] **ETA-02**: Dispatch map overlays live vehicle vitals (Fuel, RPM, Score) onto the active route view.

## 7. Mini Programs & Automations (PROG)
- [ ] **PROG-01**: Add a data source block to the Mini Program Builder to query historical telemetry, fuel usage, and driver scores.
- [ ] **PROG-02**: Allow specific CAN-bus events (Severe DTC codes, geofence entry, tachograph violations) to act as triggers that automatically execute a Mini Program.
- [ ] **PROG-03**: Expose fleet health and driver score datasets to the AI Command Center for custom AI-generated charts and reports.

## Out of Scope
- Direct control over vehicle engine functions (e.g., remote engine kill switch or remote diagnostics clearing) is out of scope for safety and liability reasons.

## Traceability

| Requirement | Phase |
|---|---|
| TELE-01, TELE-02, TELE-03 | Phase 88 |
| TELE-04 | Phase 92 |
| SAFE-01, SAFE-02, SAFE-03 | Phase 90 |
| DIAG-01, DIAG-02, DIAG-03 | Phase 90 |
| GEO-01, GEO-02, GEO-03, GEO-04 | Phase 89 |
| ING-01 | Phase 87 |
| ING-02, ING-03 | Phase 91 |
| ETA-01 | Phase 91 |
| ETA-02 | Phase 88 |
| PROG-01, PROG-02, PROG-03 | Phase 92 |
