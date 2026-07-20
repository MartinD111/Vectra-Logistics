# Phase 35: Action & Capability Foundation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-20
**Phase:** 35-Action & Capability Foundation
**Areas discussed:** Seed action-kind scope, Audit log destination, How you'll see it work, Capability grant seeding

---

## Seed action-kind scope

| Option | Description | Selected |
|--------|-------------|----------|
| Just notification.create | Smallest scope, mirrors existing manualRun inline call | |
| notification.create + workflow.run | Phase 36 needs workflow.run immediately | ✓ |
| All 4, with record.update/connector.invoke as stubs | Locks full vocabulary now, defers real logic | |

**User's choice:** notification.create + workflow.run get real handlers.
**Notes:** Follow-up question — should record.update/connector.invoke still be declared in the catalog now (typed, no handler) or added only when their real phases land?

| Option | Description | Selected |
|--------|-------------|----------|
| Declare now, no handler yet | Catalog is a closed, versioned union from day one | ✓ |
| Add only when the phase needs them | Smaller surface, but union changes again in 3 later phases | |

**User's choice:** Declare now, no handler yet.

---

## Audit log destination

| Option | Description | Selected |
|--------|-------------|----------|
| New action_invocations/steps rows only | Durable tables are the audit log, no visible UI | |
| Also mirror into activity_events | Durable tables stay source of truth, also written to existing activity feed | ✓ |

**User's choice:** Also mirror into activity_events.
**Notes:** User wants the audit trail visible somewhere they already look, not buried in a table only reachable by direct DB query.

---

## How you'll see it work

| Option | Description | Selected |
|--------|-------------|----------|
| Automated tests + API check only | No new UI, matches roadmap (Phase 36 gives actions their first real UI trigger) | ✓ |
| Minimal internal test trigger | Small admin-only page/button to fire a real action and watch it happen | |

**User's choice:** Automated tests + API check only.

---

## Capability grant seeding

| Option | Description | Selected |
|--------|-------------|----------|
| Internal-only grant endpoint | workspace.admin-gated API to create/list grants, same shape Phase 37 will reuse | ✓ |
| Seed migration / fixture data only | No endpoint in Phase 35, grants come from SQL seed/test fixture | |

**User's choice:** Internal-only grant endpoint.
**Notes:** Follow-up question — what should a Phase 35 grant target, before real plugin installs exist?

| Option | Description | Selected |
|--------|-------------|----------|
| Company-wide grant | Grant = (company_id, action_kind) | ✓ |
| Placeholder install-scoped grant | Grant = (company_id, install_id, action_kind), install_id nullable/fake | |

**User's choice:** Company-wide grant — matches how the two real Phase 35 handlers are invoked today (by any authenticated company user, not by a specific plugin). Phase 37 narrows this later by adding an install-scoping column.

---

## Claude's Discretion

- Exact table/column names for `action_invocations` / `action_invocation_steps` / the grant table.
- The internal grant endpoint's exact route shape.
- How `publishDurableEvent`'s single hardcoded `if` gets refactored into a name-to-handler registry.

Research/SUMMARY.md already proposes concrete shapes (`installed_action_grants`, extending `CapabilityName` with `action.invoke`) — planning should follow these unless it finds a reason not to.

## Deferred Ideas

None — discussion stayed within phase scope. The minimal internal test-trigger UI was considered and explicitly declined in favor of automated tests + API check (not deferred to a later phase, just not built).
