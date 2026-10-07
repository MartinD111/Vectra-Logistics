---
phase: 01
slug: correctness-persistence-ai-access-baseline
status: approved
shadcn_initialized: false
preset: none
created: 2026-10-07
reviewed_at: 2026-10-07
---

# Phase 01 — UI Design Contract

> Visual and interaction contract for the Phase 1 page-save feedback. This phase preserves the existing project-page layout and specifies only the save status and retry surface.

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none — use the existing Workspaces design system |
| Preset | not applicable; shadcn was not initialized |
| Component library | Existing Workspaces components and Tailwind utilities; no shadcn/Radix layer |
| Icon library | lucide-react (`CheckCircle2`, `Loader2`) |
| Font | Existing Workspaces sans-serif stack; no phase-specific font change |

The Workspaces tokens in `apps/workspaces/src/app/globals.css` define a quiet canvas, white paper surface, muted text, border, and green accent. Preserve those tokens and the current project-page toolbar placement. Do not introduce a canvas redesign or new save panel.

Within the toolbar, the save status is the primary visual anchor: keep its label and state icon grouped and immediately legible before the secondary page actions. The toolbar remains utility-level UI, visually subordinate to the page title and canvas content; it must not compete with the page itself for attention.

---

## Spacing Scale

Declared values (multiples of 4), aligned with the existing Tailwind spacing utilities:

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Gap between status icon and label |
| sm | 8px | Toolbar status/action spacing and alert action spacing |
| md | 16px | Alert block separation from page content |
| lg | 24px | Section padding where existing page layout uses it |
| xl | 32px | Existing page content gaps |
| 2xl | 48px | Existing major section breaks |
| 3xl | 64px | Existing page-level spacing |

Exceptions: Retry button retains a 44px minimum hit target as already implemented; this is a minimum dimension, not a spacing token.

---

## Typography

Use the existing sans-serif font and Tailwind text sizing. The save UI uses body and label styles; larger sizes remain shared scale values and do not add headings to this phase.

| Role | Size | Weight | Line Height |
|------|------|--------|-------------|
| Body | 14px | 400 | 1.5 |
| Label | 12px | 400 | 1.5 |
| Heading | 20px | 600 | 1.2 |
| Display | 28px | 600 | 1.2 |

Allowed weights in this contract: regular (400) and semibold (600). Save status and error copy use 14px; the retry action uses 14px semibold.

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `#f5f7f8` light / `#111822` dark | Existing page canvas behind the project-page content |
| Secondary (30%) | `#ffffff` light / `#18202b` dark | Existing paper/card surfaces around the toolbar and page |
| Accent (10%) | `#16804a` | Saved check icon and Retry save action/focus treatment only |
| Destructive | `#b91c1c` light / `#f87171` dark | Unsaved error status and inline save error only |

Accent reserved for: the Saved check icon, the Retry save action, and its keyboard focus ring. Do not use green for every interactive element. Error color is reserved for save failure feedback.

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary CTA | `Retry save` |
| Empty state heading | Not applicable — this phase adds no empty state to the page editor. |
| Empty state body | Not applicable — the save feedback is attached to an existing page editor. |
| Error state | `Changes could not be saved. Your draft is still here. Retry saving.` |
| Destructive confirmation | None — save retry is non-destructive. |

### Save Status and Interaction

- **Pending:** Show `Unsaved changes` in the toolbar as soon as an edit is queued. Do not show Saved until the latest edit revision is acknowledged by the server.
- **Saving:** Show the `Loader2` icon with `Saving…`. Keep the page editable and retain the current draft.
- **Saved:** Show the `CheckCircle2` icon with `Saved` only when the latest revision succeeds. Never show it for an older response after a newer edit.
- **Error:** Keep `Unsaved changes` visible in the toolbar and show the inline error copy in an element with `role="alert"`. Preserve the draft.
- **Retry:** Render `Retry save` as a keyboard-operable button under the error copy. It retries the queued draft; success returns to Saved, and failure leaves the error and draft available for another retry or subsequent edit.
- **Page/session change:** Do not carry a prior page's save status into another page or signed-in session. Initial page hydration must not claim a save occurred.
- The toolbar status uses `role="status"` with polite live announcements. The inline failure uses `role="alert"` so a save failure is announced promptly.
- Keep the retry button's existing minimum 44px hit target and visible keyboard focus indicator.

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | none | not initialized; not applicable |
| Third-party registries | none | none used |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved 2026-10-07
