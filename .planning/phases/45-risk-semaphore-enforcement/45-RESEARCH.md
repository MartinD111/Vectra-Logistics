# Phase 45 Research: Risk Semaphore Enforcement

## Objective
Answer: "What do I need to know to PLAN this phase well?"

## System Architecture & Flow

### 1. The Action Framework
The action framework uses static dispatch to prevent dynamic code execution. 
- **Registry**: `apps/api/src/domains/actions/actions.types.ts` defines `ACTION_KINDS` (e.g., `'action.notification.create'`, `'action.workflow.run'`). We need to append `'action.load.assign'` to this list.
- **Handlers**: `apps/api/src/domains/actions/actions.handlers.ts` maps `ActionKind` to `ActionHandlerFn`. We need to implement the handler for `'action.load.assign'`. The handler must call `invoicingService.assertCreditOk(clientId, companyId, amount)`.

### 2. Credit Risk Enforcement
- **Invoicing Service**: `apps/api/src/domains/billing/invoicing.service.ts` contains `assertCreditOk(clientId, companyId, amount)`. This function is already implemented and throws an `AppError(403)` if the `outstanding_balance + amount > credit_limit`.
- **Action Invocation**: By throwing `AppError(403)` inside the action handler, the action framework will automatically catch it, mark the invocation as `failed`, and return a 403 HTTP response.

### 3. Frontend UI
- The UI needs a visual semaphore (red frosted-glass) when a selected client is over their limit.
- We need to find or create the component where load assignment happens, or integrate this into a shared client selector component.

## Validation Architecture
- **Dimension 1 (Static Types)**: `ACTION_KINDS` must type-check.
- **Dimension 4 (Behavior)**: Action handler correctly throws 403.

## RESEARCH COMPLETE
