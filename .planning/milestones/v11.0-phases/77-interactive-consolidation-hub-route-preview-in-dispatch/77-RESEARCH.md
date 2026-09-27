# Phase 77: Interactive Consolidation Hub & Route Preview in Dispatch - Research

## Summary
The goal of this phase is to build the frontend dispatch UI for the LTL Optimization engine built in Phase 76. This involves creating a dedicated "Consolidation Hub" sliding drawer in the Dispatch view, upgrading the waypoint editor with Drag-and-Drop, adding LTL capacity gauges, and overlaying proposed routes dynamically on the existing `LiveTrackingMap`.

## Current Architecture & Technical Context
1. **Frontend API Client (`ltl.api.ts`)**: Currently missing the necessary integration points for bundling and applying suggestions. It only exposes `scan`, `accept`, `dismiss`, `listSuggestions`, and `listPartials`.
2. **Dispatch Layout (`dispatch/page.tsx`)**: Contains the `LiveTrackingMap` and toolbar. Drawer components (like `LoadBuilderDrawer.tsx`) use standard Tailwind fixed positioning rather than a shared `<Drawer>` component.
3. **Map Infrastructure (`LiveTrackingMap.tsx`)**: Uses `react-leaflet` to draw polylines and `StopPinMarker`s for active loads based on `loads` and `stops` props. It currently does not support visualizing a hypothetical or proposed route.
4. **Stop Sequence Editor (`StopSequenceEditor.tsx`)**: Currently allows reordering waypoints using basic up/down arrow buttons (`ArrowUp`, `ArrowDown`) and is heavily coupled to modifying an existing `loadId` via `dispatchApi.reorderStops`.
5. **Drag-and-Drop Library**: `@dnd-kit/core`, `@dnd-kit/sortable`, and `@dnd-kit/utilities` are installed and used elsewhere in the application (e.g., in Tree rows and Kanban boards).

## Implementation Plan

### 1. Update LTL API Client (`ltl.api.ts`)
Add the following methods to match the backend controllers from Phase 76:
- `bundle(payload: any)` -> `POST /api/v1/ltl/bundle`
- `applyBundle(payload: any)` -> `POST /api/v1/ltl/bundle/apply`
- `applySuggestion(id: string)` -> `POST /api/v1/ltl/suggestions/:id/apply`

### 2. Refactor `StopSequenceEditor.tsx` (LTL-10)
- **Introduce Drag-and-Drop**: Replace the up/down arrow buttons with `@dnd-kit/sortable` functionality. Wrap the stop list in `<DndContext>` and `<SortableContext>`.
- **Stateless Reordering**: Make `loadId` optional. If `loadId` is omitted, the component should just fire an `onReorder(newStops)` callback instead of directly calling `dispatchApi.reorderStops`. This allows the Consolidation Hub to use the exact same component for modifying hypothetical bundles before committing them.

### 3. Expand `LiveTrackingMap.tsx` (LTL-09)
- Introduce a new prop `previewRoute: { proposedStops: { lat, lng, type, name }[] } | null`.
- When `previewRoute` is active, render a dashed `<Polyline>` (e.g., `dashArray: '8, 8'`, color: bright blue/amber) connecting the proposed stops.
- Render `StopPinMarker`s for the preview points so the dispatcher can visually compare the new detour route against the faded base route.

### 4. Build `ConsolidationHubDrawer.tsx` (LTL-08)
- Implement a right-side slide-over drawer (mirroring `LoadBuilderDrawer.tsx`'s HTML/Tailwind structure).
- **Tabs/Modes**: 
  1. *Ranked Insertions*: Calls `scan()` and lists `LtlSuggestion`s.
  2. *Bundles*: Calls `bundle()` and lists suggested bundles of unassigned partials.
- **Capacity Gauges**: Create a simple set of horizontal progress bars inside the candidate cards for Weight, Pallets, and Volume, deriving percentages from the truck limit vs. `spare_after_*` values.
- **Interactivity**: 
  - Selecting/Hovering a suggestion fires a callback to `dispatch/page.tsx` to set the `previewRoute` on the map.
  - Using the refactored `StopSequenceEditor` inline to tweak bundle waypoint order.
  - A 1-click "Commit to Dispatch" button that fires `applyBundle` or `applySuggestion` and refreshes the board.

### 5. Wire up Dispatch Page (`dispatch/page.tsx`)
- Add an "LTL Consolidation Hub" toggle button to the main toolbar next to the Automations/EDI buttons.
- Maintain `previewRoute` state.
- Render `<ConsolidationHubDrawer>` and pass down map preview handlers.

## Validation Architecture

1. **Map Overlay Verification**: 
   - Mock a `previewRoute` state and ensure the map correctly draws a dashed polyline without crashing or interfering with existing `loads` polylines.
2. **Stateless StopSequenceEditor**:
   - Verify that drag-and-dropping waypoints in a *draft bundle* within the Hub updates the local state array *without* making an API call. 
   - Verify that drag-and-dropping waypoints inside the standard `LoadBuilderDrawer` continues to correctly hit `dispatchApi.reorderStops`.
3. **End-to-End Commitment**:
   - Test selecting an LTL suggestion and clicking "Commit". Validate that `applySuggestion` is called and that the Dispatch board correctly fetches the newly consolidated `stops` and updates the active load card.
4. **Capacity Visuals**:
   - Manually verify that a bundle approaching 24,000kg shows a near-full red progress bar, whereas a 2,000kg shipment on a 24,000kg truck displays a short green bar.
