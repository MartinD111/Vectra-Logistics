---
phase: 67
slug: interactive-fleet-dispatch-map
status: approved
reviewed_at: 2026-09-03
shadcn_initialized: false
preset: none
created: 2026-09-03
---

# Phase 67 — UI Design Contract

> Visual and interaction contract for Interactive Fleet & Dispatch Map (TELEM-04).

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none |
| Component library | Custom Tailwind CSS components + Leaflet 1.9.4 / react-leaflet 4.2.1 |
| Icon library | lucide-react 0.294.0 (`Truck`, `MapPin`, `Navigation`, `Clock`, `AlertTriangle`, `CheckCircle2`, `PackageCheck`, `Layers`, `Maximize2`, `Minimize2`, `ChevronRight`) |
| Font | Inter (`next/font`) |

---

## Spacing Scale

Declared values (multiples of 4):

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon gaps, badge padding, marker offsets |
| sm | 8px | Button padding, popup internal gaps |
| md | 16px | Card padding, toolbar gaps, split-view dividers |
| lg | 24px | Section padding, drawer content padding |
| xl | 32px | Map viewport padding, overlay margins |
| 2xl | 48px | Page margins, empty state padding |
| 3xl | 64px | Full-height map minimum boundaries |

Exceptions: Leaflet marker icon anchors ([16, 16] or [24, 24] px).

---

## Typography

| Role | Size | Weight | Line Height | Usage |
|------|------|--------|-------------|-------|
| Body | 14px | 400 | 1.5 | Popup details, stop addresses, drawer descriptions |
| Label | 11px | 600 | 1.2 | AETR compliance badges, speed badges, stop numbers |
| Heading | 16px | 700 | 1.2 | Vehicle plates in popups, drawer section headers |
| Display | 20px | 700 | 1.1 | Dispatch page tab headings, map mode titles |

---

## Color & Visual Tokens

| Role | Light Value | Dark Value | Usage |
|------|-------------|------------|-------|
| Dominant (60%) | `#ffffff` | `#0f172a` (slate-900) | Main background, map container borders, table backgrounds |
| Secondary (30%) | `#f8fafc` (slate-50) | `#1e293b` (slate-800) | Popup cards, unlocated drawer panel, control overlays |
| Accent Primary (10%) | `#3b82f6` (blue-500) | `#60a5fa` (blue-400) | Active corridor polyline, selected load border, inspect CTA |
| Success / On-Time | `#10b981` (emerald-500) | `#34d399` (emerald-400) | In-transit moving vehicle marker, AETR OK badge, pickup stop |
| Warning / Rest Soon | `#f59e0b` (amber-500) | `#fbbf24` (amber-400) | Stopped vehicle, AETR warning (<= 30 min to break), delivery stop |
| Violation / Overdue | `#ef4444` (red-500) | `#f87171` (red-400) | AETR violation, overdue stop, disconnected signal alert |

---

## Corridor Polyline & Stop Pin Specs

### Corridor Polyline Legs
- **Completed Leg**: `#94a3b8` (slate-400), solid `3px` stroke width, `opacity: 0.6`.
- **Active In-Transit Leg**: `#3b82f6` (blue-500), dashed `4px` stroke width (`dashArray: "8, 8"`), `opacity: 0.9`.
- **Upcoming Pending Leg**: `#cbd5e1` (slate-300), dotted `2px` stroke width (`dashArray: "4, 6"`), `opacity: 0.5`.

### Numbered Stop Pins
- Numbered circular badge `24x24px` with sequence number (1, 2, 3...).
- **Pickup Stop**: Emerald border (`border-emerald-500`), white background, text `text-emerald-700`.
- **Delivery Stop**: Blue border (`border-blue-500`), white background, text `text-blue-700`.
- **Stop State**:
  - `departed` / `delivered`: Opacity 60%, checkmark icon badge.
  - `arrived`: Pulsing emerald border ring.
  - `pending`: Clean solid border.

---

## Vehicle Marker & Interactive Popup

### Vehicle Marker DivIcon
- Dimensions: `36x36px` circular badge.
- Outer ring: 3px solid border colored by vehicle state (emerald for moving/ok, amber for rest warning, rose for violation).
- Center: Truck icon with directional heading arrow (if bearing available) or plate label pill.

### Interactive Popup Content
1. **Header**: Vehicle Plate (bold, 14px) + Speed badge (e.g. `78 km/h`) + Trip Status badge.
2. **Driver & AETR Section**:
   - Driver Name + Mini `TachographRing` (28x28px arc).
   - AETR Badge: `AETR OK` (emerald) / `Rest in 24m` (amber) / `AETR VIOLATION` (rose).
3. **Corridor Info**:
   - Route: `Koper → Munich` (with progress bar).
   - ETA: Timestamp string (e.g. `14:30 Today`).
4. **Action**:
   - Button: `Inspect Load` (Primary blue, full width, opens `LoadBuilderDrawer` for the load).

---

## Unlocated Loads Floating Drawer

- **Trigger Pill**: Floating in bottom-left or top-right of map:
  - Style: `bg-slate-900/90 text-white px-3 py-1.5 rounded-full text-xs font-semibold shadow-lg backdrop-blur flex items-center gap-2 border border-slate-700`.
  - Copy: `⚠️ 2 Loads Without GPS`
- **Expanded Drawer Panel**:
  - Width: `320px` floating slide-out panel inside map viewport.
  - Content: List of active loads without coordinates, showing Load #, Origin/Dest text, assigned driver/carrier, and a `NO GPS FIX` pill badge.
  - CTA on each row: `Inspect` button opening `LoadBuilderDrawer`.

---

## Copywriting Contract

| Element | Exact Copy |
|---------|------------|
| Primary CTA | `Inspect Load` |
| View Toggle | `Split View` / `Table Only` |
| Tab Header | `Live Fleet Map` |
| Empty State Heading | `No Active Vehicle GPS Signals` |
| Empty State Body | `Live coordinates will appear when Samsara or Geotab connectors transmit fixes, or simulated demo vehicles are active.` |
| Unlocated Trigger | `{N} Loads Without GPS` |
| Fallback Badge | `NO GPS FIX` |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved 2026-09-03