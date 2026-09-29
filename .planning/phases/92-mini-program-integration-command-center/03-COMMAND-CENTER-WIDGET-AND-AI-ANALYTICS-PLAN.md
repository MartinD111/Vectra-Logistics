---
wave: 2
depends_on: [ "01-BACKEND-CANBUS-TRIGGERS-AND-DATA-PLAN" ]
files_modified:
  - apps/workspaces/src/components/dashboard/FleetHealthWidget.tsx
  - apps/workspaces/src/components/dashboard/FleetAiAnalytics.tsx
  - apps/workspaces/src/app/(workspace)/dashboard/page.tsx
  - apps/workspaces/src/components/dashboard/FleetHealthWidget.test.ts
autonomous: true
---

# 03-COMMAND-CENTER-WIDGET-AND-AI-ANALYTICS-PLAN

## Task 1: Build Fleet Health Hero Widget (TELE-04)
Create the top full-width Command Center widget showing real-time fleet health vitals.

<read_first>
- `apps/workspaces/src/app/(workspace)/dashboard/page.tsx`
- `apps/workspaces/src/components/dashboard/OperatingModelWidgets.tsx`
- `apps/workspaces/src/lib/api/fleet.api.ts`
- `.planning/phases/92-mini-program-integration-command-center/92-CONTEXT.md`
</read_first>

<action>
1. Create `apps/workspaces/src/components/dashboard/FleetHealthWidget.tsx`:
   - Fetch live fleet snapshot and exceptions using `useQuery` with `fleetApi.telematics()` and `fleetApi.listExceptions()`.
   - Calculate the 4 core KPI metrics:
     1. **Critical DTCs**: Count of active engine trouble codes (`severity === 'critical'` or `kind === 'engine_fault'`). Include a pulsing red alert status badge.
     2. **Low Fuel (<15%)**: Count of active trucks with `fuel_pct !== null && fuel_pct < 15`. Include hover tooltip listing vehicle plates.
     3. **Active Idling (>15m)**: Count of trucks with `is_idling === true && idle_duration_min >= 15`. Include amber duration badge.
     4. **Fleet Safety Average**: Average safety score (0-100) across fleet vehicles with badge color tier (Emerald $\ge 90$, Blue 75-89, Amber 60-74, Red < 60).
   - Add click-through actions for each tile (e.g. navigation to live dispatch map with filtered vehicle status).
   - Style with Tailwind cards supporting light and dark modes (`bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border`).
</action>

## Task 2: Build AI Command Center Analytics Canvas with Recharts (PROG-03)
Implement the collapsible natural language fleet analysis engine rendering dynamic Recharts visualizations.

<read_first>
- `apps/workspaces/src/lib/hooks/useAi.ts`
- `apps/workspaces/src/lib/api/fleet.api.ts`
- `.planning/phases/92-mini-program-integration-command-center/92-CONTEXT.md`
</read_first>

<action>
1. Create `apps/workspaces/src/components/dashboard/FleetAiAnalytics.tsx`:
   - Collapsible panel with header "Fleet AI Analytics", AI Sparkle icon, and expand/collapse chevron.
   - Natural language query bar with input placeholder: "Ask AI to analyze fleet telematics, fuel consumption, or driver safety...".
   - 4 quick-prompt pills for instant dispatcher queries:
     - "Top 5 drivers with lowest safety scores"
     - "Fleet fuel consumption vs idle time breakdown"
     - "DTC engine fault distribution by severity"
     - "Vehicles with low fuel (<15%) or approaching maintenance"
   - Query execution:
     - Fetch current fleet context (`telematics()`, `getFuelAndIdleStats()`, `getSafetyLeaderboard()`, `getDtcFaultLog()`).
     - Invoke `useAiComplete` passing fleet data context and instructing the AI model to return structured JSON:
       ```typescript
       interface AiChartResponse {
         summary: string;
         insights: string[];
         chartType: 'bar' | 'line' | 'pie';
         title: string;
         xAxisKey?: string;
         dataKeys: Array<{ key: string; label: string; color?: string }>;
         data: Array<Record<string, unknown>>;
       }
       ```
     - Parse the response (with fallback error handling).
     - Render the chart dynamically using `recharts` (`ResponsiveContainer`, `BarChart`, `Bar`, `LineChart`, `Line`, `PieChart`, `Pie`, `Cell`, `XAxis`, `YAxis`, `Tooltip`, `Legend`).
     - Apply consistent Tailwind styling and dark mode palettes.
     - Display summary text, bulleted insights, and an export button (CSV/JSON).
</action>

## Task 3: Embed in Command Center Dashboard (`page.tsx`) & Add Verification Tests
Mount the Hero Widget and AI Canvas into the Command Center page and write unit tests.

<read_first>
- `apps/workspaces/src/app/(workspace)/dashboard/page.tsx`
- `apps/workspaces/src/components/dashboard/FleetHealthWidget.tsx`
- `apps/workspaces/src/components/dashboard/FleetAiAnalytics.tsx`
</read_first>

<action>
1. In `apps/workspaces/src/app/(workspace)/dashboard/page.tsx`:
   - Import `FleetHealthWidget` and `FleetAiAnalytics`.
   - Place `<FleetHealthWidget />` directly below the Command Center header and above `RoadblocksBanner`.
   - Place `<FleetAiAnalytics />` directly below `FleetHealthWidget`.
2. Create `apps/workspaces/src/components/dashboard/FleetHealthWidget.test.ts`:
   - Test metric calculation logic:
     - Verifies vehicles under 15% fuel are correctly counted.
     - Verifies vehicles idling over 15 minutes trigger excessive idle count.
     - Verifies critical DTC count reflects active exceptions.
     - Verifies average safety score calculation across vehicles.
</action>
