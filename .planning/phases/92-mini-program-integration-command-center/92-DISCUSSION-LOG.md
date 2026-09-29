# Phase 92: Mini Program Integration & Command Center - Discussion Log

**Date:** 2026-09-29  
**Phase:** 92 (Mini Program Integration & Command Center)  

---

## Gray Areas Selected for Discussion

1. **Fleet Health Widget**: Dashboard placement, alert metrics, and critical threshold levels (TELE-04)
2. **Mini Program Telematics Data Source**: Query modes, filters, and column schemas (PROG-01)
3. **CAN-Bus Event Triggers**: Trigger event types and program execution behavior (PROG-02)
4. **AI Command Center Analytics**: Natural language chat prompt, Recharts visualizer, and suggested query templates (PROG-03)

---

## Area 1: Fleet Health Widget (TELE-04)

### Questions & Selections

**Q1: How should the Fleet Health Widget be laid out and positioned in the Command Center dashboard?**
- **Options:**
  - (Selected) Top Hero Banner: A full-width widget at the top of Command Center with 4 KPI tiles (Critical DTCs, Low Fuel <15%, Active Idling >15m, Safety Score avg) plus quick-filter click-throughs
  - Sidebar/Split Card: Compact card placed alongside Roadblocks Banner
  - Tabbed View: Add a dedicated "Fleet Vitals" tab at the top of Command Center
- **Decision:** Top Hero Banner directly above the Project Summary Grid with 4 KPI tiles and quick-filter click-throughs.

**Q2: What alert thresholds should trigger the Low Fuel and Excessive Idle badges in the widget?**
- **Options:**
  - (Selected) 15% fuel threshold and >15 min continuous idle (matching established European heavy vehicle ingress alerts)
  - 20% fuel threshold and >30 min continuous idle
  - 10% fuel threshold and >10 min continuous idle
- **Decision:** Locked at 15% fuel threshold and 15 minutes continuous idling.

---

## Area 2: Mini Program Telematics Data Source Block (PROG-01)

### Questions & Selections

**Q1: Which query data modes should the Telematics Data Source block offer in the Mini Program Builder?**
- **Options:**
  - (Selected) 4 Specialized Data Modes: Live Fleet Vitals, Historical Fuel & Idle, Driver Safety Scores, and DTC Diagnostic Faults
  - 2 Broad Modes: Vehicle Telemetry and Driver Analytics
  - Raw Telematics Readings: A single flexible stream of raw readings with column toggles
- **Decision:** 4 distinct data modes (`fleet_vitals_live`, `fuel_and_idle_history`, `driver_safety_leaderboard`, `dtc_fault_log`).

**Q2: How should data fetching and runtime refresh behave in the Mini Program Player?**
- **Options:**
  - (Selected) Auto-fetch on player load with manual "Refresh" button, plus time range (24h/7d/30d) and vehicle filter in block settings
  - Manual "Fetch Telematics" button required in player
  - Static snapshot frozen when the mini program is built
- **Decision:** Auto-fetch on player load with manual refresh button, time range options, vehicle filter, and row limits in settings.

---

## Area 3: CAN-Bus Event Triggers & Automation (PROG-02)

### Questions & Selections

**Q1: How should automated execution behave when a CAN-bus event triggers a Mini Program?**
- **Options:**
  - (Selected) Headless backend execution: Event automatically executes the program, saves the run record, and alerts dispatchers with a direct link to the output report
  - Dispatcher notification with one-click run: Event alerts the dispatcher in Command Center/Radar with a button to run the program interactively in the Player
  - Dual mode: Mini Program author configures whether the trigger executes automatically or prompts for confirmation
- **Decision:** Headless backend execution logging a `program_runs` entry with a direct link to the report/output in dispatcher notifications.

**Q2: How should event payload data (plate, driver, DTC code, coordinates, timestamp) be delivered into the triggered Mini Program?**
- **Options:**
  - (Selected) Dual injection: Populate runtime variables (vars.plate, vars.dtc_code, etc.) AND seed a 1-row event dataset for instant document/email templates
  - Variables only: Expose incident data strictly in runtime vars
  - Dataset only: Populate only the initial row input for the first block
- **Decision:** Dual injection into both runtime `vars` and a 1-row dataset for seamless templating and document blocks.

---

## Area 4: AI Command Center Analytics (PROG-03)

### Questions & Selections

**Q1: How should the AI Fleet Analytics and Chart Generator be surfaced in the Command Center?**
- **Options:**
  - (Selected) Embedded Collapsible Section: An inline AI Analytics bar & canvas right below the Fleet Health Widget in Command Center
  - Interactive Drawer / Modal: Opens a sliding analytical drawer from an "AI Insights" button in the Fleet Health Banner
  - Dedicated Full-Page View: A new "/dashboard/fleet-ai" sub-view for deep-dive fleet analytics
- **Decision:** Embedded collapsible section right below the Fleet Health Hero Widget on `/dashboard`.

**Q2: How should AI-generated visualizations be rendered on screen?**
- **Options:**
  - (Selected) Dynamic Recharts Rendering: AI returns structured chart config (bar, line, pie, radar) with data points rendered via Recharts plus text summary
  - Pure Markdown / Tables: AI formats answers strictly in markdown text
  - Pre-baked Chart Components: AI chooses from 4 fixed chart components
- **Decision:** Dynamic Recharts schema (BarChart, LineChart, PieChart) with Tailwind dark mode support and text summary.

---

## the agent's Discretion

- Seamless evaluation adapter for `telematics-source` in `evaluateAsync`.
- Seed simulation data for fleet health and AI query demonstrations.

## Deferred Ideas

- None.
