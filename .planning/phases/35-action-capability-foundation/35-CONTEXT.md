# Phase 35: Action & Capability Foundation - Context

**Gathered:** 2026-07-20
**Status:** Ready for planning

<domain>
## Phase Boundary

Fills the previously-empty `actions` domain with a fixed, versioned action catalog, per-caller/per-install capability enforcement, durable execution through the existing v5 `event_outbox`/`workflows` spine, and audit logging. This is the universal prerequisite every other v7.0 category (mini-program actions, plugin install grants, marketplace review, connector-declared capabilities) gates against. Requirements: ACT-01, ACT-02, ACT-03, ACT-04.

No new capabilities beyond this: mini-program wiring (Phase 36), plugin persistence (Phase 37), and connector lifecycle (Phase 40) all build on top of this phase but are out of scope here.

</domain>

<decisions>
## Implementation Decisions

### ActionKind Seed Scope
- **D-01:** Of the 4 candidate `ActionKind`s identified by research (`action.notification.create`, `action.record.update`, `action.connector.invoke`, `action.workflow.run`), only `action.notification.create` and `action.workflow.run` get a real, working handler in this phase. `action.workflow.run` is included now (not deferred) because Phase 36's mini-program wiring calls it immediately and shouldn't be the first phase to prove a brand-new handler on unproven plumbing.
- **D-02:** `action.record.update` and `action.connector.invoke` are still declared in the fixed `ActionKind` union now, with Zod input/output schemas, but have no handler — invoking either throws a clear "not implemented" error. The catalog's shape is closed/versioned from day one; Phase 37/38/40 add handlers only, never extend the vocabulary.

### Audit Log Destination
- **D-03:** The durable `action_invocations` / `action_invocation_steps` tables (required anyway for ACT-03) are the source of truth for the audit trail. In addition, every action invocation also calls the existing `recordEvent()` so it appears in the same project activity feed other domains already write to — no second, invisible-only audit surface.

### Verification Approach
- **D-04:** No new UI ships in this phase. Verification is automated tests plus a manual API/Postman call to invoke a real action end-to-end and inspect the resulting rows. The first real UI trigger for actions arrives in Phase 36 (mini programs).

### Capability Grant Seeding (pre-Phase-37)
- **D-05:** Since plugin install (the natural place grants get created) doesn't land until Phase 37, this phase adds an internal, `workspace.admin`-gated API endpoint to create/list capability grants directly. This is not throwaway — it's the same shape Phase 37's install flow will call later; it just has no UI wrapper yet.
- **D-06:** A grant in this phase targets `(company_id, action_kind)` — "this company may invoke this action kind" — not a per-install grant. `action.notification.create` and `action.workflow.run` are today invoked by any authenticated company user (via `workflow.run`), not by a specific plugin, so this matches current reality. Phase 37 narrows the model by adding an install-scoping column; this is forward-compatible, not a redesign.

### Claude's Discretion
- Exact table/column names, the internal grant endpoint's route shape, and how `publishDurableEvent`'s single hardcoded `if` gets refactored into a name-to-handler registry are left to research/planning — research/SUMMARY.md already proposes concrete shapes (`installed_action_grants`, extending `CapabilityName` with `action.invoke`) that planning should follow unless it finds a reason not to.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone & Requirements
- `.planning/PROJECT.md` — v7.0 milestone goal, "no parallel action systems" coordination rule, Platform Vision/Five Engines framing
- `.planning/REQUIREMENTS.md` — ACT-01 through ACT-04 full requirement text
- `.planning/ROADMAP.md` §"Phase 35: Action & Capability Foundation" — goal, dependencies, and the 4 success criteria this phase must satisfy
- `.planning/AGENT-WORKSTREAMS.md` — "Event/outbox, workflow, and integration work must share one capability and idempotency model; no parallel action systems" and "App Store/package work remains blocked until the action/capability boundary is enforced"

### Research (Phase 35-specific guidance)
- `.planning/research/SUMMARY.md` §"Phase 35: Action & Capability Foundation" — concrete delivery shape: `actions` domain skeleton, `action_invocations`/`action_invocation_steps` migration, `CapabilityName` extended with `action.invoke`, new `installed_action_grants`-style table, `workflows.service.ts::manualRun` refactored into a shared executor, `publishDurableEvent` refactored from a single `if` into a name-to-handler registry
- `.planning/research/SUMMARY.md` §"Reconciled Contradiction" (~line 81-83) — hard rule: never execute plugin-authored code server-side; only the browser Worker sandbox is a real trust boundary; `quickjs-emscripten` is explicitly NOT a v7 baseline dependency
- `.planning/research/SUMMARY.md` §"Pitfall" on coarse capability enum (~line 72) — the existing `CapabilityName`/`capabilityService.can()` model collapses to "any authenticated company user" and must not be mistaken for per-action authorization

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/core/events/outbox.ts` — `insertDurableEvent()`, `claimDueEvents()`, `publishDurableEvent()`, `dispatchDueEvents()`: the full durable event pipeline actions must route through. `publishDurableEvent()` (line ~198) currently has a single hardcoded `if (event.event_name === 'records.collection.created')` — this must become a name-to-handler registry before an action-related event name is added.
- `apps/api/src/domains/workflows/workflows.service.ts` `manualRun()` (line ~95) — the exact pattern to mirror for durable action invocation: `assertCapability()` → resolve tenant/user → validate via Zod → find+validate target → locate the `action.notification.create` node → execute → log. Research describes lifting this into the first shared executor as a ~15-line refactor, not a rewrite.
- `apps/api/src/core/capabilities/index.ts` — existing `CapabilityName` union + `capabilityService.can()`/`assertCapability()`/`requireCapability()` pattern. New action grants are an additional, data-driven layer underneath this, not a replacement — `action.invoke` becomes one more `CapabilityName`, but the per-action-kind/per-grant check happens in the new grant table, not in this switch statement.
- `apps/api/src/core/events/activityLog.ts` `recordEvent()` — existing audit/activity trail; per D-03, action invocations write here in addition to the new durable tables.

### Established Patterns
- Domain layering: `[domain].controller.ts` → `.service.ts` → `.repository.ts` → `.types.ts` → `.routes.ts`, DTOs in `dto/` with Zod schemas — the new `actions` domain follows this exactly (see `apps/api/src/domains/workflows/` as the closest analog).
- SQL migrations: sequential `NNN_description.sql`, idempotent (`CREATE TABLE IF NOT EXISTS`), snake_case columns, `TIMESTAMPTZ DEFAULT NOW()` — next migration number is 028 (after `026_event_outbox.sql`, `027_workflows.sql`).
- `workflow_runs` schema (`database/migrations/027_workflows.sql`) is the closest existing analog for `action_invocations`: idempotency key + correlation id + event id + status enum + step log child table (`workflow_run_steps` → `action_invocation_steps`).

### Integration Points
- `workflows.service.ts::manualRun` is the first caller to refactor onto the new shared executor (per research).
- `outbox.ts::publishDurableEvent` gains a new branch (via the registry refactor) for whatever event name durable action completion publishes.
- `core/capabilities/index.ts` gains `'action.invoke'` to the `CapabilityName` union.

</code_context>

<specifics>
## Specific Ideas

No specific UI/visual references — this phase is backend-only. The user's core concern was making sure the phase is provably working (tests + manual API check) and that the audit trail is visible somewhere they already look (the activity feed), not buried in a table only reachable by direct DB query.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope. (The minimal internal test-trigger UI was considered and explicitly declined in favor of automated tests + API check; not deferred to a later phase, just not built.)

</deferred>

---

*Phase: 35-Action & Capability Foundation*
*Context gathered: 2026-07-20*
