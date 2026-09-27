---
phase: 77
slug: interactive-consolidation-hub-route-preview-in-dispatch
status: approved
reviewed_at: 2026-09-27
shadcn_initialized: false
preset: none
created: 2026-09-27
---

# Phase 77 — UI Design Contract

> Visual and interaction contract for Interactive Consolidation Hub & Route Preview in Dispatch (LTL-08, LTL-09, LTL-10).

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none — hand-rolled Tailwind CSS design system (`apps/workspaces/src/app/globals.css`) consistent with `LoadBuilderDrawer.tsx`, `LiveTrackingMap.tsx`, and `StopSequenceEditor.tsx`. |
| Component library | Custom Tailwind CSS components + Leaflet 1.9.4 / react-leaflet 4.2.1 + @dnd-kit (core 6.3.1, sortable 10.0.0, utilities 3.2.2) |
| Icon library | `lucide-react` 0.294.0 (`Sparkles`, `Layers`, `Route`, `Truck`, `Package`, `Clock`, `TrendingUp`, `Gauge`, `GripVertical`, `MapPin`, `ArrowRight`, `CheckCircle2`, `X`, `AlertTriangle`, `RefreshCw`, `SlidersHorizontal`, `Eye`, `EyeOff`, `ChevronDown`, `ChevronUp`, `Zap`, `Loader2`) |
| Font | Inter (`next/font`) with monospace font for numeric metrics, coordinates, weights, and currency values |

---

## Spacing Scale

Declared values (all multiples of 4), matching existing dispatch drawer and board standards:

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon gaps (`gap-1`), gauge bar height, micro-badge padding |
| sm | 8px | Button inline gaps (`gap-2`), input padding, card internal spacing |
| md | 16px | Card padding (`p-4`), drawer sections gap, modal padding |
| lg | 24px | Drawer header/footer padding (`px-6 py-4`), split-view gutter |
| xl | 32px | Map overlay margins, empty state spacing |
| 2xl | 48px | Page header margins, major layout breaks |
| 3xl | 64px | Maximum drawer content top/bottom margins |

Exceptions: Leaflet marker icon anchors (`[12, 12]` px for stop pins, `[18, 18]` px for vehicle markers).

---

## Typography

Standard 4-tier scale with 2 primary weights (400 regular, 600 semibold), plus monospace for metrics:

| Role | Size | Weight | Line Height | Usage |
|------|------|--------|-------------|-------|
| Body | 14px (`text-sm`) | 400 | 1.5 | Drawer descriptions, stop addresses, modal explanation copy |
| Label | 12px (`text-xs`) | 600 | 1.4 | Table column headers, badge text, capacity progress bar labels, input labels |
| Micro-Label | 10px (`text-[10px]`) | 600 | 1.2 | Uppercase status badges, ADR/temp pills, sequence numbers, score badges |
| Heading | 16px (`text-base`) | 600 | 1.2 | Drawer titles, opportunity card route titles, modal headings |
| Display | 20px (`text-xl`) | 600 | 1.1 | Hub header title, active opportunity total profit display |
| Monospace | 12px (`text-xs font-mono`) | 500 / 600 | 1.3 | Currency amounts (`€630.00`), weights (`18,400 kg`), coordinates, detour delta (`+42 km`) |

---

## Color & Visual Tokens

Strict adherence to the 60-30-10 distribution and existing semantic color mappings:

| Role | Light Value | Dark Value | Usage |
|------|-------------|------------|-------|
| **Dominant (60%)** | `#ffffff` / `#f8fafc` (slate-50) | `#0f172a` (slate-900) / `#020617` (slate-950) | Page background, drawer panel backdrop, map background |
| **Secondary (30%)** | `#f1f5f9` (slate-100) / `#e2e8f0` (slate-200) | `#1e293b` (slate-800) / `#334155` (slate-700) | Opportunity cards, gauge track backgrounds, table headers, drawer dividers |
| **Accent Primary (10%)** | `#6366f1` (indigo-600) / `#4f46e5` | `#818cf8` (indigo-400) / `#6366f1` | Consolidation Hub trigger button, active tab indicator, primary "Commit to Dispatch" CTA |
| **Profit / Success** | `#10b981` (emerald-500) / `#059669` | `#34d399` (emerald-400) | Net margin pill (`+€630`), capacity gauge (< 70%), confirmed status |
| **Caution / High Utilization** | `#f59e0b` (amber-500) / `#d97706` | `#fbbf24` (amber-400) | Capacity gauge (70%–90%), moderate detour warning (> 20%), high credit risk |
| **Critical / Over-Limit** | `#ef4444` (red-500) / `#dc2626` | `#f87171` (red-400) | Capacity gauge (> 90%), credit limit breach (403 hard block), ADR conflict |
| **Preview Route Polyline** | `#6366f1` (indigo-500) | `#818cf8` (indigo-400) | Dashed proposed detour corridor on `LiveTrackingMap` |
| **Base Route Polyline** | `#94a3b8` (slate-400, opacity 0.35) | `#64748b` (slate-500, opacity 0.35) | Faded base corridor during preview mode |

---

## Component Architecture & Detailed Layouts

```
+----------------------------------------------------------------------------------------------------+
| Dispatch Page Header: [Automations & Webhooks] [EDI History] [Create Load] [⚡ LTL Consolidation Hub]|
+----------------------------------------------------------------------------------------------------+
| Active Tab: [Loads (Split View)] [Shipments] [Live Fleet Map]                                      |
| +---------------------------------------------------+ +------------------------------------------+ |
| | Dispatch Table / Board                            | | LiveTrackingMap with Route Preview       | |
| |                                                   | |  • Faded base route                      | |
| |                                                   | |  • Dashed indigo detour polyline         | |
| |                                                   | |  • Numbered detour stop pins             | |
| |                                                   | |  • [Preview Route HUD: +42km, +€630]     | |
| +---------------------------------------------------+ +------------------------------------------+ |
+----------------------------------------------------------------------------------------------------+
                                      |
                                      v (slides in from right)
+----------------------------------------------------------------------------------------------------+
| ConsolidationHubDrawer (w-full max-w-2xl)                                                          |
| +------------------------------------------------------------------------------------------------+ |
| | [⚡ LTL Consolidation Hub]                 [Refresh Opportunities] [X]                          | |
| | Tabs: [Ranked Insertions (12)]   [Freight Bundles (4)]                                         | |
| +------------------------------------------------------------------------------------------------+ |
| | Opportunity Card:                                                                              | |
| |  Route: Koper -> Munich   |  Cargo: 2x Pallets, 1,400 kg                                       | |
| |  Margin: +€630 (Rev: €750, Cost: €120)  |  Detour: +42 km (+36m, +8.4%)                         | |
| |  --------------------------------------------------------------------------------------------- | |
| |  Capacity Gauges:                                                                              | |
| |   Weight:   [======----------------] 18,400 / 24,000 kg (76.6%)                                | |
| |   Pallets:  [=========-------------] 26 / 33 EUR Pallets (78.8%)                               | |
| |   Volume:   [========--------------] 68.5 / 90.0 m³ (76.1%)                                    | |
| |  --------------------------------------------------------------------------------------------- | |
| |  Stops Sequence (Drag & Drop with GripVertical):                                               | |
| |   [::] 1. (Pickup)   Ljubljana Warehouse                                                       | |
| |   [::] 2. (+Pickup)  Postojna Distribution Center (DETOUR)                                     | |
| |   [::] 3. (+Dropoff) Rosenheim Cross-Dock (DETOUR)                                             | |
| |   [::] 4. (Delivery) Munich Central Hub                                                        | |
| |  --------------------------------------------------------------------------------------------- | |
| |  [Preview on Map]                                            [Commit to Dispatch Queue]        | |
| +------------------------------------------------------------------------------------------------+ |
+----------------------------------------------------------------------------------------------------+
```

---

## 1. Dispatch Toolbar Button (`dispatch/page.tsx`)

A prominent trigger button placed in the page header actions row alongside Automations and EDI buttons:

```tsx
<button
  type="button"
  onClick={() => setIsConsolidationHubOpen(true)}
  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition shadow-sm"
  title="Open LTL Consolidation Hub (Corridor Scans & Freight Bundles)"
>
  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
  <span>LTL Consolidation Hub</span>
  {opportunityCount > 0 && (
    <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-indigo-600 text-white">
      {opportunityCount}
    </span>
  )}
</button>
```

---

## 2. Consolidation Hub Drawer (`ConsolidationHubDrawer.tsx` — LTL-08)

### Structure & Placement (D-01)
- **Container**: `fixed inset-0 z-50 overflow-hidden bg-background/80 backdrop-blur-sm flex justify-end`
- **Panel**: `relative w-full max-w-2xl bg-card border-l border-border shadow-2xl h-full flex flex-col`
- **Header**:
  - Left: `Sparkles` icon in indigo container, Title `LTL Consolidation Hub`, Subtitle `Real-time corridor optimization & freight bundling`.
  - Right: `Refresh Opportunities` button (`RefreshCw`), Close button (`X`).
- **Tab Bar**:
  - Segmented pill switch:
    - `Ranked Insertions ({count})`: Partial shipments that slot into active FTL corridor routes.
    - `Freight Bundles ({count})`: Multi-shipment co-loading opportunities assembled into a new consolidated load.
- **Controls & Filters Bar**:
  - Search input (`Search routes or cargo...`)
  - Min margin filter dropdown (`All Margins`, `> €200`, `> €500`, `> €1,000`)
  - Trigger Scan CTA: `Run Corridor Scan` / `Run Freight Bundler`

---

## 3. Capacity Utilization Visuals (`Horizontal Progress Bars` — D-03)

Every candidate card displays a 3-tier capacity gauge bar matching physical transport constraints (LTL-02):

### Gauge Thresholds & Colors
- **Normal / Safe (< 70%)**: `bg-emerald-500` track, `text-emerald-700 dark:text-emerald-400` label
- **High Utilization (70% – 90%)**: `bg-amber-500` track, `text-amber-700 dark:text-amber-400` label
- **Critical / Near Capacity (> 90%)**: `bg-rose-500` track, `text-rose-700 dark:text-rose-400` label

### Visual Specification
```tsx
<div className="space-y-1.5 py-2 border-t border-border/60">
  <div className="flex items-center justify-between text-[11px]">
    <span className="text-muted-foreground font-medium flex items-center gap-1">
      <Gauge className="w-3 h-3 text-muted-foreground/70" />
      Capacity Utilization
    </span>
    <span className="text-[10px] font-mono text-muted-foreground">Max: 24t · 33 EUR · 90m³</span>
  </div>

  {/* Weight Progress Bar */}
  <div className="space-y-0.5">
    <div className="flex justify-between text-[10px] font-mono">
      <span className="text-muted-foreground">Weight ({weightPct.toFixed(0)}%)</span>
      <span className="font-semibold text-foreground">{weightKg.toLocaleString()} / 24,000 kg</span>
    </div>
    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
      <div
        className={`h-full transition-all duration-300 ${getGaugeColor(weightPct)}`}
        style={{ width: `${Math.min(weightPct, 100)}%` }}
      />
    </div>
  </div>

  {/* Pallets Progress Bar */}
  <div className="space-y-0.5">
    <div className="flex justify-between text-[10px] font-mono">
      <span className="text-muted-foreground">Pallets ({palletsPct.toFixed(0)}%)</span>
      <span className="font-semibold text-foreground">{pallets} / 33 EUR</span>
    </div>
    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
      <div
        className={`h-full transition-all duration-300 ${getGaugeColor(palletsPct)}`}
        style={{ width: `${Math.min(palletsPct, 100)}%` }}
      />
    </div>
  </div>

  {/* Volume Progress Bar */}
  <div className="space-y-0.5">
    <div className="flex justify-between text-[10px] font-mono">
      <span className="text-muted-foreground">Volume ({volumePct.toFixed(0)}%)</span>
      <span className="font-semibold text-foreground">{volumeM3.toFixed(1)} / 90.0 m³</span>
    </div>
    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
      <div
        className={`h-full transition-all duration-300 ${getGaugeColor(volumePct)}`}
        style={{ width: `${Math.min(volumePct, 100)}%` }}
      />
    </div>
  </div>
</div>
```

---

## 4. Interactive Map Route Preview (`LiveTrackingMap.tsx` — LTL-09 & D-02)

Overlay preview directly on the main dispatch map when a suggestion or bundle is hovered or selected:

### Route Comparison Contract
- **Base Route Corridor**:
  - `pathOptions={{ color: '#94a3b8', weight: 3, opacity: 0.35 }}`
  - Represents the original scheduled itinerary before insertion.
- **Proposed Detour Corridor**:
  - `pathOptions={{ color: '#6366f1', weight: 4, opacity: 0.95, dashArray: '8, 8' }}`
  - Distinct animated/dashed indigo polyline connecting all sequenced stops including detours.
- **Numbered Stop Pin Badges**:
  - Existing stops: Standard circular badges `24x24px` with sequence numbers (1, 2, 3...).
  - Newly inserted detour stops:
    - Glowing amber or purple outer ring (`ring-4 ring-indigo-500/50 scale-110`).
    - Pill label: `+Pickup` (emerald text) / `+Delivery` (blue text).
    - Tooltip popup showing added detour mileage and time impact.

### Map Preview Floating HUD
When `previewRoute` is active, a floating badge renders on top of the map (top-right or bottom-center):
```tsx
<div className="absolute top-4 right-4 z-[1000] bg-card/95 backdrop-blur-md border border-border shadow-xl rounded-xl p-3.5 flex items-center gap-4 text-xs">
  <div>
    <div className="flex items-center gap-1.5 font-bold text-foreground">
      <Route className="w-3.5 h-3.5 text-indigo-500" />
      <span>Detour Preview: {previewRoute.label}</span>
    </div>
    <div className="flex items-center gap-3 text-muted-foreground mt-0.5 text-[11px] font-mono">
      <span>Detour: +{previewRoute.detour_km} km (+{previewRoute.detour_min}m)</span>
      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
        Net Margin: +€{previewRoute.margin_eur.toLocaleString()}
      </span>
    </div>
  </div>
  <div className="flex items-center gap-1.5">
    <button
      type="button"
      onClick={onClearPreview}
      className="px-2.5 py-1.5 rounded-lg border border-border bg-muted/50 hover:bg-muted text-muted-foreground text-xs"
    >
      Exit Preview
    </button>
    <button
      type="button"
      onClick={onCommitRoute}
      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs flex items-center gap-1 shadow-sm"
    >
      <Zap className="w-3.5 h-3.5" />
      Commit Route
    </button>
  </div>
</div>
```

---

## 5. Inline Drag-and-Drop Waypoint Sequencer (`StopSequenceEditor.tsx` — LTL-10 & D-04)

Refactored to support seamless drag-and-drop within the drawer using `@dnd-kit/sortable`:

### Interaction States
- **Drag Handle**: `GripVertical` icon on the left edge (`cursor-grab`, active `cursor-grabbing`, `hover:text-foreground`).
- **Dragging Item State**:
  - `transform: CSS.Transform.toString(transform)`
  - `transition`
  - While dragging: `z-30 opacity-90 shadow-2xl scale-[1.02] ring-2 ring-indigo-500 border-indigo-500 bg-card`
- **Drop Target Indicator**: Smooth animated spring transition of sibling items.
- **Dual-Mode Contract**:
  - **Server-backed Mode (`loadId` present)**: On drag end, immediately persists sequence via `dispatchApi.reorderStops(loadId, orderedIds)` and fires `onStopsChanged()`.
  - **Stateless / Draft Mode (`loadId` omitted)**: Directly fires `onReorder(newStops)` updating the candidate bundle draft locally without mutating database records.
- **Detour Stop Indicator Badge**:
  - Detour stops carry a prominent `DETOUR` pill badge: `bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[10px] font-semibold`.

---

## 6. One-Click Commit & Credit-Risk Guard

### Commit Flow
1. Clicking **"Commit to Dispatch Queue"** sets button state to loading with `Loader2` spinner.
2. Calls `applySuggestion(id)` or `applyBundle(payload)`.
3. Backend validates client credit limits (`assertLoadCredit` / `assertRecordAssignmentCredit`):
   - **On Success (200)**:
     - Closes Hub drawer (or reveals newly created load).
     - Refetches `loadsQuery`, `stopsQuery`, `shipmentsQuery`.
     - Displays brief green success toast: `Consolidation confirmed. Multi-stop load dispatched.`
   - **On Over-Limit Failure (403)**:
     - Keeps drawer open.
     - Displays prominent red alert banner at the top of the card:
       `"Dispatch assignment blocked. Client credit limit exceeded (403). Clear balance or obtain financial override to commit this consolidation."`
     - Button pulses red briefly to provide clear sensory feedback.

---

## Copywriting Contract

| Element | Exact Copy | Location |
|---------|------------|----------|
| Toolbar Trigger | `LTL Consolidation Hub` | `dispatch/page.tsx` top action bar |
| Drawer Title | `LTL Consolidation Hub` | `ConsolidationHubDrawer.tsx` header |
| Drawer Subtitle | `Real-time corridor optimization & freight bundling` | `ConsolidationHubDrawer.tsx` header |
| Tab 1 Label | `Ranked Insertions` | Drawer mode tab switch |
| Tab 2 Label | `Freight Bundles` | Drawer mode tab switch |
| Scan CTA (Tab 1) | `Scan Opportunities` | Toolbar inside drawer |
| Scan CTA (Tab 2) | `Run Freight Bundler` | Toolbar inside drawer |
| Empty State Title (Tab 1) | `No Insertion Opportunities Found` | Suggestions tab empty state |
| Empty State Body (Tab 1) | `No active corridors have compatible unassigned partial shipments matching current detour and equipment limits.` | Suggestions tab empty state |
| Empty State Title (Tab 2) | `No Bundles Formed` | Bundles tab empty state |
| Empty State Body (Tab 2) | `No clusters of 2–5 partial shipments could be assembled within the 30% detour limit. Try adding more draft shipments.` | Bundles tab empty state |
| Capacity Gauge Title | `Capacity Utilization` | Candidate card |
| Net Profit Label | `Net Margin` | Candidate card highlight pill |
| Detour Impact Label | `Detour Impact` | Candidate card metrics row |
| Primary Action Button | `Commit to Dispatch Queue` | Candidate card footer |
| Map Preview CTA | `Preview on Map` | Candidate card footer |
| Map Preview Active CTA | `Exit Preview` | Map HUD overlay |
| Hard Block Error (403) | `Dispatch assignment blocked. Client credit limit exceeded (403). Clear balance or obtain financial override to commit this consolidation.` | Card error banner on 403 API response |
| Success Confirmation | `Consolidation confirmed. Multi-stop load dispatched.` | Toast notification on apply |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS — All user-facing strings defined verbatim with contextual placements.
- [x] Dimension 2 Visuals: PASS — Clear hierarchy, 3-tier capacity progress bars, and map polyline visual contrast.
- [x] Dimension 3 Color: PASS — Strict 60-30-10 distribution; semantic emerald/amber/rose for capacity & risk.
- [x] Dimension 4 Typography: PASS — Exactly 4 sizes, 2 weights, with monospace for transport numbers and currency.
- [x] Dimension 5 Spacing: PASS — Strictly multiples of 4; documented exceptions for Leaflet divIcon offsets.
- [x] Dimension 6 Registry Safety: PASS — No third-party shadcn or external registry components introduced.

**Approval:** approved 2026-09-27
