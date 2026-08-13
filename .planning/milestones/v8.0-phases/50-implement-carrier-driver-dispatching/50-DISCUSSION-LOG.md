# Phase 50: Implement Carrier & Driver Dispatching - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-12
**Phase:** 50-implement-carrier-driver-dispatching
**Areas discussed:** Assignment Structure, Stop Sequence Modeling, Reordering UI

---

## Assignment Structure

| Option | Description | Selected |
|--------|-------------|----------|
| Relation properties to separate Carrier and Driver collection records | More robust, aligns with Phase 43 decision for Shipments | ✓ |
| Simple text/select fields on the Load record | Simpler but no profile data | |
| You decide | agent's discretion | |

**User's choice:** Relation properties to separate Carrier and Driver collection records (More robust, aligns with Phase 43 decision for Shipments)
**Notes:** None

---

## Stop Sequence Modeling

| Option | Description | Selected |
|--------|-------------|----------|
| Separate Stop collection records | Allows standard views, relations to loads, and individual stop statuses | ✓ |
| JSON array property on the Load record | Simpler to reorder, but hard to view stops independently | |
| You decide | agent's discretion | |

**User's choice:** Separate Stop collection records (Allows standard views, relations to loads, and individual stop statuses)
**Notes:** None

---

## Reordering UI

| Option | Description | Selected |
|--------|-------------|----------|
| Standard collection view drag-and-drop | Reuses existing v4 Workspace Records UI, consistent with the rest of the app | ✓ |
| Custom detail block | Build a bespoke React component for drag-and-drop inside the load page | |
| You decide | agent's discretion | |

**User's choice:** Standard collection view drag-and-drop (Reuses existing v4 Workspace Records UI, consistent with the rest of the app)
**Notes:** None

## the agent's Discretion



## Deferred Ideas

