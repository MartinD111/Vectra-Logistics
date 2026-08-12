# Phase 51: Verify Risk Semaphore - Context

**Gathered:** 2026-08-12  
**Status:** Ready for planning

<domain>
## Phase Boundary

Verify credit limit hard block on load assignment using action framework (`action.load.assign`), visual risk semaphore UI indicator (red frosted-glass warning banner), and produce verification proof (`51-VERIFICATION.md`) for requirement CORE-05.

</domain>

<decisions>
## Implementation Decisions

### Verification Test Suite Strategy
- **D-01:** Unit + Integration tests in `actions.handlers.test.ts` testing `action.load.assign` under-limit success, over-limit 403 response, zero amount fallback to default rate, and missing client scenarios.
- **D-02:** Edge case testing: exact boundary condition (`outstanding + amount == credit_limit` vs `+ €0.01` over), zero load amount fallback to `default_rate_eur`, and client with 0 limit.

### Frontend UI Visual Semaphore Component
- **D-03:** Create reusable `CreditRiskSemaphore` component (red frosted-glass banner overlay with breakdown EUR math + disabled state) integrated into load/dispatch client selection modal.
- **D-04:** Display a toast notification with the exact 403 error message from `invoicingService` ("Credit limit exceeded for Client: outstanding €X + €Y > limit €Z") and trigger red pulse animation on the semaphore banner if assignment is attempted while over limit.

### Verification Artifact & Audit Compliance
- **D-05:** Produce `51-VERIFICATION.md` documenting automated test execution, 403 HTTP response evidence, UI visual semaphore state verification, and CORE-05 requirement traceability matrix.

### the agent's Discretion
- Specific animation keyframes for red pulse on `CreditRiskSemaphore`.
- Exact layout position of `CreditRiskSemaphore` inside the client selection modal.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core System & Domain References
- `.planning/PROJECT.md` — Core value constraint: credit risk semaphore is a hard block, not a suggestion.
- `.planning/ROADMAP.md` §Phase 51 — Verification goal for Phase 51 (closing Phase 45 verification gaps).
- `.planning/REQUIREMENTS.md` §CORE-05 — Requirement for credit limit hard block and visual indicator.
- `.planning/phases/45-risk-semaphore-enforcement/45-CONTEXT.md` — Original Phase 45 decisions and design parameters.
- `apps/api/src/domains/actions/actions.handlers.ts` — `action.load.assign` handler implementation calling `assertCreditOk`.
- `apps/api/src/domains/billing/invoicing.service.ts` — `invoicingService.assertCreditOk` implementation throwing 403.
- `apps/workspaces/src/components/projectPage/CrmClientsBlock.tsx` — CRM client credit bar reference.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `invoicingService.assertCreditOk`: Existing service method throwing `AppError(403)` with detailed message when limit is exceeded.
- `ACTION_HANDLERS['action.load.assign']`: Static dispatch registry entry for load assignment.
- `@vectra/ui` / standard toast hooks: For presenting user-facing notifications.

### Established Patterns
- Single authoritative enforcement path: Backend `assertCreditOk` throws 403; UI visually reflects state without duplicate/conflicting business logic.
- Action handlers throw `AppError(400)` or `AppError(403)` which the action runner catches, marks invocation as failed, and returns HTTP status code.

### Integration Points
- Backend: `apps/api/src/domains/actions/actions.handlers.ts` and `apps/api/src/domains/actions/actions.handlers.test.ts`
- Frontend: `apps/workspaces/src/components/` (load assignment modal / client selection component)

</code_context>

<specifics>
## Specific Ideas

- Red frosted-glass warning card uses backdrop blur, translucent red background (`bg-red-500/15 backdrop-blur-md border border-red-500/30`), and displays explicit EUR breakdown: `Outstanding €X + Load €Y > Limit €Z`.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed strictly within Phase 51 scope.

</deferred>

---

*Phase: 51-verify-risk-semaphore*  
*Context gathered: 2026-08-12*
