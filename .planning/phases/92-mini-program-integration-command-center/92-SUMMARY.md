# Phase 92 Summary: Mini Program Integration & Command Center

Delivered end-to-end Mini Program telematics integration and the AI Command Center for Milestone v14.0 (Direct Fleet IoT & CAN-bus Telematics). Exposes live CAN-bus vitals, fuel and idle history, driver safety scores, and DTC engine fault logs to the Mini Program Builder via a dedicated `telematics-source` block, enables automated headless Mini Program execution on CAN-bus events, and equips the executive dashboard with a 4-KPI Fleet Health hero widget and collapsible natural language AI Analytics canvas with dynamic Recharts visualizations (TELE-04, PROG-01, PROG-02, PROG-03).

## Delivered Components

### 1. Backend CAN-Bus Event Triggers & Telematics Aggregations (PROG-02, TELE-04 Backend)
- **Aggregation Endpoints (`apps/api/src/domains/fleet/telematics.service.ts` & `fleet.routes.ts`)**:
  - `GET /api/v1/telematics/fuel-idle`: Aggregates trip distance, fuel consumed, idle minutes, and calculated L/100km consumption per vehicle.
  - `GET /api/v1/telematics/safety-leaderboard`: Fetches driver safety scorecards with harsh braking, rapid acceleration, speeding duration, and tier ratings.
  - `GET /api/v1/telematics/dtc-faults`: Retrieves active and historical DTC engine fault records with SPN/FMI codes, severity, and timestamps.
- **Headless Mini Program Event Triggers (`apps/api/src/domains/fleet/telematics-ingress.service.ts`)**:
  - Implemented `evaluateMiniProgramTriggers(companyId, eventName, payload)`:
    - Scans active mini programs configured with matching CAN-bus event triggers (`telematics.idle.alert`, `telematics.geofence.entered`, `telematics.geofence.exited`, `telematics.tachograph.card_missing`, `telematics.aetr.violation`, `telematics.dtc.critical`).
    - Injects dual payload: runtime variables (`vars.plate`, `vars.dtc_code`, `vars.severity`, `vars.speed_kmh`, etc.) and a 1-row table dataset into `inputs.source`.
    - Headless execution dispatches automated alerts or downstream workflows via program actions.

### 2. Mini Program Telematics Data Source Block (PROG-01)
- **Block Definition & Registry (`apps/workspaces/src/lib/miniProgram/blocks.ts`)**:
  - Registered `telematics-source` in `BlockKind` and `ROW_PRODUCING_KINDS`.
  - Added `TelematicsSourceBlock` with 4 query modes:
    1. `fleet_vitals_live`: Real-time vehicle positions, speed, fuel percentage, RPM, coolant temp, idle state, and AETR status.
    2. `fuel_and_idle_history`: Distance, fuel consumed, and prolonged idle stats.
    3. `driver_safety_leaderboard`: Driver scorecard metrics, tier, and harsh events count.
    4. `dtc_fault_log`: Diagnostic trouble codes with SPN/FMI and severity.
- **Evaluation Engine (`apps/workspaces/src/lib/miniProgram/evaluate.ts`)**:
  - Handled `telematics-source` inside `evaluateAsync`: dynamically queries `fleetApi` based on mode and optional filters/limit, producing row datasets for downstream transforms (formulas, filters, pivots, charts).
- **Builder UI & Inspector (`apps/workspaces/src/components/miniProgram/`)**:
  - `TelematicsSourceSettings` in `BlockSettings.tsx`: mode selector, limit spinner, and severity/filter controls.
  - `TelematicsSourceView` in `miniProgramBlockViews.tsx`: live data preview table, mode badge, and manual refresh button.
  - Registered block view renderer in `registry.tsx`.

### 3. Command Center Fleet Health Hero Widget & AI Analytics Canvas (TELE-04, PROG-03)
- **Fleet Health Hero Widget (`apps/workspaces/src/components/dashboard/FleetHealthWidget.tsx`)**:
  - Computes 4 critical fleet operational vitals:
    1. **Active Critical DTCs**: High-severity engine/fault alerts with pulsating red badge and affected plate list.
    2. **Low Fuel (<15%)**: Real-time count and warning for trucks nearing fuel exhaustion.
    3. **Excessive Idling (>15m)**: Wasted fuel / environmental alert with idle durations.
    4. **Fleet Safety Average**: Average driver score across fleet with color-coded European compliance tiers (Emerald $\ge 90$, Blue $\ge 75$, Amber $\ge 60$, Red $< 60$).
  - One-click navigation to `/fleet` map and `/dispatch` exception radar with pre-filtered context.
- **Collapsible AI Analytics Canvas (`apps/workspaces/src/components/dashboard/FleetAiAnalytics.tsx`)**:
  - Natural language analytics bar with one-click sample query pills.
  - Generates insights via `useAiComplete` with robust fallback to deterministic aggregation engine.
  - Dynamic `Recharts` visualization supporting Bar charts, Line charts, and Pie charts with dark-mode slate theme styling and CSV export.
- **Dashboard Integration (`apps/workspaces/src/app/(workspace)/dashboard/page.tsx`)**:
  - Embedded `<FleetHealthWidget />` and `<FleetAiAnalytics />` directly at the top of the main dashboard overview page.

## Verification & Test Results

1. **`FleetHealthWidget.test.ts`**:
   - `✔ computeFleetHealthVitals accurately aggregates fleet health vitals (2.37ms)`
2. **`evaluate.test.ts`**:
   - `✔ telematics-source block produces rows and feeds downstream columns and transform blocks (0.56ms)`
3. **Backend Build (`npm run build --workspace=@vectra/api`)**:
   - Clean compilation (`tsc` exited with code 0).
4. **Workspaces Typecheck (`tsc -p apps/workspaces/tsconfig.json`)**:
   - Verified all Phase 92 components and types typecheck cleanly without errors.
