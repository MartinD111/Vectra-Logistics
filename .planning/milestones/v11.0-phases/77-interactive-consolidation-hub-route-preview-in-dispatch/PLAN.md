---
version: 1.0
status: "completed"
dependencies: []
autonomous: true
files_modified:
  - apps/workspaces/src/lib/api/ltl.api.ts
  - apps/workspaces/src/components/dispatch/ConsolidationHub.test.ts
  - apps/workspaces/src/components/dispatch/StopSequenceEditor.tsx
  - apps/workspaces/src/components/maps/LiveTrackingMap.tsx
  - apps/workspaces/src/components/dispatch/ConsolidationHubDrawer.tsx
  - apps/workspaces/src/app/(routes)/dispatch/page.tsx
---

# Phase 77: Interactive Consolidation Hub & Route Preview in Dispatch

## Goal
Provide a responsive visual consolidation drawer and board in `/dispatch` with interactive Leaflet route comparisons, multi-dimensional capacity gauges, inline drag-and-drop waypoint sequencing, and 1-click commit to dispatch while enforcing client credit limits.

## Requirements
- **LTL-08**: Dispatcher can access a dedicated LTL Consolidation Hub inside `/dispatch` displaying ranked insertion suggestions, profit margins, and capacity utilization gauges.
- **LTL-09**: Interactive map preview visualizes base route vs proposed detour route with numbered stop pins, detour mileage, and time impact.
- **LTL-10**: Dispatcher can review candidate bundles, adjust waypoint sequence in `StopSequenceEditor`, and commit them directly to the active dispatch queue.

## Decisions
- **D-01**: Right-side Drawer for the Consolidation Hub (`ConsolidationHubDrawer.tsx`).
- **D-02**: Overlay route comparison directly on Main Dispatch Map (`LiveTrackingMap.tsx`).
- **D-03**: Horizontal progress bars for multi-dimensional capacity utilization (weight, pallets, volume).
- **D-04**: Inline Drag-and-Drop stop sequencer within drawer using `@dnd-kit/sortable`.

---

## Tasks

<task>
  <id>77-01-01</id>
  <title>Extend LTL API client with bundling, apply endpoints, and preview types</title>
  <description>Add missing TypeScript interfaces and API methods in ltl.api.ts to match backend endpoints created in Phase 76.</description>
  <wave>1</wave>
  <read_first>
    - apps/workspaces/src/lib/api/ltl.api.ts
    - apps/api/src/domains/ltl/ltl.routes.ts
    - apps/api/src/domains/ltl/ltl.controller.ts
    - apps/api/src/domains/ltl/ltl.types.ts
  </read_first>
  <action>
    In `apps/workspaces/src/lib/api/ltl.api.ts`:
    1. Update `LtlSuggestion` interface to include optional properties returned by the matching engine and repository:
       - `pickup_stop_idx?: number | null;`
       - `dropoff_stop_idx?: number | null;`
       - `detour_cost_eur?: number | null;`
       - `detour_pct?: number | null;`
       - `spare_after_kg?: number | null;`
       - `spare_after_pallets?: number | null;`
       - `spare_after_volume_m3?: number | null;`
       - `shipment_id?: string | null;`
       - `load_id?: string | null;`
    2. Add `LtlBundleStop`, `LtlBundleMetrics`, `LtlBundle` interfaces:
       ```typescript
       export interface LtlBundleStop {
         stop_type: 'pickup' | 'delivery' | 'relay';
         location_name: string;
         address?: string;
         lat: number;
         lng: number;
         weight?: number;
         pallets?: number;
         volume_m3?: number;
         shipment_id?: string;
         is_detour?: boolean;
       }

       export interface LtlBundleMetrics {
         total_revenue: number;
         operating_cost: number;
         margin_eur: number;
         total_distance: number;
         detour_pct: number;
       }

       export interface LtlBundle {
         bundle_id: string;
         shipment_ids: string[];
         stops: LtlBundleStop[];
         legs?: Array<{
           spare_weight_kg: number;
           spare_pallets: number;
           spare_volume_m3: number;
           distance_km: number;
         }>;
         metrics: LtlBundleMetrics;
       }
       ```
    3. Add `RoutePreviewData` interface for map preview synchronization:
       ```typescript
       export interface RoutePreviewData {
         id: string;
         label: string;
         opportunityType: 'suggestion' | 'bundle';
         detour_km: number;
         detour_min: number;
         margin_eur: number;
         baseStops?: Array<{ lat: number; lng: number }>;
         proposedStops: Array<{
           lat: number;
           lng: number;
           stop_type: 'pickup' | 'delivery' | 'relay';
           location_name: string;
           sequence_index: number;
           is_detour?: boolean;
         }>;
       }
       ```
    4. Add API methods to `ltlApi`:
       - `bundle: (options?: { max_detour_pct?: number; max_shipments_per_bundle?: number }) => apiFetch<{ bundles: LtlBundle[] }>(`${BASE}/bundle`, 'POST', options).then((r) => r.bundles)`
       - `applyBundle: (payload: { shipment_ids: string[]; stops?: any[]; metrics?: any; vehicle_id?: string; driver_id?: string }) => apiFetch<{ load: any; stop_ids: string[]; shipment_ids: string[] }>(`${BASE}/bundle/apply`, 'POST', payload)`
       - `applySuggestion: (id: string) => apiFetch<{ suggestion: LtlSuggestion; load_id: string; stop_ids: string[] }>(`${BASE}/suggestions/${id}/apply`, 'POST')`
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/lib/api/ltl.api.ts` exports `LtlBundle`, `LtlBundleStop`, `LtlBundleMetrics`, `RoutePreviewData`
    - `ltlApi` exports `bundle`, `applyBundle`, and `applySuggestion`
    - `npm run typecheck:web` compiles cleanly
  </acceptance_criteria>
</task>

<task>
  <id>77-01-02</id>
  <title>Create unit test suite for capacity calculations, detour sequence mapping, and draft reordering</title>
  <description>Implement unit tests in ConsolidationHub.test.ts validating multi-dimensional capacity percentage and color thresholds, preview projection, and stateless drag-and-drop array reordering.</description>
  <wave>1</wave>
  <read_first>
    - apps/workspaces/src/components/maps/LiveTrackingMap.test.ts
    - apps/workspaces/src/lib/api/ltl.api.ts
    - .planning/phases/77-interactive-consolidation-hub-route-preview-in-dispatch/77-UI-SPEC.md
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dispatch/ConsolidationHub.test.ts`:
    1. Test `calculateCapacityPercent(used, max)` correctly handles zero, normal, and exceeding capacities.
    2. Test `getCapacityColor(percent)` returns:
       - `text-emerald-500` / `bg-emerald-500` for < 70%
       - `text-amber-500` / `bg-amber-500` for 70% to 90%
       - `text-rose-500` / `bg-rose-500` for > 90%
    3. Test `arrayMove` reordering for stateless stop sequencing:
       - Dragging stop at index 1 to index 0 produces correct updated sequence indices [1, 2, 3...]
    4. Test `buildPreviewRouteFromBundle` and `buildPreviewRouteFromSuggestion` correctly flags detour stops (`is_detour: true`).
    5. Run test with `node scripts/test-web.mjs ConsolidationHub`.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dispatch/ConsolidationHub.test.ts` exists and passes with `node scripts/test-web.mjs ConsolidationHub`
    - Verifies capacity threshold boundaries (69% -> emerald, 70% -> amber, 90% -> amber, 91% -> rose)
  </acceptance_criteria>
</task>

<task>
  <id>77-02-01</id>
  <title>Upgrade StopSequenceEditor with @dnd-kit/sortable and dual-mode support</title>
  <description>Refactor StopSequenceEditor to replace arrow buttons with drag-and-drop sortable items using GripVertical, supporting both server-persisted and local draft reordering.</description>
  <wave>2</wave>
  <depends_on>77-01-01, 77-01-02</depends_on>
  <read_first>
    - apps/workspaces/src/components/dispatch/StopSequenceEditor.tsx
    - apps/workspaces/src/components/tree/TreeNodeRow.tsx
    - .planning/phases/77-interactive-consolidation-hub-route-preview-in-dispatch/77-UI-SPEC.md
  </read_first>
  <action>
    In `apps/workspaces/src/components/dispatch/StopSequenceEditor.tsx`:
    1. Import `DndContext`, `closestCenter`, `PointerSensor`, `useSensor`, `useSensors`, `DragEndEvent` from `@dnd-kit/core`.
    2. Import `SortableContext`, `useSortable`, `verticalListSortingStrategy`, `arrayMove` from `@dnd-kit/sortable`.
    3. Import `CSS` from `@dnd-kit/utilities`.
    4. Import `GripVertical` from `lucide-react`.
    5. Update `StopSequenceEditorProps`:
       - `loadId?: string;` (make optional for draft bundle mode)
       - `onReorder?: (newStops: CollectionRecord[] | any[]) => void;` (callback for draft mode)
       - `isDraftMode?: boolean;`
    6. Extract `SortableStopItem` child component:
       - Uses `const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id });`
       - Applies `style={{ transform: CSS.Transform.toString(transform), transition }}`
       - Adds `GripVertical` icon button with `{...attributes} {...listeners}` styled with `cursor-grab active:cursor-grabbing hover:text-foreground text-muted-foreground/60`.
       - Renders `is_detour` badge: if `props.is_detour` or `props.detour` is true, render `<span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">DETOUR</span>`.
    7. In `handleDragEnd(event: DragEndEvent)`:
       - If `over && active.id !== over.id`:
         - Find old and new indices in `sortedStops`.
         - Compute `reordered = arrayMove(sortedStops, oldIndex, newIndex)`.
         - Update reordered stops `sequence_index: i + 1`.
         - If `loadId`: call `dispatchApi.reorderStops(loadId, orderedIds)` and `onStopsChanged()`.
         - If no `loadId` or `isDraftMode`: invoke `onReorder?.(reordered)` directly.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dispatch/StopSequenceEditor.tsx` uses `@dnd-kit/sortable`
    - Contains `GripVertical` drag handle
    - Operates in draft mode when `loadId` is omitted
    - `npm run typecheck:web` compiles cleanly
  </acceptance_criteria>
</task>

<task>
  <id>77-02-02</id>
  <title>Add interactive route preview overlays, detour pins, and floating HUD to LiveTrackingMap</title>
  <description>Extend LiveTrackingMap to accept previewRoute, rendering faded base corridors, dashed detour polylines, detour stop markers, and a floating HUD.</description>
  <wave>2</wave>
  <depends_on>77-01-01, 77-01-02</depends_on>
  <read_first>
    - apps/workspaces/src/components/maps/LiveTrackingMap.tsx
    - apps/workspaces/src/components/maps/LoadMarker.tsx
    - .planning/phases/77-interactive-consolidation-hub-route-preview-in-dispatch/77-UI-SPEC.md
  </read_first>
  <action>
    In `apps/workspaces/src/components/maps/LiveTrackingMap.tsx`:
    1. Import `RoutePreviewData` from `@/lib/api/ltl.api`.
    2. Add props to `LiveTrackingMapProps`:
       - `previewRoute?: RoutePreviewData | null;`
       - `onClearPreview?: () => void;`
       - `onCommitPreview?: () => void;`
    3. Modify Corridor Polyline rendering:
       - If `previewRoute` is active, apply muted styling to existing load polylines: `opacity: 0.35`, `color: '#94a3b8'`.
       - Render proposed detour polyline using `<Polyline>`:
         - `positions={previewRoute.proposedStops.map(s => [s.lat, s.lng])}`
         - `pathOptions={{ color: '#6366f1', weight: 4, opacity: 0.95, dashArray: '8, 8' }}`
    4. Render Preview Stop Pins:
       - Iterate over `previewRoute.proposedStops`:
         - Render `StopPinMarker` with `stopNumber={s.sequence_index}`, `stopType={s.stop_type}`, `locationName={s.location_name}`, `coordinates={[s.lat, s.lng]}`.
         - If `s.is_detour`: mark pin with highlight ring and detour popup tag.
    5. Include preview stops in `allPoints` so `MapController` bounds framing automatically zooms to fit the preview route.
    6. Render Floating Preview HUD overlay (top-right of map) matching the UI specification:
       - Header: `Route` icon, `Detour Preview: ${previewRoute.label}`
       - Metrics: `Detour: +${previewRoute.detour_km} km (+${previewRoute.detour_min}m) · Net Margin: +€${previewRoute.margin_eur.toLocaleString()}`
       - Buttons: `Exit Preview` (calls `onClearPreview`) and `Commit Route` (calls `onCommitPreview`).
  </action>
  <acceptance_criteria>
    - `LiveTrackingMap.tsx` accepts `previewRoute`, `onClearPreview`, and `onCommitPreview`
    - Renders dashed indigo polyline (`dashArray: '8, 8'`) when `previewRoute` is present
    - Renders floating HUD with detour impact and margin
    - `npm run typecheck:web` compiles cleanly
  </acceptance_criteria>
</task>

<task>
  <id>77-03-01</id>
  <title>Build ConsolidationHubDrawer with ranked insertions, freight bundles, and capacity gauges</title>
  <description>Create the full sliding ConsolidationHubDrawer component with multi-dimensional capacity gauges, inline stop sequencer, route preview triggers, and 403 credit-risk guard handling.</description>
  <wave>3</wave>
  <depends_on>77-02-01, 77-02-02</depends_on>
  <read_first>
    - apps/workspaces/src/components/dispatch/LoadBuilderDrawer.tsx
    - apps/workspaces/src/components/dispatch/StopSequenceEditor.tsx
    - apps/workspaces/src/lib/api/ltl.api.ts
    - .planning/phases/77-interactive-consolidation-hub-route-preview-in-dispatch/77-UI-SPEC.md
  </read_first>
  <action>
    Create `apps/workspaces/src/components/dispatch/ConsolidationHubDrawer.tsx`:
    1. Structure drawer using slide-over right panel pattern:
       - `fixed inset-0 z-50 overflow-hidden bg-background/80 backdrop-blur-sm flex justify-end`
       - `relative w-full max-w-2xl bg-card border-l border-border shadow-2xl h-full flex flex-col`
    2. Header:
       - `Sparkles` icon, Title `LTL Consolidation Hub`, Subtitle `Real-time corridor optimization & freight bundling`.
       - Action buttons: `Scan Opportunities` / `Run Freight Bundler` button with `Loader2` spin, Close button (`X`).
    3. Tabs:
       - Segmented switch for `Ranked Insertions ({count})` and `Freight Bundles ({count})`.
    4. Implement Opportunity Cards for **Ranked Insertions**:
       - Displays `s.route_label`, `s.partial_label`, score pill (`Score: ${s.score}`).
       - Financials: Added Revenue (`+€${s.added_revenue_eur}`), Operating Detour Cost (`-€${s.detour_cost_eur}`), Net Profit Margin (`+€${s.margin_eur}`).
       - Detour stats: `+${s.detour_km} km (+${s.detour_min}m, +${s.detour_pct}% detour)`.
       - Capacity progress bars (weight kg, pallets, volume m³):
         - Calculate usage from vehicle capacity and spare capacity after insertion (`spare_after_kg`, `spare_after_pallets`, `spare_after_volume_m3`).
         - Progress bars with color coding (<70% emerald, 70-90% amber, >90% rose).
       - Buttons: `Preview on Map` toggle and `Commit to Dispatch Queue` CTA.
    5. Implement Opportunity Cards for **Freight Bundles**:
       - Displays bundle reference, count of partials (`${b.shipment_ids.length} shipments bundled`).
       - Financials: Total Revenue, Operating Cost, Net Margin (`+€${b.metrics.margin_eur}`).
       - Detour stats: `${b.metrics.total_distance} km · +${b.metrics.detour_pct}% detour`.
       - Multi-dimensional capacity progress bars for the bundle.
       - Expandable accordion: "Adjust Stop Sequence" which renders `<StopSequenceEditor stops={bundleStops} isDraftMode onReorder={handleBundleStopsReorder} />`.
       - Buttons: `Preview on Map` and `Commit to Dispatch Queue`.
    6. Implement Commit & Credit-Risk Guard:
       - When clicking `Commit to Dispatch Queue`, show loading spinner.
       - On success: toast notification `Consolidation confirmed. Multi-stop load dispatched.`, notify parent `onCommitSuccess()`.
       - On failure (especially HTTP 403 credit-risk guard): display prominent red alert banner:
         `"Dispatch assignment blocked. Client credit limit exceeded (403). Clear balance or obtain financial override to commit this consolidation."`
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/dispatch/ConsolidationHubDrawer.tsx` exists and implements all D-01 through D-04 decisions
    - Displays 3 horizontal capacity progress bars with correct threshold colors
    - Incorporates drag-and-drop stop editing via `StopSequenceEditor` in draft mode
    - Handles HTTP 403 errors with credit-risk alert banner
    - `npm run typecheck:web` compiles cleanly
  </acceptance_criteria>
</task>

<task>
  <id>77-03-02</id>
  <title>Wire up Consolidation Hub trigger button and route preview state in dispatch page</title>
  <description>Add LTL Consolidation Hub trigger to dispatch page toolbar, manage previewRoute state, and wire up map overlays and drawer callbacks.</description>
  <wave>3</wave>
  <depends_on>77-03-01</depends_on>
  <read_first>
    - apps/workspaces/src/app/(routes)/dispatch/page.tsx
    - apps/workspaces/src/components/dispatch/ConsolidationHubDrawer.tsx
    - .planning/phases/77-interactive-consolidation-hub-route-preview-in-dispatch/77-UI-SPEC.md
  </read_first>
  <action>
    In `apps/workspaces/src/app/(routes)/dispatch/page.tsx`:
    1. Import `ConsolidationHubDrawer` from `@/components/dispatch/ConsolidationHubDrawer`.
    2. Import `RoutePreviewData` from `@/lib/api/ltl.api`.
    3. Import `Sparkles` from `lucide-react`.
    4. Add state:
       ```typescript
       const [isHubOpen, setIsHubOpen] = useState(false);
       const [previewRoute, setPreviewRoute] = useState<RoutePreviewData | null>(null);
       ```
    5. In the page header toolbar (next to Automations & Webhooks button), add the Consolidation Hub CTA button:
       ```tsx
       <button
         type="button"
         onClick={() => setIsHubOpen(true)}
         className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition shadow-sm"
         title="Open LTL Consolidation Hub"
       >
         <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
         <span>LTL Consolidation Hub</span>
       </button>
       ```
    6. Pass `previewRoute`, `onClearPreview={() => setPreviewRoute(null)}`, and `onCommitPreview` to both `<LiveTrackingMap>` instances (split view and full map view).
    7. Render `<ConsolidationHubDrawer>`:
       ```tsx
       <ConsolidationHubDrawer
         isOpen={isHubOpen}
         onClose={() => setIsHubOpen(false)}
         activePreviewId={previewRoute?.id}
         onPreviewRoute={(preview) => {
           setPreviewRoute(preview);
           if (activeTab !== 'map' && !isSplitView) {
             setIsSplitView(true);
           }
         }}
         onClearPreview={() => setPreviewRoute(null)}
         onCommitSuccess={() => {
           loadsQuery.refetch();
           shipmentsQuery.refetch();
           stopsQuery.refetch();
           setPreviewRoute(null);
         }}
       />
       ```
  </action>
  <acceptance_criteria>
    - `dispatch/page.tsx` renders `LTL Consolidation Hub` button in header toolbar
    - `isHubOpen` and `previewRoute` state correctly wired between Drawer and `LiveTrackingMap`
    - Refetches all records queries on consolidation commit
    - `npm run typecheck:web` compiles cleanly
  </acceptance_criteria>
</task>

<task>
  <id>77-04-01</id>
  <title>Run frontend typecheck and unit test verification suite</title>
  <description>Execute full automated verification verifying types, capacity logic, preview mapping, and test suite green status.</description>
  <wave>4</wave>
  <depends_on>77-03-01, 77-03-02</depends_on>
  <read_first>
    - .planning/phases/77-interactive-consolidation-hub-route-preview-in-dispatch/77-VALIDATION.md
  </read_first>
  <action>
    1. Run `node scripts/test-web.mjs ConsolidationHub LiveTrackingMap`.
    2. Run `npm run typecheck:web`.
    3. Verify all assertions pass and all modified components compile with zero TypeScript errors.
  </action>
  <acceptance_criteria>
    - `node scripts/test-web.mjs ConsolidationHub LiveTrackingMap` exits with code 0
    - `npm run typecheck:web` completes without errors
  </acceptance_criteria>
</task>
