# Phase 45: Risk Semaphore Enforcement - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-12
**Phase:** 45-risk-semaphore-enforcement
**Areas discussed:** Visual Semaphore UI & Client-Side Guardrails, Action Framework Integration, Credit Risk Threshold Criteria

---

## Visual Semaphore UI & Client-Side Guardrails

| Option | Description | Selected |
|--------|-------------|----------|
| Banner Overlay | Red frosted-glass banner overlay inside the client selector showing balance breakdown and limit breach | ✓ |
| Dropdown Highlight | Red frosted-glass highlight on the dropdown field with an inline red badge | |
| Modal Warning | Full-modal warning dialog blocking selection until acknowledged | |

**User's choice:** Red frosted-glass banner overlay inside the client selector showing balance breakdown and limit breach.

| Option | Description | Selected |
|--------|-------------|----------|
| Visually Disabled | Visually disabled submit button on client-side, showing tooltips; backend 403 handles enforcement if bypassed | ✓ |
| Enabled Button | Enabled submit button, relying strictly on backend 403 response to display toast/alert on failure | |
| Hard Client-Side Block | Hard client-side block that completely removes submit button for over-limit clients | |

**User's choice:** Visually disabled submit button on client-side, showing tooltips; backend 403 handles enforcement if bypassed.

---

## Action Framework Integration

| Option | Description | Selected |
|--------|-------------|----------|
| action.load.assign | action.load.assign (following existing action.* naming convention in ACTION_KINDS) | ✓ |
| load.assign | load.assign (exact string from ROADMAP.md success criteria) | |

**User's choice:** `action.load.assign`

| Option | Description | Selected |
|--------|-------------|----------|
| AppError(403) | Call invoicingService.assertCreditOk inside the handler, throwing AppError(403) on limit breach to mark invocation as failed | ✓ |
| HTTP 200 Rejected | Return HTTP 200 with status: 'rejected' and credit_risk reason in payload | |

**User's choice:** Call `invoicingService.assertCreditOk` inside the handler, throwing `AppError(403)` on limit breach to mark invocation as failed.

---

## Credit Risk Threshold Criteria

| Option | Description | Selected |
|--------|-------------|----------|
| Pure Monetary Limit | Pure monetary limit check: outstanding_balance + load_amount > credit_limit (reusing assertCreditOk) | ✓ |
| Combined Check | Combined check: outstanding_balance + load_amount > credit_limit OR credit_risk evaluator score > threshold | |

**User's choice:** Pure monetary limit check.

| Option | Description | Selected |
|--------|-------------|----------|
| Load / Default Rate Fallback | Use load_amount if provided on load; fall back to client's default_rate_eur if load_amount is missing or 0 | ✓ |
| Require Explicit Load Amount | Require load_amount to be explicitly specified on every load assignment | |

**User's choice:** Use `load_amount` if provided on load; fall back to client's `default_rate_eur` if missing or 0.

---

## the agent's Discretion

Styling details for red frosted-glass overlay (blur strength, border opacity, exact spacing).

## Deferred Ideas

None — discussion stayed within phase scope.
