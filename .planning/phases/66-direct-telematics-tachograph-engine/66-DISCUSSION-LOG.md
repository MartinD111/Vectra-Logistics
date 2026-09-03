# Phase 66: Direct Telematics & Tachograph Engine - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-03  
**Phase:** 66-direct-telematics-tachograph-engine  
**Areas discussed:** Telematics Ingestion & Connection Handling, Geofence Stop Events & Status Updates, AETR / EC 561-2006 Tachograph Compliance, Dispatcher Workflow & UI Integration  

---

## Telematics Ingestion & Connection Handling

| Option | Description | Selected |
|--------|-------------|----------|
| Dual Push Webhooks + Scheduled Polling Fallback | Ingest webhooks via POST /api/v1/connectors/webhooks/:provider for low-latency updates with BullMQ periodic sweep fallback; serve deterministic synthetic telemetry if disconnected | ✓ |
| Webhook Push Only | Rely strictly on external webhooks without polling fallback | |
| Polling Sweep Only | Periodically poll provider APIs without webhook endpoints | |

**User's choice:** [auto] Dual Push Webhooks + Scheduled Polling Fallback (recommended default)  
**Notes:** Retains zero-config demo telemetry when no tenant provider credentials are connected so the application never fails on initial onboarding.

---

## Geofence Stop Events & Status Updates

| Option | Description | Selected |
|--------|-------------|----------|
| Automated Stop Transitions with Manual Override Guard | Match vehicle GPS / geofence enter-exit events to assigned load stops, updating stop statuses to arrived/departed; respect manual_override flag | ✓ |
| Stricter Explicit Approval | Require dispatcher confirmation before applying telematics stop transitions | |
| Event Logging Only | Log geofence events without updating stop records | |

**User's choice:** [auto] Automated Stop Transitions with Manual Override Guard (recommended default)  
**Notes:** Dispatcher manual stop overrides in collection_records.props strictly take precedence over telematics GPS fixes.

---

## AETR / EC 561-2006 Tachograph Compliance

| Option | Description | Selected |
|--------|-------------|----------|
| Standard EC 561-2006 Engine | Calculate continuous (4.5h), daily (9h), and weekly (56h) driving limits with <=30m warning thresholds and next rest requirements | ✓ |
| Simplified Single Metric | Only track continuous 4.5h driving limit | |
| Flexible Regulatory Rulesets | Configurable US FMCSA vs EU rules engine | |

**User's choice:** [auto] Standard EC 561-2006 Engine (recommended default)  
**Notes:** Directly aligns with European transport regulations and existing fleet models in Vectra.

---

## Dispatcher Workflow & UI Integration

| Option | Description | Selected |
|--------|-------------|----------|
| Integrated Roster & Load Assignment Semaphore | Expose driver AETR compliance chips in driver rosters and LoadBuilderDrawer, updating FleetTelematicsBlock with live status | ✓ |
| Fleet Block Only | Limit telematics display to the FleetTelematicsBlock widget | |

**User's choice:** [auto] Integrated Roster & Load Assignment Semaphore (recommended default)  
**Notes:** Proactively informs dispatchers of driving-hour compliance before load assignment.

---

## the agent's Discretion

- Polling interval in telematics.worker.ts set to 60 seconds.
- Color badges: emerald for OK, amber for Warning, rose for Violation.
- Fallback geofence radius set to 200m buffer when explicit provider geofence is not configured.

## Deferred Ideas

- Interactive Leaflet fleet and corridor progression map — Phase 67 (TELEM-04).
- Carrier EDI 204, 990, 214, and 210 engines — Phases 68–70.
- Outbox event spine integration for dispatch lifecycle — Phase 71.
