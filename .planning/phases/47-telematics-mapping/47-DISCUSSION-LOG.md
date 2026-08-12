# Phase 47: Telematics & Mapping - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-12
**Phase:** 47-telematics-mapping
**Areas discussed:** Map Scope, Geofence Logic, Source of Truth, Map Interactions

---

## Map Scope

| Option | Description | Selected |
|--------|-------------|----------|
| Filtered to current workspace/project | (Recommended) Filtered to current workspace/project (consistent with Workspace Records) | ✓ |
| Global company view | Global company view (shows all active loads across the company) | |
| Toggleable | Toggleable (default to current context, can expand to company-wide) | |

**User's choice:** (Recommended) Filtered to current workspace/project (consistent with Workspace Records)
**Notes:** 

---

## Geofence Logic

| Option | Description | Selected |
|--------|-------------|----------|
| Webhook provides explicit geofence entry/exit events | (Recommended) Webhook provides explicit geofence entry/exit events (simpler backend, relies on provider) | ✓ |
| Raw GPS stream + backend geofence matching | Raw GPS stream + backend geofence matching (we calculate distance, more complex) | |
| Prefer explicit events | Prefer explicit events, fallback to raw GPS distance calculation | |

**User's choice:** (Recommended) Webhook provides explicit geofence entry/exit events (simpler backend, relies on provider)
**Notes:** 

---

## Source of Truth

| Option | Description | Selected |
|--------|-------------|----------|
| Manual override wins | (Recommended) Manual override wins (dispatcher judgement overrides potentially stale/glitchy GPS) | ✓ |
| Telemetry wins | Telemetry wins (automated system is always the source of truth) | |
| Latest timestamp wins | Latest timestamp wins (whichever update came last applies) | |

**User's choice:** (Recommended) Manual override wins (dispatcher judgement overrides potentially stale/glitchy GPS)
**Notes:** 

---

## Map Interactions

| Option | Description | Selected |
|--------|-------------|----------|
| Small popup tooltip with quick info | (Recommended) Small popup tooltip with quick info (driver, status, ETA) + link to record detail page | ✓ |
| Open full record detail page immediately | Open full record detail page immediately | |
| Open a sliding side-panel | Open a sliding side-panel with full details without leaving the map | |

**User's choice:** (Recommended) Small popup tooltip with quick info (driver, status, ETA) + link to record detail page
**Notes:** 

---

## the agent's Discretion

- Loading skeleton design for the map
- Map marker colors/icons based on status
- Exact layout of the popup tooltip

## Deferred Ideas

None
