---
phase: 65
slug: credit-risk-semaphore-dispatch-guard
status: approved
reviewed_at: 2026-09-03
shadcn_initialized: false
preset: none
created: 2026-09-03
---

# Phase 65 — UI Design Contract

> Visual and interaction contract for Credit-Risk Semaphore & Dispatch Guard.

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none |
| Component library | Custom Tailwind CSS components |
| Icon library | lucide-react 0.294.0 (`ShieldAlert`, `CheckCircle2`, `AlertTriangle`, `Lock`, `Truck`) |
| Font | Inter (`next/font`) |

---

## Visual States for CreditRiskSemaphore

| State | Background & Border | Icons & Text | Badge Label | Behavior |
|-------|---------------------|--------------|-------------|----------|
| **Approved (Green)** | `bg-emerald-500/10 backdrop-blur-md border-emerald-500/20` | `text-emerald-900 dark:text-emerald-200`, `CheckCircle2` | `APPROVED` (solid emerald) | Allows dispatch assignment. Full form active. |
| **Warning / Caution (Amber)** | `bg-amber-500/15 backdrop-blur-md border-amber-500/30` | `text-amber-900 dark:text-amber-200`, `AlertTriangle` | `CAUTION / HIGH RISK` (solid amber) | Utilization ≥ 80% or overdue invoices. Warns dispatcher but permits assignment. |
| **Hard Blocked (Red)** | `bg-red-500/15 backdrop-blur-md border-red-500/30` | `text-red-900 dark:text-red-200`, `ShieldAlert` | `HARD BLOCKED (403)` (solid red) | Projected total > credit limit. Disables "Assign" button with pulsing ring on rejection. |

---

## Micro-copy & Math Breakdown

- **Math Breakdown Row:** `Outstanding €X.XX + Load €Y.YY = Projected €Z.ZZ [≤ / >] Limit €L.LL`
- **Blocked Copy:** "Dispatch assignment hard-blocked. Outstanding €X.XX + €Y.YY exceeds credit limit €L.LL. Clear pending balance or raise credit limit to proceed."
- **Amber Warning Copy:** "High credit utilization (≥ 80%) or overdue invoices detected. Exercise caution before confirming dispatch assignment."

---

## Component Placements

1. **`LoadBuilderDrawer.tsx`**:
   - Inserted in the "Assignment & Assets" section directly beneath Client selection and Load Rate inputs.
   - Updates dynamically as the selected client or rate changes.
   - When in Red state, the "Assign & Save" button is disabled: `disabled={isOverLimit}`.
2. **`LoadAssignmentModal.tsx`**:
   - Centered modal dialog triggered from table quick-actions.
   - Displays prominent toast banner on 403 API response with animated shake / pulse.
3. **`/dispatch` Loads Table**:
   - New badge in Client / Status column indicating client credit health (`Approved`, `Caution`, `Over-Limit`).
