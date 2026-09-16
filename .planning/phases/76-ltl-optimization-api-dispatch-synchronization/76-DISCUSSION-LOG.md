# Phase 76: LTL Optimization API & Dispatch Synchronization - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-16T11:20:00Z
**Phase:** 76-ltl-optimization-api-dispatch-synchronization
**Areas discussed:** Bundling Trigger & Search Scope, Dispatch Record Mutation & Stop Sequencing, Credit-Risk Guard & Outbox Eventing, Matching Engine API Communication

---

## Bundling Trigger & Search Scope

| Option | Description | Selected |
|---|---|---|
| Global scan with optional corridor filters | Default to scanning all unassigned draft partials in workspace (capped at top 50), optional corridor filters | ✓ |
| Strict corridor requirement | Require explicit origin/destination corridor or country pair filters before triggering | |
| Predefined consolidation corridors | Dispatchers select from saved company freight corridors | |

**User choice:** Global scan with optional corridor filters.

---

## Dispatch Record Mutation & Stop Sequencing

| Option | Description | Selected |
|---|---|---|
| Create draft/assigned load & sequence stops | Create as draft load (or assigned if vehicle/driver supplied), generate numbered Stops records, link Shipments | ✓ |
| Create dispatched load directly | Require driver/vehicle upfront and immediately set to active fleet execution | |
| Stage temporary proposal | Temporary consolidation proposal requiring separate confirmation | |

**User choice:** Create draft/assigned load & sequence stops.

---

## Credit-Risk Guard & Outbox Eventing

| Option | Description | Selected |
|---|---|---|
| Atomic strict rejection (HTTP 403) | Fail with 403 and return structured details of blocking client(s); on success write outbox event dispatch.ltl.consolidated | ✓ |
| Partial fallback | Return 403 by default or prune blocked shipment with ?allow_partial=true | |
| Warning override | Allow admin role to bypass credit block | |

**User choice:** Atomic strict rejection (HTTP 403).

---

## Matching Engine API Communication

| Option | Description | Selected |
|---|---|---|
| Synchronous HTTP to FastAPI (/ltl-bundle) | Direct HTTP POST matching existing /ltl-match pattern; fast (<1s), stateless | ✓ |
| BullMQ async job queue | Enqueue bundling tasks as Redis BullMQ jobs with socket completion | |
| Hybrid approach | Synchronous HTTP with BullMQ fallback if > 100 shipments | |

**User choice:** Synchronous HTTP to FastAPI (/ltl-bundle).

---

## The Agent's Discretion
- DTO schemas and validation using Zod for /bundle and /apply.
- Transaction rollback handling across collection_records and ltl_suggestions.
- Status caching and cache invalidation hooks for bundling candidates.

## Deferred Ideas
- Pre-configured dispatcher corridor templates saved in workspace settings.
- Partial bundle salvaging (auto-pruning over-limit clients).
