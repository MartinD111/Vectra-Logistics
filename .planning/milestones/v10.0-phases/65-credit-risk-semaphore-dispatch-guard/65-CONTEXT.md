# Phase 65: Credit-Risk Semaphore & Dispatch Guard - Context

**Gathered:** 2026-09-03  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Enforcing client credit-risk verification during dispatching and load assignment. Dispatchers selecting an at-risk or over-limit client will see a prominent visual semaphore indicator (red frosted glass), and attempting to assign a load to an over-limit client will be strictly rejected at the API layer with HTTP 403 via `action.load.assign`.
</domain>

<decisions>
## Implementation Decisions

### Semaphore UI & Visual Integration
- **D-01:** Embed `CreditRiskSemaphore` directly into the Dispatch workspace (`LoadBuilderDrawer` and `LoadAssignmentModal`) with real-time feedback as the client and load amount change.
- **D-02:** Visual presentation:
  - **Green (Approved):** Utilization < 80% and zero overdue invoices (`bg-emerald-500/10`, subtle border).
  - **Amber (Warning):** Utilization 80%–99% or has overdue invoices, but not exceeding credit limit (`bg-amber-500/15`, warning shield icon, cautionary message).
  - **Red (Hard-Blocked):** Projected total (`outstanding_balance + load_amount`) > `credit_limit` (`bg-red-500/15 backdrop-blur-md border-red-500/30`, pulsating ring, disabled submission button).
- **D-03:** Provide quick-assign action in the Loads table on `/dispatch` opening the assignment flow with immediate credit risk evaluation.

### Backend Dispatch Guard & Action Contract
- **D-04:** Enforce credit-limit guardrail via `action.load.assign` in `apps/api/src/domains/actions/actions.handlers.ts`, which calls `invoicingService.assertCreditOk(clientId, companyId, loadAmount)`.
- **D-05:** Over-limit assignments throw `AppError(403)` with message detailing outstanding balance, load amount, and credit limit. The API returns HTTP 403 or recorded action failure reflecting this error.
- **D-06:** On successful assignment, update the load record's status from `draft` to `assigned`, associate `carrier`, `driver`, `client`, and agreed amount, and emit the `dispatch.load.assigned` event.

### Override & Risk Policy
- **D-07:** Strict enforcement: Standard dispatchers have no bypass mechanism for credit limit violations. Settle open invoices or raise the limit in CRM/billing before assignment is permitted.

### Claude's Discretion
- Micro-copy for amber warning badges and math breakdown formatting in `CreditRiskSemaphore`.
- Exact placement and layout styling inside `LoadBuilderDrawer` while maintaining responsive design.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project & Roadmap
- `.planning/PROJECT.md` — Core value: "Dispatchers must never be able to assign a load to a client who is over their credit limit or has a bad payment history — the risk semaphore is a hard, visible block, not a suggestion."
- `.planning/REQUIREMENTS.md` — DISPATCH-03 specification.
- `.planning/ROADMAP.md` — Phase 65 success criteria.

### Backend Guard & Services
- `apps/api/src/domains/billing/invoicing.service.ts` — `assertCreditOk(clientId, companyId, amount)` logic and 403 error message.
- `apps/api/src/domains/actions/actions.handlers.ts` — `action.load.assign` handler implementation.
- `apps/api/src/domains/kpi/evaluators/creditRisk.evaluator.ts` — `computeCreditRiskDetail` definition.
- `apps/api/src/domains/crm/crm.service.ts` — `getClientRisk` endpoint service.

### Frontend Components & Clients
- `apps/workspaces/src/components/projectPage/CreditRiskSemaphore.tsx` — Frosted glass semaphore component.
- `apps/workspaces/src/components/projectPage/LoadAssignmentModal.tsx` — Existing assignment modal pattern.
- `apps/workspaces/src/components/dispatch/LoadBuilderDrawer.tsx` — Dispatch load builder drawer.
- `apps/workspaces/src/app/(routes)/dispatch/page.tsx` — Main dispatch page.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `CreditRiskSemaphore`: Complete component implementing red frosted glass and math breakdown.
- `useClients` / `crmApi.getClientRisk`: Fetch client credit metrics and risk calculation.
- `actionsApi.invoke`: Shared client for executing `action.load.assign`.
- `invoicingService.assertCreditOk`: Battle-tested credit check method.

### Established Patterns
- Actions invoked through `actionsApi.invoke` with idempotency key.
- Error handling in modals displaying animated error banner and pulsing semaphore on 403 failure.

### Integration Points
- `LoadBuilderDrawer`: Add client selector, rate field, and embedded `CreditRiskSemaphore`.
- `dispatch/page.tsx`: Connect assignment action triggering `action.load.assign`.
</code_context>

<specifics>
## Specific Ideas

- Dispatcher selects or edits client in `LoadBuilderDrawer`: if client credit utilization is high, amber badge shows; if over limit, red frosted glass activates and blocks the "Assign" button.
- If dispatcher attempts API call directly, backend returns HTTP 403 and rejects the assignment.
</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed strictly within Phase 65 scope.
</deferred>

---

*Phase: 65-credit-risk-semaphore-dispatch-guard*  
*Context gathered: 2026-09-03*  
