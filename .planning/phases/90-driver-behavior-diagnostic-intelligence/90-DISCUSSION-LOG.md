# Phase 90: Driver Behavior & Diagnostic Intelligence - Discussion Log

**Date:** 2026-09-28  
**Phase:** 90 - Driver Behavior & Diagnostic Intelligence  

## Driver Safety Scorecard Calculation & Attribution (SAFE-01, SAFE-02, SAFE-03)

| Option | Description | Selected |
|--------|-------------|----------|
| Hybrid Calculation & Active Load Attribution | Rate events per 100 km (or driving hour) with category breakdowns (Braking, Acceleration, Speeding, Idling) normalized to a 0–100 scale, attributing events to the active load's assigned driver | ✓ |
| Fixed-point Deduction | Start at 100 points, subtracting fixed penalty points for every harsh event (e.g. -5 for harsh brake, -3 for rapid acceleration) resetting weekly | |
| Raw Event Count Only | Log and display total counts of harsh events without a synthesized 0-100 composite score | |

**User's choice:** Hybrid calculation: Rate events per 100 km (or driving hour) with category breakdowns (Braking, Acceleration, Speeding, Idling) normalized to a 0–100 scale, attributing events to the active load's assigned driver.  
**Notes:** Provides a fair and statistically sound score unaffected by trip length differences. Downstream agents will correlate vehicle pings with active loads to attribute harsh braking and rapid acceleration directly to the responsible driver, falling back to vehicle-level tracking if unassigned.

---

## Diagnostic Trouble Code (DTC) Decoding & Dispatcher Escalation (DIAG-01, DIAG-02)

| Option | Description | Selected |
|--------|-------------|----------|
| Standard J1939 & OBD-II Dictionary with 3-Tier Escalation | Standard European J1939 & OBD-II fault dictionary with 3-tier severity (Critical, Warning, Info); Critical DTCs instantly trigger high-priority Exception Radar alerts and dispatch WebSocket banners | ✓ |
| Two-tier Severity | Two-tier severity (Critical, Non-Critical) with auto-creation of maintenance tasks for any non-critical code | |
| Raw Code Logging Only | Raw code logging only with external lookup links (e.g. web search), alerting dispatchers on all incoming DTC codes equally | |

**User's choice:** Standard European J1939 & OBD-II fault dictionary with 3-tier severity (Critical, Warning, Info); Critical DTCs instantly trigger high-priority Exception Radar alerts and dispatch WebSocket banners.  
**Notes:** Eliminates dispatcher guesswork by automatically decoding fault codes (e.g. SPN 100 FMI 1 as Low Oil Pressure, P0217 as Engine Coolant Over-temperature). Critical faults immediately create `fleet_exceptions` records of kind `engine_fault` (`severity: 'critical'`), notifying dispatchers via real-time WebSocket push and visual banners.

---

## Automated Odometer Maintenance Log Rules (DIAG-03)

| Option | Description | Selected |
|--------|-------------|----------|
| Milestone Schedule with Proactive Warning | Milestone schedule (e.g., A-Service at 40k km, B-Service/Brakes at 80k km, C-Service at 150k km) with proactive alerts at 90% interval and automated log entries created upon threshold breach | ✓ |
| Per-vehicle Custom Interval | Per-vehicle custom interval threshold (configurable single 'next service odometer km') logging a service record when crossed | |
| Ad-hoc Logging | Ad-hoc logging: Only flag vehicles exceeding arbitrary odometer increments without structured service milestone categories | |

**User's choice:** Milestone schedule (e.g., A-Service at 40k km, B-Service/Brakes at 80k km, C-Service at 150k km) with proactive alerts at 90% interval and automated log entries created upon threshold breach.  
**Notes:** Automatically correlates incoming CAN-bus odometer readings with predefined European commercial vehicle maintenance cycles. When a vehicle crosses 90% of a service milestone, it flags proactive warning state; when the threshold is reached or exceeded, it automatically generates a persistent maintenance log entry for fleet managers.

---

## Dispatcher Surface & Visualization

| Option | Description | Selected |
|--------|-------------|----------|
| Multi-Surface Integration | Multi-surface integration: Driver Scorecard & DTC Vitals in the Dispatch Map vehicle drawer, a dedicated Fleet Diagnostics & Safety table view, and high-priority alarms in Exception Radar | ✓ |
| Map Drawer Only | Embed the score and DTC status solely inside the existing Live Dispatch Map popup and vehicle drawer | |
| Standalone Analytics Page Only | Create a standalone /fleet/telematics/safety-diagnostics page without modifying map popups | |

**User's choice:** Multi-surface integration: Driver Scorecard & DTC Vitals in the Dispatch Map vehicle drawer, a dedicated Fleet Diagnostics & Safety table view, and high-priority alarms in Exception Radar.  
**Notes:** Dispatchers get immediate situational awareness on the active tracking map and exception radar, while fleet managers have deep access to driver leaderboards, historical DTC logs, and maintenance tracking in Fleet management.

---

## the agent's Discretion

- Event detection thresholds: Harsh braking > 15 km/h per second (or deceleration > 4.2 m/s² / Teltonika IO 253 = 2), Rapid acceleration > 12 km/h per second (or acceleration > 3.3 m/s² / Teltonika IO 253 = 1).
- Composite scorecard weights: 35% Harsh Braking, 25% Rapid Acceleration, 25% Speed Compliance (>90 km/h), 15% Idling Efficiency.
- Database schema naming: `driver_safety_events`, `vehicle_maintenance_records`, and J1939/OBD-II dictionary lookup structure.
- Synthetic demo fleet behavior for safety events and active DTCs so the UI is immediately demonstrable without hardware.

## Deferred Ideas

- Advanced tachograph rest/break violations and dynamic ETA recalculation — Phase 91 (ING-02, ING-03, ETA-01).
- Mini Program Data Source Block & Command Center Fleet Health Widget — Phase 92 (TELE-04, PROG-01 to PROG-03).
