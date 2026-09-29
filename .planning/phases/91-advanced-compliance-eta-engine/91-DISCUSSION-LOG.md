# Phase 91: Advanced Compliance & ETA Engine - Discussion Log

**Date:** 2026-09-29  
**Phase:** 91 - Advanced Compliance & ETA Engine  

## Missing Tachograph Driver Card Detection (ING-02)

| Option | Description | Selected |
|--------|-------------|----------|
| Speed & Dwell Threshold with Driver Verification | Speed & dwell threshold (>5 km/h for >15s) with driver card matching against the active load; alerts as critical if load assigned, warning if unassigned | ✓ |
| Instant Trigger | Any movement (>0 km/h) without a card alerts immediately without dwell filter | |
| Yard Exemption | Allow low-speed (<15 km/h) cardless movement inside yards, strictly alert outside | |

**User's choice:** Speed & dwell threshold (>5 km/h for >15s) with driver card matching against the active load.  
**Notes:** Prevents false alarms from GPS jitter or vehicle repositioning by requiring sustained movement (>5 km/h for >15 seconds) when no driver card is detected in the tachograph slot. When an active load is assigned, the system verifies the detected tachograph card ID against the assigned driver, triggering a critical alert on missing card or warning on card mismatch.

---

## Break/Rest Period Engine Activity & Tampering Detection (ING-03)

| Option | Description | Selected |
|--------|-------------|----------|
| Differentiate Movement vs Idling | Differentiate movement vs idling: Critical violation on driving (>5 km/h) which resets rest timer; Warning on prolonged idling (>10 min) stationary | ✓ |
| Zero Tolerance | Any engine ignition or RPM > 400 during Rest mode immediately triggers a critical violation | |
| Hardware Events Only | Rely strictly on tachograph hardware event codes, ignoring GPS speed | |

**User's choice:** Differentiate movement vs idling: Critical violation on driving (>5 km/h) which resets rest timer; Warning on prolonged idling (>10 min) stationary.  
**Notes:** Complies with practical European trucking realities: drivers frequently run engines briefly during rest for cabin heating or AC. Stationary engine run is flagged as an advisory warning only after 10 continuous minutes, whereas any actual vehicle movement (>5 km/h) while in "Break/Rest" mode immediately triggers a critical AETR violation and resets the continuous break counter.

---

## Dynamic ETA Recalculation with CAN-bus Speed & AETR Rest Stacking (ETA-01)

| Option | Description | Selected |
|--------|-------------|----------|
| Hybrid CAN-bus Speed + AETR Rest Stacking | Compute travel time using rolling CAN speed and automatically stack mandatory 45m/11h rest periods when limits are reached | ✓ |
| CAN-bus Speed Only | Adjust ETA based on live speed without factoring in mandatory regulatory rest breaks | |
| Static Schedule Intervals | Add a fixed 45m buffer for every 4.5h of total route distance regardless of current driver hours | |

**User's choice:** Hybrid CAN-bus speed + AETR rest stacking: Compute travel time using rolling CAN speed and automatically stack mandatory 45m/11h rest periods when limits are reached.  
**Notes:** Solves the core dispatch problem of unrealistic ETAs. The calculation takes remaining route distance, applies a rolling average of actual CAN-bus speed (bounded between 50–85 km/h on transit corridors), checks the driver's remaining continuous driving time (up to 4.5h) and daily driving time (up to 9h), and automatically injects mandatory 45-minute pauses or daily rest into the projected arrival time.

---

## Dispatcher Surface & Notification Throttling

| Option | Description | Selected |
|--------|-------------|----------|
| Multi-Surface Alerting with 15-Min Throttling | Multi-surface integration: Exception Radar escalation, Dispatch Map drawer with tacho badge & ETA rest breakdown, and Redis alert throttling (15m cool-off) | ✓ |
| Exception Radar Only | Log and escalate compliance alerts solely in the operational Exception Radar | |
| Dispatch Map Drawer Only | Display compliance status and dynamic ETA in the vehicle drawer without creating Exception Radar incidents | |

**User's choice:** Multi-surface with 15-min alert cool-down: Exception Radar escalation, Dispatch Map drawer with tacho badge & ETA rest breakdown, and Redis alert throttling.  
**Notes:** Guarantees critical visibility without dispatcher alert fatigue. Throttling in Redis ensures a moving truck without a card generates one high-priority alert every 15 minutes instead of flooding every 5 seconds. The Dispatch Map provides real-time tachograph status badges (Drive, Work, Rest, Available) and displays the dynamic ETA with an explicit tag explaining added AETR rest time.

---

## the agent's Discretion

- Movement detection parameters: Speed threshold > 5 km/h, sustain duration >= 15 seconds.
- Rest mode engine idle threshold: 10 minutes continuous idle before warning.
- AETR rest buffer duration: 45 minutes for continuous drive limit breach; 11 hours (or 9 hours reduced) for daily drive limit breach.
- Rolling average speed smoothing: Clamped between 50 km/h and 85 km/h for highway transit to prevent ETA spikes during short traffic light stops.
- Redis key structure: `telemetry:alert_card_missing:{companyId}:{vehicleId}` and `telemetry:alert_rest_violation:{companyId}:{vehicleId}` with 900s (15 min) TTL.
