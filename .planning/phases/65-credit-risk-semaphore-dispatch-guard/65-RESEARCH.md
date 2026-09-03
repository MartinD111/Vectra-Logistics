# Phase 65: Credit-Risk Semaphore & Dispatch Guard - Research

## Context and Goal
The goal of Phase 65 is to prevent dispatching loads to clients exceeding credit limits or carrying prohibitive credit risk. It fulfills requirement `DISPATCH-03` and implements:
1. A prominent visual semaphore indicator (with red frosted glass styling) when an at-risk or over-limit client is selected.
2. Hard-block rejection of over-limit load assignments at the API level with an explicit HTTP 403 error via `action.load.assign`.

## Existing Code & Architecture Analysis

### Backend Action Guard
- **`apps/api/src/domains/actions/actions.handlers.ts`**:
  The `action.load.assign` handler already checks:
  ```typescript
  if (clientId) {
    await invoicingService.assertCreditOk(clientId, companyId, loadAmount);
  }
  ```
- **`apps/api/src/domains/billing/invoicing.service.ts`**:
  `assertCreditOk(clientId, companyId, amount)` calculates:
  `client.outstanding_balance + effectiveAmount > client.credit_limit`
  and throws `new AppError(403, 'Credit limit exceeded for ...')`.
- **Gap & Enhancement**:
  When `action.load.assign` succeeds and `input.load_id` is provided, update the load record in `collection_records` to transition status from `draft` to `assigned`, and store `client`, `agreed_rate`, `carrier`, and `driver`.

### Risk Computation & Semaphore Model
- **`apps/api/src/domains/kpi/evaluators/creditRisk.evaluator.ts`**:
  `computeCreditRiskDetail` defines pure risk computation:
  - `utilization_pct`: `(outstanding_balance / credit_limit) * 100`
  - `over_limit`: `outstanding_balance >= credit_limit` (or projected > limit)
  - `has_overdue_invoices`: `overdue_invoice_count > 0`
  - `at_risk`: `over_limit || has_overdue_invoices`
- **Frontend `CreditRiskSemaphore.tsx`**:
  Currently handles binary limit checks. We will enhance it to support 3 visual states:
  1. **Green (Approved):** Projected total <= limit, utilization < 80%, no overdue invoices.
  2. **Amber (Caution / High Risk):** Utilization >= 80% or client has overdue invoices, but projected total <= limit.
  3. **Red (Hard-Blocked - 403):** Projected total > limit (`bg-red-500/15 backdrop-blur-md border-red-500/30`, pulsating ring, disabled submission).

### Dispatch Workspace UI Integration
- **`apps/workspaces/src/components/dispatch/LoadBuilderDrawer.tsx`**:
  Currently only manages carrier/driver text fields and stop sequencing.
  Enhance to include:
  - Client selection dropdown (using `useClients`).
  - Agreed load rate input.
  - Reactive `CreditRiskSemaphore` placed inside the assignment section.
  - "Assign Load" button that invokes `action.load.assign` and disables when over limit.
- **`apps/workspaces/src/app/(routes)/dispatch/page.tsx`**:
  In the Loads table, display assigned Client and Rate, a credit-risk indicator badge, and provide a quick-assign action invoking `LoadAssignmentModal`.

## Threat Modeling & Security (ASVS L1)
- **Threat (T-65-01):** Malicious or negligent dispatcher bypasses disabled UI buttons and sends a direct POST to assign a load to an over-limit client.
  - *Mitigation:* The API handler `action.load.assign` unconditionally calls `assertCreditOk` on the backend, throwing `AppError(403)`. The transaction is aborted and audited as failed.
- **Threat (T-65-02):** Negative or malformed `load_amount` inputs (e.g. negative numbers) designed to artificially lower outstanding balance.
  - *Mitigation:* `ActionLoadAssignInputSchema` validates `load_amount: z.number().min(0).optional()`.
- **Threat (T-65-03):** Tenant isolation violation — assigning loads using client IDs belonging to other companies.
  - *Mitigation:* `billingRepository.findClient(clientId, companyId)` enforces company tenant boundary.

## Validation Architecture
- Unit test suite `apps/api/src/domains/actions/actions.handlers.test.ts` verifying:
  1. Successful assignment when under credit limit.
  2. Successful assignment when exactly matching credit limit (boundary).
  3. HTTP 403 rejection when exceeding credit limit.
  4. Load record updating to `assigned` status when `load_id` is supplied.
- Type check: `npx tsc --noEmit` on modified dispatch components.
