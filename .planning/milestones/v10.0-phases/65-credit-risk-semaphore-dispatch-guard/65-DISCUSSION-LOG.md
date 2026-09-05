# Phase 65: Credit-Risk Semaphore & Dispatch Guard - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-03  
**Phase:** 65-credit-risk-semaphore-dispatch-guard  
**Areas discussed:** Semaphore UI & Visual Integration, Risk Calculation & Semaphore States, Dispatch Guard API & Action Contract, Override & Risk Policy  

---

## Semaphore UI & Visual Integration

| Option | Description | Selected |
|--------|-------------|----------|
| Embedded in LoadBuilderDrawer & Quick Modal | Directly embed the reactive CreditRiskSemaphore into LoadBuilderDrawer and table quick-action modal. | ✓ |
| Modal only | Only display the semaphore in a separate pop-up modal when clicking assign. | |
| Inline table warning only | Show a simple warning pill inside table rows without interactive math breakdown. | |

**User's choice:** Embedded in LoadBuilderDrawer & Quick Modal (recommended default)  
**Notes:** Provides maximum situational awareness for dispatchers right inside the load editing workflow.

---

## Risk Calculation & Semaphore States

| Option | Description | Selected |
|--------|-------------|----------|
| 3-Tier Semaphore (Green / Amber / Red) | Green (<80%), Amber (80-99% or overdue invoices), Red (>100% or over-limit). Hard block on Red. | ✓ |
| Binary (Green / Red) | Only indicate Approved or Blocked without intermediate amber warning. | |
| Score-based percentage bar | Display a credit risk score (1-100) instead of standard semaphore lights. | |

**User's choice:** 3-Tier Semaphore (Green / Amber / Red) (recommended default)  
**Notes:** Aligns with existing `computeCreditRiskDetail` in `creditRisk.evaluator.ts` and CRM client views.

---

## Dispatch Guard API & Action Contract

| Option | Description | Selected |
|--------|-------------|----------|
| Standard action.load.assign with assertCreditOk | Call `action.load.assign` via actions API. Reject with HTTP 403 / failure status on credit limit violations. | ✓ |
| Custom REST endpoint | Create bespoke `/api/v1/dispatch/loads/:id/assign` endpoint with duplicate credit check. | |

**User's choice:** Standard action.load.assign with assertCreditOk (recommended default)  
**Notes:** Strictly obeys project constraint: no duplicate business logic; leverage existing 403 guardrail.

---

## Override & Risk Policy

| Option | Description | Selected |
|--------|-------------|----------|
| Strict Hard-Block | No dispatcher bypass allowed. Must settle invoices or increase credit limit in CRM first. | ✓ |
| Manager override code | Allow dispatchers to enter manager PIN to bypass over-limit blocks. | |

**User's choice:** Strict Hard-Block (recommended default)  
**Notes:** Mandated by core project principle: the risk semaphore is a hard, visible block, not a suggestion.

---

## Claude's Discretion

- Micro-copy styling and badge aesthetics.
- Layout positioning of semaphore within `LoadBuilderDrawer`.

## Deferred Ideas

- None — discussion stayed within Phase 65 boundary.
