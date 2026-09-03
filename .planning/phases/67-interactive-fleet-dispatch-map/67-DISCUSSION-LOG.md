# Phase 67: Interactive Fleet & Dispatch Map - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-03  
**Phase:** 67-interactive-fleet-dispatch-map  
**Areas discussed:** Map Placement & Dispatch Workspace Integration, Corridor Route Progression & Polyline Rendering, Vehicle Markers, AETR Tachograph Badges & Interactive Popups, Missing GPS Handling & Unlocated Loads Roster  

---

## Map Placement & Dispatch Workspace Integration

| Option | Description | Selected |
|--------|-------------|----------|
| Integrated Tab & Split Toggle in /dispatch | Add a 'Live Fleet Map' tab to /dispatch with optional split-screen toggle (Table + Map) | ✓ |
| Dedicated Fullscreen Map at /fleet/map | Convert the placeholder fleet page into a dedicated full-screen dispatcher tracking map with quick-links from /dispatch | |
| Dual Mode | Both a tab/toggle within /dispatch and an expandable full-screen fleet tracking page at /fleet | |

**User's choice:** Integrated Tab & Split Toggle in /dispatch  
**Notes:** Provides maximum dispatcher ergonomic efficiency by allowing simultaneous viewing of load queue table and real-time map, while keeping full-screen map one click away.

---

## Corridor Route Progression & Polyline Rendering

| Option | Description | Selected |
|--------|-------------|----------|
| Sequenced Multi-Stop Polylines with Leg Statuses | Numbered stop pins (1..N), completed legs (muted), active leg (vibrant dashed line to next stop), and pending legs (dotted) | ✓ |
| Dual-Layer: Straight Sequenced Polylines with Client-Side Fallback Geometries | Fast reliable sequenced stop lines with progress indicators, no external routing API risk | |
| Full Road-Snapped Routing via Public OSRM | Fetch real turn-by-turn road geometry for active corridors with fallback to straight lines if offline | |

**User's choice:** Sequenced Multi-Stop Polylines with Leg Statuses  
**Notes:** Provides instant, robust visualization of sequenced transport milestones without third-party external routing API latency or rate-limiting risks.

---

## Vehicle Markers, AETR Tachograph Badges & Interactive Popups

| Option | Description | Selected |
|--------|-------------|----------|
| Rich Leaflet Popup with Mini Tachograph Ring & 'Inspect Load' Button | Shows truck status, speed, AETR rest gauge, and opens LoadBuilderDrawer on click | ✓ |
| Side-Docked Vehicle Inspector Panel | Clicking any marker slides open a dedicated inspector panel on the right side of the map with full tachograph & stop timeline | |
| Dual: Interactive Popup with 'Open Details Drawer' Shortcut | Popup for quick overview on click, with button to expand full side drawer for deep inspection | |

**User's choice:** Rich Leaflet Popup with Mini Tachograph Ring & 'Inspect Load' Button  
**Notes:** Reuses the EC 561-2006 compliance TachographRing from Phase 66 directly in the popup, giving immediate driving-hour visibility and bridging directly into the LoadBuilderDrawer.

---

## Missing GPS Handling & Unlocated Loads Roster

| Option | Description | Selected |
|--------|-------------|----------|
| Floating 'Unlocated Loads' Collapsible Drawer/Badge | Floating pill with count of offline/missing GPS loads; expands into a side strip with 'No GPS Fix' badges and quick drawer access | ✓ |
| Top Alert Banner with Filterable Quick-View | Non-intrusive alert banner above map indicating unlocated loads with a button to filter the main table to unlocated records | |
| Side Roster with Two Tabs: 'Live on Map' & 'Offline / Pending GPS' | Dedicated side panel running alongside the map categorizing active vehicles vs unlocated loads | |

**User's choice:** Floating 'Unlocated Loads' Collapsible Drawer/Badge  
**Notes:** Prevents unlocated loads from becoming invisible blind spots on the map, providing immediate visibility and direct access to load details.

---

## the agent's Discretion

- Default split view ratio on `/dispatch` (50/50 or 60/40 table/map).
- Map tile layer styling (OpenStreetMap with theme awareness).
- FitBounds animation smoothing when switching selected loads.
- Polling refresh interval for fallback synchronization (default 30 seconds).

## Deferred Ideas

- EDI 204 Load Tender generation and EDI 990 Response processing — Phase 68 (EDI-01, EDI-02).
- EDI 214 Shipment Status message ingestion and serialization — Phase 69 (EDI-03).
- EDI 210 Freight Invoicing generation — Phase 70 (EDI-04).
- Dispatch outbox events and workflow notifications — Phase 71 (DISPATCH-04, EXEC-01).