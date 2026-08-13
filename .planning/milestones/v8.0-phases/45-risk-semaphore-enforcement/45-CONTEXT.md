# Phase 45: Risk Semaphore Enforcement - Context

**Gathered:** 2026-08-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Credit limit hard block on load assignment using action framework (`action.load.assign`) and visual risk semaphore UI indicator (red frosted-glass warning).

</domain>

<decisions>
## Implementation Decisions

### Visual Semaphore UI & Client-Side Guardrails
- **D-01:** Render a red frosted-glass banner overlay inside the client selector showing balance breakdown (`outstanding_balance` + `load_amount` vs `credit_limit`) and the limit breach notice.
- **D-02:** Visually disable the submit/assign load button on the client-side when an over-limit client is selected, presenting an explanatory tooltip. Backend 403 response handles hard enforcement if bypassed.

### Action Framework Integration
- **D-03:** Register `action.load.assign` in `ACTION_KINDS` (`actions.types.ts`) and map it in `ACTION_HANDLERS` (`actions.handlers.ts`).
- **D-04:** Call `invoicingService.assertCreditOk` inside `ACTION_HANDLERS['action.load.assign']`, throwing `AppError(403)` on limit breach so the action invocation records `status: 'failed'` and returns an HTTP 403 error response.

### Credit Risk Threshold Criteria
- **D-05:** Re-use `invoicingService.assertCreditOk` for pure monetary limit check: `outstanding_balance + load_amount > credit_limit`.
- **D-06:** Use `load_amount` if provided on the load record; fall back to the client's `default_rate_eur` if `load_amount` is missing or 0.

### the agent's Discretion
- Styling details for the red frosted-glass overlay (backdrop-blur, border color) as long as it matches modern Vectra dark/light design tokens.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core System & Domain References
- `.planning/PROJECT.md` — Core value constraint: credit risk semaphore is a hard block, not a suggestion.
- `.planning/ROADMAP.md` §Phase 45 — Goal and success criteria for Risk Semaphore Enforcement.
- `apps/api/src/domains/billing/invoicing.service.ts` — `assertCreditOk` implementation.
- `apps/api/src/domains/actions/actions.types.ts` — `ACTION_KINDS` definition.
- `apps/api/src/domains/actions/actions.handlers.ts` — `ACTION_HANDLERS` dispatch registry.
- `apps/workspaces/src/components/projectPage/CrmClientsBlock.tsx` — Client credit bar UI reference.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `invoicingService.assertCreditOk(clientId, companyId, amount)`: Existing service method throwing `AppError(403)` with detailed message when limit is exceeded.
- `ACTION_HANDLERS` in `actions.handlers.ts`: Static dispatch registry for action execution.
- `apiFetch` and `actions` API hooks: For dispatching actions from Next.js workspaces app.

### Established Patterns
- Single authoritative enforcement path: Backend `assertCreditOk` throws 403; UI visually reflects state without duplicate/conflicting business logic.
- Action handlers throw `AppError(400)` or `AppError(403)` which the action runner catches, marks invocation as failed, and returns.

### Integration Points
- Backend: `apps/api/src/domains/actions/actions.handlers.ts`
- Backend types: `apps/api/src/domains/actions/actions.types.ts`
- Frontend: Load assignment modal / client selector component in `apps/workspaces/src`

</code_context>

<specifics>
## Specific Ideas

- Red frosted-glass warning card uses backdrop blur, translucent red background (`bg-red-500/15 backdrop-blur-md border border-red-500/30`), and displays explicit EUR breakdown: `Outstanding €X + Load €Y > Limit €Z`.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed strictly within Phase 45 scope.

</deferred>

---

*Phase: 45-risk-semaphore-enforcement*
*Context gathered: 2026-08-12*
