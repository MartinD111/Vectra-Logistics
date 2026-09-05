# Phase 67 Plan 02: Dispatch Workspace Integration & Unlocated Loads Drawer Summary

## Requirements Satisfied
- **TELEM-04:** Dispatcher can monitor fleet on an interactive Leaflet tracking map displaying active loads, GPS coordinates, corridor routes, ETA progression, and vehicle status markers.

## What Was Built
1. **Unlocated Loads Drawer (`apps/workspaces/src/components/maps/UnlocatedLoadsDrawer.tsx`):**
   - Implemented floating badge pill trigger (`{N} Loads Without GPS`) positioned over the map viewport with warning icon and toggle chevron.
   - Created slide-out panel with header "Unlocated Loads & Missing Signals", close button, and load roster.
   - Roster rows display load reference, origin/destination route, assigned carrier or driver, `NO GPS FIX` warning badge, and direct "Inspect" CTA (Mitigating Threat T-67-03).

2. **Map Integration (`apps/workspaces/src/components/maps/LiveTrackingMap.tsx`):**
   - Integrated `UnlocatedLoadsDrawer` directly into the map canvas.
   - Computed unlocated loads dynamically via `filterUnlocatedLoads(loads, stops)`.
   - Bound "Inspect" actions to load selection callback.

3. **Dispatch Page Workspace Integration (`apps/workspaces/src/app/(routes)/dispatch/page.tsx`):**
   - Added `Live Fleet Map` tab in navigation header with live active count badge.
   - Added `Split View` / `Table Only` toggle in the Loads tab toolbar.
   - In Split View: renders a 12-column responsive layout with the Loads table on the left (7 cols) and sticky interactive `LiveTrackingMap` on the right (5 cols).
   - In Map View: renders full-width interactive map with live quick stats cards: Active Trucks, In Transit Loads, Moving Vehicles, and Unlocated Signals.
   - Synchronized table row click selection with `LiveTrackingMap` auto-pan and corridor highlight via `selectedLoadId`.
   - Wired `LoadBuilderDrawer` to open on "Inspect Load" clicks from map popups and unlocated drawer.

4. **Workspace Navigation (`apps/workspaces/src/components/layout/WorkspaceSidebar.tsx`):**
   - Enabled direct access to `/dispatch` by removing `comingSoon: true` flag from the Dispatching navigation item.

## Verification Results
- `npx tsx apps/workspaces/src/components/maps/tracking.utils.test.ts`: Passed (0 errors).
- `npx tsx apps/workspaces/src/components/maps/LiveTrackingMap.test.ts`: Passed (0 errors).
- `npx tsc --noEmit --project apps/api/tsconfig.json`: Passed (0 type errors).
- `npm run build --prefix apps/workspaces`: Production build succeeded with all 30 routes generated cleanly.
