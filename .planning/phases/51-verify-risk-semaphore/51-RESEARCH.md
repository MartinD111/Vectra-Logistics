# Phase 51: Verify Risk Semaphore - Research

## Objective
Analyze the existing codebase to verify the credit limit hard block mechanism and determine the exact requirements for the `CreditRiskSemaphore` component and its integration into the load assignment modal.

## Backend Implementation
- `apps/api/src/domains/actions/actions.handlers.ts` handles `action.load.assign` (Lines 76-98). It calls `invoicingService.assertCreditOk(clientId, companyId, loadAmount)`.
- `invoicingService.assertCreditOk` throws an `AppError(403)` if the credit limit is exceeded.
- This fulfills the requirement that the assignment is hard blocked by the backend, ensuring no business logic duplication on the frontend. The exact error message format is `Credit limit exceeded for Client: outstanding €X + €Y > limit €Z` according to `51-CONTEXT.md`.

## Frontend Implementation
- The frontend needs a reusable `CreditRiskSemaphore` component, implemented as a red frosted-glass warning card.
- `apps/workspaces/src/components/projectPage/CrmClientsBlock.tsx` already has some CRM client credit bar logic, which can serve as a reference.
- The `CreditRiskSemaphore` component needs to parse the client's outstanding balance, default rate, and credit limit.
- If the load assignment fails with a 403 error, a toast notification with the exact error message should be displayed, and a red pulse animation should trigger on the semaphore.

## Verification Artifact
- A comprehensive `51-VERIFICATION.md` must be produced documenting:
  - Automated test execution in `actions.handlers.test.ts`
  - 403 HTTP response evidence
  - UI visual semaphore state verification
  - CORE-05 requirement traceability

## Conclusion
The existing backend infrastructure is correctly positioned to support this feature. The primary work lies in building out the frontend component (`CreditRiskSemaphore`), ensuring it visually represents the backend state and appropriately handles HTTP 403 errors when limits are exceeded, and writing the robust tests in `actions.handlers.test.ts` to prove correctness.
