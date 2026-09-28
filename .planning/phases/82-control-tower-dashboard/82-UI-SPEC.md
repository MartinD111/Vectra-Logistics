---
phase: 82
slug: control-tower-dashboard
status: draft
shadcn_initialized: false
preset: none
created: 2026-09-28
---

# Phase 82 — UI Design Contract: Control Tower Dashboard

> Visual and interaction contract for the Control Tower Dashboard tab in `/dispatch`.

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none (Tailwind CSS custom components) |
| Preset | not applicable |
| Component library | @vectra/ui + React custom primitives |
| Icon library | lucide-react (0.294.0) |
| Font | Inter / sans-serif |

---

## Spacing Scale

Declared values (multiples of 4):

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon gaps, badge padding |
| sm | 8px | Button gaps, card inner padding |
| md | 16px | Card content padding, lane header spacing |
| lg | 24px | Funnel column padding, metric card padding |
| xl | 32px | Dashboard section gaps |
| 2xl | 48px | Tab header separation |
| 3xl | 64px | Page bottom padding |

Exceptions: none

---

## Typography

| Role | Size | Weight | Line Height |
|------|------|--------|-------------|
| Body | 14px (text-sm) | 400 (normal) / 500 (medium) | 1.5 |
| Label | 12px (text-xs) | 500 (medium) / 600 (semibold) | 1.25 |
| Subheading | 16px (text-base) | 600 (semibold) | 1.35 |
| Heading | 20px (text-xl) | 700 (bold) | 1.25 |
| Metric Display | 28px (text-2xl) | 800 (extrabold) | 1.1 |

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `bg-white dark:bg-dark-bg` / `slate-50 dark:slate-900` | Page background, lane bodies |
| Secondary (30%) | `bg-white dark:bg-dark-card` / `border-slate-200 dark:border-dark-border` | Cards, metric widgets, slide-over drawer |
| Accent (10%) | `text-indigo-600 dark:text-indigo-400`, `bg-indigo-50 dark:bg-indigo-950/30` | Active timer badges, primary action buttons, active tab pill |
| Success | `text-emerald-600 dark:text-emerald-400`, `bg-emerald-50 dark:bg-emerald-950/30` | Booked loads, >10m timer state |
| Warning | `text-amber-600 dark:text-amber-400`, `bg-amber-50 dark:bg-amber-950/30` | Pending margin review, 5-10m timer state |
| Destructive | `text-rose-600 dark:text-rose-400`, `bg-rose-50 dark:bg-rose-950/30` | Force timeout, withdraw tender, <5m urgent timer state |

Accent reserved for: Primary action buttons ("Start Waterfall", "Approve & Start"), active tab selection, active timer highlights.

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary CTA (Active Tab) | Control Tower |
| Override CTA: Force Timeout | Skip to Next Carrier |
| Override CTA: Withdraw | Withdraw Tender |
| Override CTA: Extend | +15m Extend / +30m Extend |
| Margin Approval CTA | Approve Margin & Start Waterfall |
| Empty state heading (Lane) | No loads in this stage |
| Empty state body (Active) | Loads will appear here in real-time as autonomous offers are dispatched to carriers. |
| Error state | Unable to update tender: {message}. Please retry or check network connection. |
| Destructive confirmation: Withdraw | Withdraw Autonomous Tender: This will cancel the active offer and return the load to manual review. |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| @vectra/ui | Drawer, Modal, Button | approved |
| Custom Dispatch | ControlTowerView, ControlTowerFunnel, TenderCard, TenderDetailDrawer | internal |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved 2026-09-28
