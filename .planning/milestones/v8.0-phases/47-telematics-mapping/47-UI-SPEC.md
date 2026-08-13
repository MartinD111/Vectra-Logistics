# Phase 47: Telematics & Mapping - UI Design Contract

**Approved:** 2026-08-12
**Status:** APPROVED

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Map Scope: Filtered to current workspace/project (consistent with Workspace Records)
- Geofence Logic: Webhook provides explicit geofence entry/exit events (simpler backend, relies on provider)
- Source of Truth: Manual override wins (dispatcher judgement overrides potentially stale/glitchy GPS)
- Map Interactions: Small popup tooltip with quick info (driver, status, ETA) + link to record detail page

### the agent's Discretion
- Loading skeleton design for the map
- Map marker colors/icons based on status
- Exact layout of the popup tooltip

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

## 1. Visual Hierarchy & Layout

### Grid Integration
- The map component will be full width and height within its container in the Workspace app.
- Must integrate seamlessly with the existing Workspace layout.

### Component Structure
- `LiveTrackingMap`: Main container holding the `react-leaflet` MapContainer.
- `LoadMarker`: Custom SVG markers based on `lucide-react` icons.
- `MapSkeleton`: A simple pulse-animated skeleton mirroring the map container's shape before tiles load.

## 2. Typography & Copywriting

- **Popup Title:** Font-weight 600 (semibold), showing the Load/Driver Name.
- **Popup Subtext:** Font-weight 400 (regular), text-sm for status and ETA.
- **Empty State Text:** "No active loads to display on map" or "GPS data unavailable".

## 3. Colors & Theming (Tailwind)

- **Markers:**
  - `In Transit`: Blue (e.g., `text-blue-600`, `fill-blue-100`)
  - `Arrived`: Green (e.g., `text-emerald-600`, `fill-emerald-100`)
  - `Delayed / Exception`: Red (e.g., `text-rose-600`, `fill-rose-100`)
  - `Disconnected`: Gray (e.g., `text-slate-400`, `fill-slate-100`)
- **Map skeleton:** `bg-slate-200 animate-pulse` (dark mode: `bg-slate-800`).
- **Popups:** Standard Vectra UI Card styling (white background, shadow-sm, dark mode: bg-slate-900).

## 4. Interaction Design

### Empty States
- If no GPS data is present, show a muted map view centered on the workspace's default region (e.g., North America or Europe) with an overlay message: "No active GPS signals".

### Loading States
- Display `MapSkeleton` while `react-leaflet` initializes and fetches tiles.

### Transitions
- Map updates when websocket pushes new GPS data should smoothly animate marker position if supported, otherwise instantly snap to new coordinates.

## 5. Responsive Behavior

- Map container must be responsive, adapting to window resize.
- Tooltips remain centered on markers and should not overflow the map boundaries on smaller screens.

## 6. Accessibility

- Map container must have `aria-label="Live Tracking Map"`.
- Markers should have `title` and `alt` attributes corresponding to the driver/load name.
