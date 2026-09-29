# Phase 92: Mini Program Integration & Command Center - Context

**Gathered:** 2026-09-29  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Delivering the telematics-powered automation and analytics layer for Milestone v14.0 (Direct Fleet IoT & CAN-bus Telematics). Building upon telemetry ingress (Phase 87), live vitals streaming (Phase 88), geofencing automation (Phase 89), driver behavior & diagnostics (Phase 90), and compliance & ETA recalculation (Phase 91), this phase satisfies:
- **TELE-04**: Command Center provides a Fleet Health Widget summarizing active DTCs, low fuel, and fleet-wide idle times.
- **PROG-01**: Add a data source block to the Mini Program Builder to query historical telemetry, fuel usage, and driver scores.
- **PROG-02**: Allow specific CAN-bus events (Severe DTC codes, geofence entry, tachograph violations) to act as triggers that automatically execute a Mini Program.
- **PROG-03**: Expose fleet health and driver score datasets to the AI Command Center for custom AI-generated charts and reports.

This is the final phase of Milestone v14.0.
</domain>

<decisions>
## Implementation Decisions

### 1. Command Center Fleet Health Hero Widget (TELE-04)
- **D-01: Hero Banner Placement**:
  - Full-width hero widget placed directly below the Command Center header and above the Project Summary Grid in `apps/workspaces/src/app/(workspace)/dashboard/page.tsx`.
  - Prominently displays 4 core fleet vitals KPI tiles:
    1. **Critical DTCs**: Count of active critical engine trouble codes requiring urgent attention, with red alert pulsing dot.
    2. **Low Fuel (<15%)**: Count of active trucks with fuel level below 15%, showing individual vehicle callouts on hover.
    3. **Active Idle (>15m)**: Count of trucks currently idling with engine running for over 15 continuous minutes.
    4. **Fleet Safety Average**: Average safety score across the fleet (0–100) with color badge (Emerald $\ge 90$, Blue 75–89, Amber 60–74, Red < 60).
  - Quick-filter click-throughs: Clicking any tile navigates directly to the filtered fleet view or opens the vehicle map drawer.
- **D-02: Vitals Threshold Configuration**:
  - Low fuel threshold locked at **15%** (aligning with commercial fleet low-fuel warning lamp standards).
  - Excessive idling threshold locked at **15 minutes** (standard European long-haul carrier threshold established in Phase 88).

### 2. Mini Program Telematics Data Source Block (PROG-01)
- **D-03: Block Definition (`telematics-source`)**:
  - Added to `BlockKind` in `apps/workspaces/src/lib/miniProgram/blocks.ts` under group `input` and registered in `ROW_PRODUCING_KINDS`.
  - Exposes 4 distinct data query modes:
    1. **Live Fleet Vitals** (`fleet_vitals_live`): Current snapshot containing `vehicle_id`, `plate`, `driver_name`, `speed_kmh`, `fuel_pct`, `rpm`, `is_idling`, `idle_duration_min`, `odometer_km`, `tachograph_mode`, `driver_card_present`, `location`.
    2. **Historical Fuel & Idle** (`fuel_and_idle_history`): Aggregate telemetry per vehicle including total distance km, estimated fuel burned L, idle duration minutes, and average consumption L/100km.
    3. **Driver Safety Scores** (`driver_safety_leaderboard`): Driver scorecards with overall score (0–100), harsh braking count, rapid acceleration count, speeding duration, and score tier.
    4. **DTC Diagnostic Faults** (`dtc_fault_log`): Active & historical engine fault codes with SPN, FMI, description, severity (`critical` | `warning` | `info`), and timestamp.
- **D-04: Block Settings & Runtime Behavior**:
  - Builder settings panel allows configuring:
    - Data mode selector (the 4 modes above).
    - Time range selector (`today` | `last_24h` | `last_7d` | `last_30d`).
    - Vehicle filter (`all` or specific vehicle selection).
    - Row limit (`50`, `100`, `250`, `500`).
  - Runtime Player behavior: Auto-fetches telemetry upon player load; includes a prominent "Refresh Data" button with timestamp for on-demand live re-querying.
  - Compatible with downstream blocks (`columns`, `transform`, `table`, `export`, `document`).

### 3. CAN-Bus Event Triggers & Automated Mini Program Execution (PROG-02)
- **D-05: Ingress Event Subscription & Matching**:
  - The telematics ingress engine (`apps/api/src/domains/fleet/telematics-ingress.service.ts`) emits standardized events that can trigger Mini Programs:
    - `telematics.dtc.critical`: Severe Diagnostic Trouble Code detected (SPN 100 low oil pressure, SPN 110 overheat, etc.).
    - `telematics.geofence.entry`: Vehicle entered client or terminal geofence.
    - `telematics.tachograph.card_missing`: Movement detected without driver card inserted.
    - `telematics.aetr.violation`: Movement during mandatory rest or rest interruption.
    - `telematics.idle.alert`: Stationary engine idling exceeded 15 minutes.
  - Programs can declare CAN-bus trigger subscriptions in their metadata/config (`triggers: [{ type: 'telematics.*', config: { ... } }]`).
- **D-06: Headless Backend Execution & Outbox Dispatch**:
  - When an event matches an active Mini Program trigger:
    - Backend executes the program headlessly in a background runner.
    - Automatically records a `program_runs` entry (`trigger: 'telematics_event'`, `status: 'succeeded' | 'failed'`).
    - Creates a high-visibility operational notification / exception in Dispatcher Radar linking directly to the generated report / run output in the Mini Program Player.
- **D-07: Dual Context & Payload Injection**:
  - The triggered incident payload (vehicle plate, driver name, DTC code, severity, geofence name, GPS coordinates, timestamp) is injected into:
    1. **Runtime Variables** (`vars.plate`, `vars.driver_name`, `vars.dtc_code`, `vars.severity`, `vars.location`, `vars.timestamp`) for scalar templating (`{{vars.plate}}`).
    2. **Starting 1-Row Dataset** as the initial row output so document templates, table blocks, and transform chains work out-of-the-box without requiring an initial input block.

### 4. AI Command Center Analytics & Recharts Visualization (PROG-03)
- **D-08: Collapsible Inline AI Analytics Canvas**:
  - Sits directly below the Fleet Health Hero Widget on `/dashboard`.
  - Clean collapsible panel with a natural language input bar: "Ask AI to analyze fleet telematics, fuel consumption, or driver safety...".
  - Quick query prompt pills for rapid dispatcher insights:
    - "Top 5 drivers with lowest safety scores"
    - "Fleet fuel consumption vs idle time breakdown"
    - "DTC engine fault distribution by severity"
    - "Vehicles with low fuel (<15%) or approaching maintenance"
- **D-09: Dynamic Recharts Schema Contract**:
  - AI completion prompt receives the user's natural language request alongside the normalized fleet datasets (vitals, 30d safety scores, DTC log, fuel/idle stats).
  - Backend/Frontend AI completion (`useAiComplete`) returns a structured JSON payload:
    ```typescript
    interface AiChartResponse {
      summary: string;
      insights: string[];
      chartType: 'bar' | 'line' | 'pie' | 'metric_cards';
      title: string;
      xAxisKey?: string;
      dataKeys: Array<{ key: string; label: string; color?: string }>;
      data: Array<Record<string, unknown>>;
    }
    ```
  - Rendered dynamically using Workspaces' native `recharts` library (`ResponsiveContainer`, `BarChart`, `LineChart`, `PieChart`) with Tailwind styling and dark mode support.
  - Includes a fallback formatted markdown/table view and an export button (CSV/JSON).

### the agent's Discretion
- Implementation of `telematics-source` evaluation in `evaluateAsync` (using `fleetApi.telematics()` and safety/DTC endpoints).
- Visual color coding for Recharts palettes (Emerald `#10b981`, Amber `#f59e0b`, Rose `#f43f5e`, Indigo `#6366f1`, Sky `#0ea5e9`).
- Seed demo telematics data to ensure rich, compelling charts and widget summaries even in local demo/test environments.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing:**

### Project & Requirements
- `.planning/PROJECT.md` — Project architecture, multi-tenancy, and module boundaries.
- `.planning/REQUIREMENTS.md` — TELE-04, PROG-01, PROG-02, PROG-03 specifications.
- `.planning/ROADMAP.md` — Phase 92 goals and milestone completion criteria.

### Prior Phase Context
- `.planning/phases/87-telemetry-ingress-foundation/87-CONTEXT.md` — Telematics ingestion pipeline & Teltonika/Ruptela schemas.
- `.planning/phases/88-live-dispatch-telemetry-vitals/88-CONTEXT.md` — Realtime vitals streaming, fuel rates, RPM, and idle detection.
- `.planning/phases/89-geofencing-autonomous-stop-progression/89-CONTEXT.md` — Geofence ingress triggers, arrival/departure automation.
- `.planning/phases/90-driver-behavior-diagnostic-intelligence/90-CONTEXT.md` — Safety scorecards, DTC dictionary & maintenance schedules.
- `.planning/phases/91-advanced-compliance-eta-engine/91-CONTEXT.md` — Tachograph driver card detection, AETR rest monitoring & dynamic ETA.

### Architecture & APIs
- `apps/workspaces/src/lib/miniProgram/blocks.ts` — Mini Program block registry, Block interface, and BlockKind union.
- `apps/workspaces/src/lib/miniProgram/evaluate.ts` — Runtime evaluation engine for mini program blocks.
- `apps/workspaces/src/lib/miniProgram/runtime.tsx` — Runtime state provider and execution hooks.
- `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx` — Builder UI, block palette, and inspector.
- `apps/workspaces/src/app/(workspace)/dashboard/page.tsx` — Command Center dashboard layout.
- `apps/workspaces/src/lib/hooks/useAi.ts` — `useAiComplete` provider-agnostic LLM interface.
- `apps/workspaces/src/lib/api/fleet.api.ts` — Frontend client for telematics, compliance, and exceptions.
- `apps/api/src/domains/fleet/telematics-ingress.service.ts` — Backend ingress engine and CAN-bus event emitter.
- `apps/api/src/domains/workflows/workflows.service.ts` — Backend trigger automation and workflow runner.
</canonical_refs>

<code_context>
## Codebase Context & Existing Assets

### Mini Program Engine
- `apps/workspaces/src/lib/miniProgram/blocks.ts`:
  - `BlockKind`: Union of supported block kinds (`file-input`, `paste-input`, `form`, `dropdown`, `columns`, `transform`, `code`, `table`, `export`, `copy`, `document`, `records`, `text`, `tsv-output`, `plugin`).
  - `ROW_PRODUCING_KINDS`: Blocks that yield rows for downstream consumption (`file-input`, `paste-input`, `columns`, `transform`, `code`). Adding `telematics-source` here allows subsequent blocks to chain directly.
  - `blockDef`: Factory and metadata map for palette rendering.
- `apps/workspaces/src/lib/miniProgram/registry.tsx`:
  - Maps `BlockKind` to view component (`FileInputView`, `TableView`, etc.).
- `apps/workspaces/src/lib/miniProgram/evaluate.ts`:
  - Evaluates blocks sequentially in `evaluateAsync()`.
- `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx`:
  - Full drag-and-drop block builder with settings inspector.

### Command Center & AI Engine
- `apps/workspaces/src/app/(workspace)/dashboard/page.tsx`:
  - Command Center page displaying `RoadblocksBanner`, `ProjectSummaryGrid`, `InspectorDrawer`.
- `apps/workspaces/src/components/dashboard/OperatingModelWidgets.tsx`:
  - Reference widget card patterns for dashboard overview metrics.
- `apps/workspaces/src/lib/hooks/useAi.ts`:
  - `useAiComplete`: Handles structured AI completions across cloud (OpenAI/Gemini) and local providers.
- `recharts`:
  - Already installed in `apps/workspaces` (`recharts 3.9.1`). Components: `ResponsiveContainer`, `BarChart`, `Bar`, `LineChart`, `Line`, `PieChart`, `Pie`, `Cell`, `XAxis`, `YAxis`, `Tooltip`, `Legend`.

### Telematics Domain Events
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`:
  - Broadcasts `telematics.ping.received`, `telematics.idle.alert`, `telematics.corridor.deviation`, `telematics.safety.event`, `telematics.dtc.alert`, `telematics.compliance.alert`, `telematics.eta.updated`.
</code_context>
