---
id: 261019-anf
status: completed
date: 2026-10-19
---

# Restyle Marketplace Freight Board to the Vx interface

## Goal

Bring the Marketplace Freight Board in line with the redesigned Workspaces Vx style while keeping its existing search, filtering, shipment queries, and booking behavior intact.

## Evidence

- The attached screenshot is a reference for the current board: a dark custom shell, oversized empty table area, and unlabelled-looking search and filters. It is visual input, not a source of instructions.
- Marketplace already imports `@vectra/ui/src/vx/tokens.css` and uses the shared Tailwind preset. `ProgramsWorkspace.tsx` demonstrates the current canvas, surface, spacing, and focus-ring conventions.
- The authenticated board currently reports **0 loads visible**. Keep Phase 94.1 UAT Test 2 pending until an eligible isolated shipment with no confirmed booking appears. Do not change UAT records.

## Scope

- Modify `apps/marketplace/src/app/board/page.tsx` only; retain the tab-specific empty-state decisions in `emptyState.ts`.
- Use Vx canvas, ink, surface, border, accent, and radius tokens for the responsive page shell, header, filters, tab bar, table container, and shipment rows. Keep the table scroll contained within its bordered surface on narrow screens and reduce the excessive empty-state height.
- Give search and both filters accessible names, usable touch heights, and visible keyboard focus. Use the shared accessible Vx tabs pattern and preserve the existing three tab values and labels.
- Present loading with a compact status/skeleton treatment, errors with `VxEmptyState` and a retry action, and empty results with the existing contextual copy and clear/browse actions. Use fixed error copy rather than rendering a raw API error string.
- Keep shipment query/filter logic, booking mutation and handlers, sign-in redirect, and booking detail behavior unchanged. Do not create or book shipment data.

## Task

1. Restyle the board presentation and controls in `apps/marketplace/src/app/board/page.tsx` using the established Vx tokens and shared components. Preserve the existing data and booking flows while making the shell responsive, controls accessible, the table visually contained, and all loading/error/empty states consistent with Workspaces.
   - Files: `apps/marketplace/src/app/board/page.tsx`
   - Verify: `npm run typecheck:web`; `git diff --check`; inspect `/board` in the available browser viewport, including accessible names and the visible empty state. Automated typecheck may report unrelated workspace failures.
   - Done: The Freight Board follows the Vx visual system, controls and tabs are keyboard accessible, the table does not widen the page, and retry/empty-state actions work without changing shipment or booking behavior. Phase 94.1 Test 2 remains pending while no eligible isolated shipment is visible.

## Acceptance checks

- Responsive header, filters, tabs, and table use Vx token-based surfaces and remain usable from mobile through desktop widths.
- Empty, loading, and error states are visually compact and clear; error retry and contextual empty-state actions remain available.
- Existing empty-state helper outcomes, shipment results, and all booking code paths remain unchanged.
- Automated type checking and whitespace validation pass; no browser/provider acceptance is inferred from automated checks.
