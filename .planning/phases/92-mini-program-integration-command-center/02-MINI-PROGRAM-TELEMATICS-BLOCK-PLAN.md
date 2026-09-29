---
wave: 2
depends_on: [ "01-BACKEND-CANBUS-TRIGGERS-AND-DATA-PLAN" ]
files_modified:
  - apps/workspaces/src/lib/miniProgram/blocks.ts
  - apps/workspaces/src/lib/miniProgram/evaluate.ts
  - apps/workspaces/src/lib/miniProgram/registry.tsx
  - apps/workspaces/src/components/miniProgram/miniProgramBlockViews.tsx
  - apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx
  - apps/workspaces/src/lib/miniProgram/evaluate.test.ts
autonomous: true
---

# 02-MINI-PROGRAM-TELEMATICS-BLOCK-PLAN

## Task 1: Define `telematics-source` Block Kind & Metadata (PROG-01)
Register the new telematics input block in the Mini Program block engine.

<read_first>
- `apps/workspaces/src/lib/miniProgram/blocks.ts`
- `.planning/phases/92-mini-program-integration-command-center/92-CONTEXT.md`
</read_first>

<action>
1. In `apps/workspaces/src/lib/miniProgram/blocks.ts`:
   - Extend `BlockKind` union with `'telematics-source'`.
   - Add `'telematics-source'` to `ROW_PRODUCING_KINDS` array so downstream blocks can select it as a `dataSource`.
   - Define query modes:
     ```typescript
     export type TelematicsDataMode =
       | 'fleet_vitals_live'
       | 'fuel_and_idle_history'
       | 'driver_safety_leaderboard'
       | 'dtc_fault_log';

     export type TelematicsTimeRange = 'today' | 'last_24h' | 'last_7d' | 'last_30d';

     export interface TelematicsSourceBlock extends BlockBase {
       kind: 'telematics-source';
       label: string;
       dataMode: TelematicsDataMode;
       timeRange: TelematicsTimeRange;
       vehicleFilter?: string; // empty string or plate
       limit: number;
     }
     ```
   - Add `TelematicsSourceBlock` to the `Block` union.
   - Register `telematics-source` inside `blockDef`:
     - `group: 'input'`
     - `title: 'Fleet Telematics'`
     - `description: 'Query live fleet vitals, fuel and idle logs, driver safety scores, or engine DTCs'`
     - `icon: 'Activity'`
     - `create: (id) => ({ id, kind: 'telematics-source', label: 'Fleet Telematics', dataMode: 'fleet_vitals_live', timeRange: 'last_24h', limit: 100 })`
</action>

## Task 2: Create Settings Inspector & Player View Component (PROG-01)
Build the user-facing builder inspector settings and runtime player card for telematics blocks.

<read_first>
- `apps/workspaces/src/components/miniProgram/miniProgramBlockViews.tsx`
- `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx`
- `apps/workspaces/src/lib/miniProgram/registry.tsx`
</read_first>

<action>
1. In `apps/workspaces/src/components/miniProgram/miniProgramBlockViews.tsx`:
   - Implement `TelematicsSourceView({ block }: { block: TelematicsSourceBlock })`:
     - Renders a clean vitals card showing:
       - Mode badge (e.g. "Live Vitals", "Fuel & Idle History", "Driver Safety Leaderboard", "DTC Fault Log")
       - Time range badge (e.g. "Last 24 Hours")
       - Loaded records count (`rows.length` records ready)
       - An interactive "Refresh Telematics" button with a spinning sync icon during reload that re-fetches and updates the runtime dataset.
2. In `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx`:
   - In the block inspector panel (where block-specific configuration controls render):
     - When `selectedBlock.kind === 'telematics-source'`:
       - Render Data Mode select dropdown with the 4 options:
         - Live Fleet Vitals (`fleet_vitals_live`)
         - Historical Fuel & Idle (`fuel_and_idle_history`)
         - Driver Safety Scores (`driver_safety_leaderboard`)
         - Engine Diagnostic Faults (`dtc_fault_log`)
       - Render Time Range select (`today`, `last_24h`, `last_7d`, `last_30d`).
       - Render optional Vehicle Filter input (license plate).
       - Render Row Limit select (`50`, `100`, `250`, `500`).
3. In `apps/workspaces/src/lib/miniProgram/registry.tsx`:
   - Register `'telematics-source'` in the `entries` map:
     `'telematics-source': entry('telematics-source', ({ block }) => <TelematicsSourceView block={block as TelematicsSourceBlock} />)`
</action>

## Task 3: Implement Runtime Evaluation in `evaluate.ts` & Add Tests
Wire the telematics dataset fetcher into `evaluateAsync` and verify pipeline chaining.

<read_first>
- `apps/workspaces/src/lib/miniProgram/evaluate.ts`
- `apps/workspaces/src/lib/miniProgram/evaluate.test.ts`
- `apps/workspaces/src/lib/api/fleet.api.ts`
</read_first>

<action>
1. In `apps/workspaces/src/lib/miniProgram/evaluate.ts`:
   - In `evaluateAsync`:
     - Add `case 'telematics-source'`:
       - If `state.inputs[block.id]` is provided (e.g. from runtime player or headless injection), use `current = state.inputs[block.id]`.
       - Otherwise, fetch rows dynamically:
         - If `block.dataMode === 'fleet_vitals_live'`: call `fleetApi.telematics()` and map vehicles to rows (`vehicle_id`, `plate`, `driver_name`, `speed_kmh`, `fuel_pct`, `rpm`, `is_idling`, `idle_duration_min`, `odometer_km`, `tachograph_mode`).
         - If `block.dataMode === 'fuel_and_idle_history'`: call `fleetApi.getFuelAndIdleStats(block.timeRange)`.
         - If `block.dataMode === 'driver_safety_leaderboard'`: call `fleetApi.getSafetyLeaderboard(block.timeRange)`.
         - If `block.dataMode === 'dtc_fault_log'`: call `fleetApi.getDtcFaultLog(block.timeRange)`.
       - Apply optional `vehicleFilter` and `limit`.
       - Assign `current = rows`.
2. In `apps/workspaces/src/lib/miniProgram/evaluate.test.ts`:
   - Add unit test:
     - Execute `evaluateAsync` with a `telematics-source` block feeding into a `columns` block and `table` block.
     - Verify output rows correctly populate `result.outputOf[block.id]` and flow into downstream blocks.
</action>
