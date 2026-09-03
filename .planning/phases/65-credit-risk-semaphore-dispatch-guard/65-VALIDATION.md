# Phase 65: Credit-Risk Semaphore & Dispatch Guard - Validation Strategy

## 1. Goal-Backward Verification
**Goal:** Prevent dispatching loads to clients exceeding credit limits or carrying prohibitive credit risk (403 + visual indicator).
- **DISPATCH-03 Verification (UI Semaphore):** When an at-risk or over-limit client is selected in the dispatch load builder or assignment modal, the `CreditRiskSemaphore` displays a prominent red frosted-glass warning banner, calculates the projected total against credit limit, and disables assignment.
- **DISPATCH-03 Verification (API Guard):** The `action.load.assign` action rejects over-limit assignments with an explicit HTTP 403 error and updates the load record to `assigned` on successful assignment.

## 2. Nyquist Validation Dimensions
- **D1 (Compile):** TypeScript checks pass in `apps/api` (`npx tsc --noEmit`) and component integrity in `apps/workspaces`.
- **D2 (Runtime):** `action.load.assign` executes within the existing actions architecture without regressing existing action kinds.
- **D3 (Tests):** `actions.handlers.test.ts` passes with Node test runner:
  `node --require ts-node/register --test src/domains/actions/actions.handlers.test.ts`
- **D4 (Security):** Unconditional credit check in backend handler prevents client-side bypass of disabled form buttons.
- **D5 (UI State):** `CreditRiskSemaphore` renders 3 visual states (Green Approved, Amber Caution, Red Frosted Glass Hard Block) and accurately reflects math calculations.
