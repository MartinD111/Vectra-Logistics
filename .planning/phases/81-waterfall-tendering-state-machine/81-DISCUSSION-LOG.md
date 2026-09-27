# Phase 81: Waterfall Tendering State Machine - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-27
**Phase:** 81-Waterfall Tendering State Machine
**Areas discussed:** State Persistence, Timeout Configuration, Exhaustion Fallback, Race Conditions

---

## State Persistence

| Option | Description | Selected |
|--------|-------------|----------|
| 1 | (Recommended) New `load_tenders` table to track history of each offer (who, when, status). Best for auditability and the control tower dashboard. | ✓ |
| 2 | Simple fields on the existing `loads` table (e.g. current_carrier, tender_expires_at). Simpler but loses history of rejections. | |
| 3 | You decide | |

**User's choice:** (Recommended) New `load_tenders` table to track history of each offer (who, when, status). Best for auditability and the control tower dashboard.
**Notes:** 

---

## Timeout Configuration

| Option | Description | Selected |
|--------|-------------|----------|
| 1 | (Recommended) Global setting (e.g., 15 minutes) for all automated tenders. Keeps initial implementation simple. | |
| 2 | Configurable per carrier based on their profile. | ✓ |
| 3 | You decide | |

**User's choice:** Configurable per carrier based on their profile.
**Notes:** 

---

## Exhaustion Fallback

| Option | Description | Selected |
|--------|-------------|----------|
| 1 | (Recommended) Route to dispatcher manual review queue. Aligns with Phase 80 logic for low margin loads. | ✓ |
| 2 | Cancel the load automatically. | |
| 3 | You decide | |

**User's choice:** (Recommended) Route to dispatcher manual review queue. Aligns with Phase 80 logic for low margin loads.
**Notes:** 

---

## Race Conditions

| Option | Description | Selected |
|--------|-------------|----------|
| 1 | (Recommended) DB transaction with strict state check (UPDATE ... WHERE status = 'offered'). Best for PostgreSQL-backed systems. | ✓ |
| 2 | Redis distributed lock around tender state transitions. | |
| 3 | You decide | |

**User's choice:** (Recommended) DB transaction with strict state check (UPDATE ... WHERE status = 'offered'). Best for PostgreSQL-backed systems.
**Notes:** 

---

## the agent's Discretion

None

## Deferred Ideas

None
