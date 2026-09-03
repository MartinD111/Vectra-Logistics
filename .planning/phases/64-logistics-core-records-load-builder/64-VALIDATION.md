# Phase 64: Logistics Core Records & Load Builder - Validation Strategy

## 1. Goal-Backward Verification
**Goal:** Establish shipments, loads, and stop sequencing as first-class collection records with complete lifecycle states and manual status overrides.
- **DISPATCH-01 Verification:** Can create, query, and update shipments and loads with lifecycle states `draft`, `assigned`, `dispatched`, `in_transit`, `delivered`, `completed`, `cancelled`.
- **DISPATCH-02 Verification:** Can sequence stops for a load, reorder them (updating `sequence_index`), and manually override stop statuses (flagging `manual_override: true`).

## 2. Nyquist Validation Dimensions
- **D1 (Compile):** TypeScript checks pass in `apps/api` (`npx tsc --noEmit`) and `apps/workspaces` (`npm run build` or typecheck).
- **D2 (Runtime):** Express API boots cleanly without unhandled exceptions or import errors.
- **D3 (Tests):** `dispatch.service.test.ts` and `logistics_lifecycle.test.ts` pass cleanly with Node test runner.
- **D4 (Schema):** Migration `062_logistics_core_lifecycle.sql` applies successfully and idempotently.
- **D5 (UI State):** Dispatch workspace page renders loaded collections, displays the Load Builder, and allows stop reordering and overrides.
