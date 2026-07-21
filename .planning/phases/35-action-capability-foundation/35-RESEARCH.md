# Phase 35: Action & Capability Foundation - Research

**Researched:** 2026-07-20
**Domain:** Backend action catalog + capability grant enforcement + durable execution (Express/TS/PostgreSQL, no ORM)
**Confidence:** HIGH

## Summary

Phase 35 fills the currently-empty `actions` domain by directly generalizing two already-shipped, well-understood patterns: `workflows.service.ts::manualRun`'s idempotent-insert + step-log execution shape, and `workflow_runs`/`workflow_run_steps` as the schema template for `action_invocations`/`action_invocation_steps`. No new npm dependencies are required — this is new tables and new domain-layer code on top of infrastructure (Zod, pg, Express, the capability middleware) that already exists and is already used this way elsewhere in the codebase.

The one piece of real design judgment this phase requires is reconciling ACT-03's text ("routed through the existing `event_outbox`/`workflows` spine") with what the codebase's two existing precedents actually do, because they are NOT the same pattern. `records.repository.ts::createCollectionWithDefaultView` performs a genuine transactional `insertDurableEvent()` into the `event_outbox` table, later asynchronously dispatched by a BullMQ worker (`claimDueEvents`/`publishDurableEvent`) which projects into `activity_events`. `workflows.service.ts::manualRun`, by contrast, calls `createDurableEventEnvelope()` only to generate a well-formed `eventId`/`correlationId` pair for bookkeeping — it never calls `insertDurableEvent()`, so no row is ever written to `event_outbox` for a manual workflow trigger. Durability there comes entirely from the `workflow_runs` table's own `UNIQUE (tenant_id, workflow_id, idempotency_key)` constraint plus a single DB transaction (BEGIN → insert-or-find run row → step log → COMMIT). Since D-03 already commits actions to calling the synchronous `recordEvent()` (not the async outbox-dispatch-to-activity_events path) for audit, and since `action.workflow.run`'s real handler literally calls into `workflowsService`, the recommended, lower-risk reading of ACT-03 is: **mirror the `manualRun` pattern exactly** (envelope used for ID/correlation generation only, own table's unique constraint provides the durability/idempotency guarantee, no literal `event_outbox` row) rather than adding a second, redundant async-dispatch path that D-03's `recordEvent()` call would make partially duplicate. This should be confirmed as a locked planning decision, not silently assumed — see Open Questions.

**Primary recommendation:** Build a new `actions` domain (controller/service/repository/types/routes/dto, mirroring `workflows/`) with a fixed `ActionKind` union, a per-kind Zod input/output schema registry, a `POST /actions/invoke` endpoint that checks `action.invoke` (coarse `CapabilityName`) AND a per-`(company_id, action_kind)` grant row (fine-grained), executes through a shared, transactional insert-or-find pattern copied from `manualRun`, writes `action_invocations`/`action_invocation_steps`, and calls `recordEvent()` for the activity feed. Extract the notification-creation logic currently inline in `manualRun` into a shared executor function that both `workflows.service.ts` and the new `actions.service.ts` call, so there is exactly one `action.notification.create` implementation, not two.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Action catalog (`ActionKind` union + Zod schemas) | API / Backend | — | Server-owned, versioned vocabulary; must never be client-extensible (ACT-01) |
| Capability grant check (`action.invoke` + per-kind grant row) | API / Backend | — | Authorization must be enforced at execution time server-side, not trusted from caller (ACT-02) |
| Durable execution (`action_invocations`/`action_invocation_steps`) | API / Backend | Database / Storage | Transactional insert-or-find + step log mirrors `workflow_runs`; DB is system of record (ACT-03) |
| Audit trail (`recordEvent()` → `activity_events`) | API / Backend | Database / Storage | Existing shared audit table; every domain writes here from the service layer (ACT-04) |
| Internal grant admin endpoint (`workspace.admin`-gated) | API / Backend | — | No new UI this phase (D-04); endpoint is the only surface, gated the same way `folders`/`projects` admin routes already are |
| Shared executor (notification handler) | API / Backend | — | Lifted out of `workflows.service.ts::manualRun` into a reusable function both `workflows` and `actions` call |

## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** Of the 4 candidate `ActionKind`s (`action.notification.create`, `action.record.update`, `action.connector.invoke`, `action.workflow.run`), only `action.notification.create` and `action.workflow.run` get a real, working handler in this phase. `action.workflow.run` is included now because Phase 36's mini-program wiring calls it immediately.
- **D-02:** `action.record.update` and `action.connector.invoke` are still declared in the fixed `ActionKind` union now, with Zod input/output schemas, but have no handler — invoking either throws a clear "not implemented" error. The catalog's shape is closed/versioned from day one; Phase 37/38/40 add handlers only, never extend the vocabulary.
- **D-03:** The durable `action_invocations`/`action_invocation_steps` tables are the source of truth for the audit trail. In addition, every action invocation also calls the existing `recordEvent()` so it appears in the same project activity feed other domains already write to.
- **D-04:** No new UI ships in this phase. Verification is automated tests plus a manual API/Postman call to invoke a real action end-to-end and inspect the resulting rows.
- **D-05:** Since plugin install doesn't land until Phase 37, this phase adds an internal, `workspace.admin`-gated API endpoint to create/list capability grants directly. This is the same shape Phase 37's install flow will call later.
- **D-06:** A grant in this phase targets `(company_id, action_kind)` — "this company may invoke this action kind" — not a per-install grant. Phase 37 narrows the model by adding an install-scoping column later; this is forward-compatible, not a redesign.

### Claude's Discretion

- Exact table/column names, the internal grant endpoint's route shape, and how `publishDurableEvent`'s single hardcoded `if` gets refactored into a name-to-handler registry are left to research/planning — research/SUMMARY.md already proposes concrete shapes (`installed_action_grants`, extending `CapabilityName` with `action.invoke`) that planning should follow unless it finds a reason not to.

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope. (A minimal internal test-trigger UI was considered and explicitly declined in favor of automated tests + API check; not deferred, just not built.)

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| ACT-01 | Fixed, versioned, server-owned action catalog; undeclared action kinds are never invocable | `ActionKind` union in `actions.types.ts` + Zod schema registry keyed by kind; `POST /actions/invoke` rejects unknown `action_kind` at the outer Zod parse before any handler dispatch |
| ACT-02 | Every invocation authorized by a per-caller/per-install capability grant checked at execution time, not just install time | New `installed_action_grants` table (`company_id`, `action_kind`) queried inside `actions.service.ts::invoke` on every call, layered under the existing coarse `action.invoke` `CapabilityName` |
| ACT-03 | Durable, idempotent execution routed through the existing `event_outbox`/`workflows` spine — never a bespoke synchronous direct-call path | Mirror `workflows.service.ts::manualRun`'s exact transactional insert-or-find + step-log pattern against new `action_invocations`/`action_invocation_steps` tables; `action.workflow.run` genuinely calls into `workflowsService` |
| ACT-04 | Every invocation audit-logged (trigger source, action id, caller, status, redacted inputs/outputs) | `action_invocations` row itself + a `recordEvent()` call per D-03, matching the pattern already used by every other domain's service layer |

## Standard Stack

### Core

No new dependencies. This phase is 100% new application code (SQL + TS) on top of the existing stack.

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `zod` | 4.3.6 (already a dependency) | Per-action-kind input/output schema, outer invoke envelope schema | Existing project-wide validation convention (`dto/` folders) |
| `pg` | 8.11.3 (already a dependency) | Transactional insert-or-find for `action_invocations` | Existing `db.connect()`/`PoolClient` pattern used by `workflows.repository.ts` and `records.repository.ts` |

### Supporting

None new.

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-rolled name-to-handler registry (plain object/`Map`) for `publishDurableEvent` | A pluggable event-bus library | Not warranted at this scale (one new branch); adds a dependency for a ~10-line refactor already scoped by SUMMARY.md as "~15 lines, not a rewrite" |
| Data-driven grant table | Extending the `CapabilityName` switch statement with per-kind cases | Explicitly rejected by Pitfall 2 in research/SUMMARY.md — the existing enum collapses to "any authenticated company user" and cannot express per-tenant grants |

**Installation:**
No `npm install` required for this phase.

**Version verification:** `zod` and `pg` versions confirmed via direct `package.json` inspection (already pinned dependencies of `apps/api`), not via `npm view` — no new package resolution needed.

## Package Legitimacy Audit

**Not applicable.** This phase installs zero new external packages — see Standard Stack above. All work is new SQL migrations and new TypeScript modules built on already-vetted, already-installed dependencies (`zod`, `pg`, `express`). The Package Legitimacy Gate protocol is skipped because its trigger condition (installing external packages) does not apply.

## Architecture Patterns

### System Architecture Diagram

```
                     ┌────────────────────────────┐
Caller (authenticated)│  POST /actions/invoke      │
  company user  ─────▶│  { action_kind, input,     │
                       │    idempotency_key? }      │
                       └──────────────┬─────────────┘
                                      │
                     assertCapability(ctx, 'action.invoke')   [coarse gate]
                                      │
                     Zod parse: outer envelope + per-kind      [ACT-01: rejects
                       input schema (unknown kind = 400)        undeclared kinds]
                                      │
                     actionsRepository.findGrant(company_id,   [ACT-02: fine-grained
                       action_kind) -- 403 if missing            gate, checked every call]
                                      │
                     BEGIN transaction
                       │
                       ├─ INSERT ... ON CONFLICT (tenant_id, action_kind, idempotency_key)
                       │    DO NOTHING  →  action_invocations row               [ACT-03]
                       │    (if conflict: return existing row, do not re-execute)
                       │
                       ├─ dispatch to per-kind handler (name-to-handler map)
                       │    action.notification.create → shared executor (also
                       │                                  called by workflows.manualRun)
                       │    action.workflow.run         → workflowsService trigger
                       │    action.record.update        → throw AppError(not implemented)
                       │    action.connector.invoke     → throw AppError(not implemented)
                       │
                       ├─ INSERT action_invocation_steps row (status, output/error)
                       │
                       ├─ UPDATE action_invocations SET status = succeeded|failed
                       │
                     COMMIT
                                      │
                     recordEvent()  →  activity_events   [ACT-04: audit, synchronous,
                       (best-effort, never throws)          best-effort, same pattern
                                                              every other domain uses]
                                      │
                     Response: { invocation, steps }
```

### Recommended Project Structure
```
apps/api/src/domains/actions/
├── actions.controller.ts     # invoke, get invocation, list/create grants (thin, delegates to service)
├── actions.service.ts        # capability + grant checks, per-kind dispatch, shared executor calls
├── actions.repository.ts     # action_invocations / action_invocation_steps / installed_action_grants queries
├── actions.types.ts          # ActionKind union, row interfaces, handler map type
├── actions.routes.ts         # POST /invoke, GET /invocations/:id, POST /grants, GET /grants
├── actions.handlers.ts       # per-kind handler implementations (or one file per kind if it grows)
└── dto/
    └── actions.dto.ts        # ActionInvokeSchema (outer) + per-kind input/output Zod schemas
```

### Pattern 1: Shared Executor Extraction (workflows → actions)

**What:** `workflows.service.ts::manualRun` currently has the `action.notification.create` handler logic inline (call `notificationsService.create`, build step output). Extract this into a standalone function (e.g. `executeNotificationCreateAction(input)`) that lives in the `actions` domain (or a shared `core/actions/` location if avoiding a circular import from `workflows` → `actions`), and have both `workflows.service.ts::manualRun` and the new `actions.service.ts::invoke` call it.

**When to use:** Any time two callers need the exact same side-effecting action — this phase has exactly one (`action.notification.create`), which is why SUMMARY.md characterizes this as "~15 lines, not a rewrite."

**Example:**
```typescript
// Source: apps/api/src/domains/workflows/workflows.service.ts lines 144-152 (existing code to extract from)
const notification = await notificationsService.create({
  userId,
  type: 'workflow',
  title: action.config.title,
  body: action.config.body,
  link: '/automations',
});
// becomes a reusable function both workflows.manualRun and actions.invoke call,
// parameterized on { userId, title, body, link }.
```

**Import direction caution:** `workflows` currently has no dependency on a not-yet-existing `actions` domain. Decide the ownership direction explicitly during planning: either (a) `actions` owns the shared executor and `workflows` imports from `actions` (natural, since `actions` is the new "action catalog" domain and `action.notification.create` is one of its declared kinds), or (b) the executor lives in a neutral `core/` location neither domain nominally "owns," to avoid `workflows ↔ actions` circular-import risk if `action.workflow.run`'s handler needs to import `workflowsService` at the same time `workflows` imports the notification executor from `actions`. Recommendation: put the notification executor in `actions.handlers.ts` (actions owns it, since it's declaring the vocabulary), and have `workflows.service.ts` import it from there — `action.workflow.run`'s handler in `actions.handlers.ts` importing `workflowsService` creates a genuine two-way module cycle with that import direction (`workflows -> actions` for the notification executor, `actions -> workflows` for `workflow.run`'s dispatch), not a false alarm. Planning (see Plan 35-04) confirmed this is acceptable because both cross-file references are used only inside function bodies, never at module top-level, and added a dedicated runtime verification step (not just a `tsc` pass) to prove neither module's exports resolve to `undefined` under the cycle.

### Pattern 2: Idempotent Insert-or-Find Transaction (copied from `manualRun`)

**What:** The exact shape `manualRun` uses for `workflow_runs`, generalized to `action_invocations`.

**When to use:** Every `POST /actions/invoke` call.

**Example:**
```typescript
// Source: apps/api/src/domains/workflows/workflows.service.ts lines 124-189 (pattern to mirror)
const client = await db.connect();
try {
  await client.query('BEGIN');
  const { invocation, created } = await actionsRepository.createOrFindInvocation(client, {
    tenantId, actionKind, idempotencyKey, correlationId: ctx.requestId, userId,
  });
  if (!created) {
    await client.query('COMMIT');
    return actionsRepository.invocationDetail(invocation.id, tenantId); // no re-execution
  }
  // ... dispatch to handler, insert step, mark complete, COMMIT
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```

**Note (Plan 35-05):** The `actions.service.ts::invoke` implementation deliberately diverges from this sketch's early-`return`-inside-`try` shape for the `!created` branch — it commits inside the transaction but defers the actual `return`/`recordEvent()` call to after the transaction's `try/catch/finally` block exits, using local variables (`invocationId`, `shouldAudit`, `notImplementedError`) to carry state across that boundary. See Plan 35-05's `<action>` for the exact, unambiguous control flow.

### Pattern 3: Name-to-Handler Registry (outbox.ts refactor)

**What:** `publishDurableEvent()` currently has a single hardcoded `if (event.event_name === 'records.collection.created')`. Before any action-related event name is added to this dispatcher, refactor to a registry.

**When to use:** Required before this phase adds a second branch, per CONTEXT.md's explicit instruction.

**Example:**
```typescript
// Source: apps/api/src/core/events/outbox.ts line ~198-206 (current code)
// BEFORE:
if (event.event_name === 'records.collection.created') {
  await projectActivityEvent(client, event);
}

// AFTER (recommended shape):
const EVENT_PROJECTORS: Record<string, (client: PoolClient, event: EventOutboxRow) => Promise<void>> = {
  'records.collection.created': projectActivityEvent,
  // future action-related event names register here
};

const projector = EVENT_PROJECTORS[event.event_name];
if (projector) {
  await projector(client, event);
}
```
**Caveat:** Per this phase's confirmed reading of ACT-03 (see Summary and Open Questions), action invocations do not literally insert an `event_outbox` row at all (mirroring `manualRun`, not `records.repository.ts`) — in which case this registry refactor is still required by CONTEXT.md's explicit instruction ("must become a name-to-handler registry before an action-related event name is added"), but the actual entry added to `EVENT_PROJECTORS` remains unused by this phase specifically and is only exercised once a later phase (e.g., a connector or plugin event) genuinely needs `event_outbox`-mediated async projection. This was confirmed at planning/revision time — see Open Questions (RESOLVED).

### Anti-Patterns to Avoid

- **Second capability-check layer bolted onto the `CapabilityName` switch:** Do not add per-`ActionKind` cases inside `capabilities/index.ts`'s switch statement. That enum is coarse by design (Pitfall 2, research/SUMMARY.md) — extend it with exactly one new value (`action.invoke`) and do the fine-grained per-kind check in the new `installed_action_grants` table instead.
- **Bespoke synchronous direct-call path:** Do not let `POST /actions/invoke` call `notificationsService.create()` (or any side-effecting operation) outside the transactional insert-or-find shape. ACT-03 explicitly forbids a path that bypasses the durable/idempotent pattern.
- **Executing plugin-authored code server-side:** Not reachable in this phase (no plugin logic exists yet), but the fixed, server-owned `ActionKind` vocabulary is the mechanism that prevents it in every later phase — do not add any dynamic `eval`/`vm`/function-from-string dispatch to the handler registry; it must be a static map from a fixed string union to a fixed, project-authored TypeScript function.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Idempotent execution tracking | A new locking/dedup mechanism | PostgreSQL `UNIQUE` constraint + `ON CONFLICT ... DO NOTHING` (exact `workflow_runs` pattern) | Already proven correct under concurrent requests in the shipped `workflow_runs` table; reinventing risks a race the existing pattern already closed |
| Audit logging | A second, actions-only logging table/API | Existing `recordEvent()` (`core/events/activityLog.ts`) | D-03 explicitly requires reuse; a second surface would violate "no second, invisible-only audit surface" |
| Grant authorization | Checking grants only at "install time" and caching the result | Query the grant table on every invocation inside `actions.service.ts::invoke` | ACT-02 explicitly requires per-execution-time checking, not merely install-time; caching risks serving stale-allowed after a grant is revoked |

**Key insight:** Every piece of infrastructure this phase needs (transactional idempotent insert, audit trail, capability middleware, DTO validation) already exists in the codebase in a directly-analogous form. The work is disciplined generalization, not new infrastructure — treat any urge to build something genuinely new as a signal to re-check `workflows/` and `core/capabilities/` first.

## Common Pitfalls

### Pitfall 1: Migration number collision

**What goes wrong:** CONTEXT.md and research/SUMMARY.md both state "next migration number is 028." That is now stale.

**Why it happens:** Two folder-hierarchy migrations (`028_folder_hierarchy_invariants.sql`, `029_tree_sort_order.sql`) landed after CONTEXT.md was drafted but before this research pass.

**How to avoid:** The next available migration number is **030**. Verified directly: `database/migrations/` contains files through `029_tree_sort_order.sql` as of this research date (2026-07-20). Name the new migration `030_actions.sql` (or similar) — do not use `028`.

**Warning signs:** `psql`/migration-runner errors about a duplicate/already-applied migration file, or a silent no-op if the runner treats `028_*` as already-applied from the v6.0 migration.

### Pitfall 2: Coarse `CapabilityName` mistaken for per-action authorization

**What goes wrong:** Adding `action.invoke` to `CapabilityName` and calling `assertCapability(ctx, 'action.invoke')` alone "feels" like it authorizes actions, but `capabilityService.can()`'s `case` block for every non-admin capability just returns `hasAuthenticatedCompany(ctx)` — true for any authenticated user with a `companyId`. It carries zero information about which specific `action_kind` was requested.

**Why it happens:** The switch statement in `core/capabilities/index.ts` genuinely does collapse every listed capability except `workspace.admin`/`integration.admin` to "any authenticated company user" — this is not a bug, it is documented as intentional MVP scope by the existing code.

**How to avoid:** Treat `action.invoke` strictly as the outer "is this even a feature this deployment/user type can reach" gate. The real per-action-kind decision must come from a second, explicit query against `installed_action_grants` (or equivalent) keyed on `(company_id, action_kind)`, executed inside `actions.service.ts::invoke` on every call — never cached, never skipped.

**Warning signs:** A test that grants `action.invoke` capability alone and expects invocation of an ungranted `action_kind` to succeed — that test should fail; if it passes, the grant table isn't actually being checked.

### Pitfall 3: `event_outbox` vs. `manualRun` pattern ambiguity silently resolved wrong

**What goes wrong:** A planner or implementer reads ACT-03's "routed through the existing `event_outbox`/`workflows` spine" literally and adds a real `insertDurableEvent()` call inside the actions transaction, which then gets asynchronously dispatched by the BullMQ worker and (once the registry from Pattern 3 above is wired) also written into `activity_events` via `publishDurableEvent`. Combined with D-03's separate, synchronous `recordEvent()` call, this produces **two** audit-trail writes per invocation into the same `activity_events` table via two different code paths — one synchronous (immediate), one asynchronous (worker-delayed, batched every 30s per `scheduleEventOutboxDispatch`).

**Why it happens:** The phrase "event_outbox/workflows spine" is used loosely in planning docs to mean "the general durable-execution machinery," but the codebase actually has two distinct precedents that behave differently (see Summary): `records.repository.ts` genuinely uses `event_outbox` for async projection; `workflows.service.ts::manualRun` only borrows the envelope struct for ID generation and relies on `workflow_runs`'s own unique constraint for durability.

**How to avoid:** Follow the `manualRun` precedent (envelope-for-IDs-only, no literal `event_outbox` row) for `action_invocations`, since D-03 has already assigned the audit-trail role to synchronous `recordEvent()`. Reserve genuine `event_outbox` row insertion for cases that need true async fan-out/retry beyond a single request (not this phase's scope). This is now a confirmed, locked decision (see Open Questions, RESOLVED) — not an open default.

**Warning signs:** Duplicate-looking rows in `activity_events` for the same invocation (one from `recordEvent()`, one from the worker's `publishDurableEvent` projection 0-30s later); a `workflow.manual_triggered`-shaped event with no corresponding `event_outbox` row when checked via `SELECT * FROM event_outbox WHERE event_name LIKE 'action.%'` (expected under the confirmed approach — flag as unexpected only if a future change deliberately chose the other design).

### Pitfall 4: `manualRun`'s notification logic duplicated instead of extracted

**What goes wrong:** Building `action.notification.create`'s handler as a fresh copy-paste inside `actions.handlers.ts` instead of extracting `manualRun`'s existing inline logic into a shared function. Now there are two divergent implementations of "create a workflow-triggered notification," and a future bugfix/feature (e.g., adding a `link` override) only gets applied to one.

**Why it happens:** It's easier to write new code than to safely refactor a working, tested function (`manualRun` has 4 existing tests in `workflows.service.test.ts` that must keep passing).

**How to avoid:** Extract first, prove `workflows.service.test.ts`'s existing 4 tests still pass unmodified (or with only mechanical import changes) against the extracted function, then build `actions.service.ts::invoke`'s `action.notification.create` case as a caller of the same extracted function.

**Warning signs:** Two functions with near-identical bodies calling `notificationsService.create(...)` with the same `type: 'workflow'` / `link: '/automations'` shape.

### Pitfall 5: `action.workflow.run`'s handler skips real workflow execution

**What goes wrong:** Since D-01 requires `action.workflow.run` to have a "real, working handler," an implementer might build a shortcut that writes an `action_invocations` row and calls `recordEvent()` but never actually triggers a `workflow_runs` row — satisfying ACT-04 (audit) and the letter of "real handler" without satisfying the actual intent (proving actions can drive real durable workflow execution, which Phase 36 depends on).

**Why it happens:** `action.workflow.run`'s input schema will presumably reference a `workflow_id` and behave like a proxy to `POST /workflows/:id/manual-runs` — it's tempting to stub this since there's no UI trigger this phase (D-04) to catch the gap visually.

**How to avoid:** The `action.workflow.run` handler must genuinely call into `workflowsService.manualRun` (or an equivalent internal call, not an HTTP round-trip to itself) and the manual verification API call (per D-04) must assert a real `workflow_runs` row was created, not just an `action_invocations` row.

**Warning signs:** A test/manual check for `action.workflow.run` that only inspects `action_invocations`/`action_invocation_steps` and never queries `workflow_runs`.

## Code Examples

### Extending `CapabilityName`

```typescript
// Source: apps/api/src/core/capabilities/index.ts (existing union, lines 9-19)
export type CapabilityName =
  | 'workspace.admin'
  | 'page.edit'
  | 'record.read'
  | 'record.write'
  | 'program.build'
  | 'program.run'
  | 'workflow.build'
  | 'workflow.run'
  | 'integration.admin'
  | 'module.access'
  | 'action.invoke';  // new — coarse gate only, see Pitfall 2

// In the switch statement (~line 56), add 'action.invoke' to the
// hasAuthenticatedCompany(ctx) case block alongside 'workflow.run' etc.
```

### Route wiring for the grant admin endpoint (mirrors `folders.routes.ts`)

```typescript
// Source pattern: apps/api/src/domains/folders/folders.routes.ts line 13
// (requireCapability('workspace.admin') is the established admin-gate idiom)
router.post('/invoke', requireCapability('action.invoke'), invokeAction);
router.get('/invocations/:id', getInvocationDetail);
router.post('/grants', requireCapability('workspace.admin'), createGrant);
router.get('/grants', requireCapability('workspace.admin'), listGrants);
```

### Domain router registration

```typescript
// Source: apps/api/src/domains/index.ts — add alongside the existing 22 domain mounts
import actionsRouter from './actions/actions.routes';
// ...
router.use('/actions', actionsRouter);
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|---------------|--------|
| `manualRun`'s notification action hardcoded inline in `workflows.service.ts` | Extracted into a shared executor callable from both `workflows` and `actions` | This phase | Removes the only duplication risk between the two domains; `action.notification.create` becomes single-sourced |
| `publishDurableEvent`'s single hardcoded `if` | Name-to-handler registry | This phase | Required before any second event-name branch (action-related or otherwise) can be added without repeating the anti-pattern |
| Ambient "any authenticated user can call `workflow.run`" | Coarse `action.invoke` capability + fine-grained per-`(company_id, action_kind)` grant table | This phase | Closes the exact gap `AGENT-WORKSTREAMS.md`'s "no parallel action systems" rule and Pitfall 2 both flag; unblocks App Store/plugin work per `PROJECT.md`'s explicit prerequisite |

**Deprecated/outdated:** None — this phase does not remove or replace any shipped feature, only adds a new domain.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `action_invocations` should mirror `manualRun`'s pattern (envelope-for-IDs-only, no literal `event_outbox` row) rather than `records.repository.ts`'s pattern (genuine transactional `insertDurableEvent`) | Summary, Pattern 3, Pitfall 3 | Confirmed as the locked decision during phase-35 revision (see Open Questions, RESOLVED) — no longer an open risk for this phase. If a later phase needs genuine async fan-out via `event_outbox` (e.g., cross-service dispatch), that is new work for that phase, not a retrofit of this one. |
| A2 | Recommended HTTP status for `action.record.update`/`action.connector.invoke` "not implemented" is `501` | Architecture Patterns (implied), not yet in project's documented status-code conventions (400/403/404/502 per CLAUDE.md) | Confirmed as the locked decision (see Open Questions, RESOLVED) — Plans 35-04/35-05 implement and test `501`. |
| A3 | The shared notification executor should live in the new `actions` domain (`actions.handlers.ts`), with `workflows.service.ts` importing from it (not the reverse) | Pattern 1 | Confirmed as the locked decision (see Open Questions, RESOLVED). This import direction, combined with `action.workflow.run`'s handler importing `workflowsService` the other way, creates a genuine two-way module cycle between `actions.handlers.ts` and `workflows.service.ts` — accepted because both cross-imports are call-time-only (used inside function bodies, never at module top-level), and Plan 35-04 adds a dedicated runtime check (not just `tsc`) proving neither module's exports resolve to `undefined` under the cycle. |

## Open Questions (RESOLVED)

1. **Does `action_invocations` insert a real `event_outbox` row, or only borrow the envelope struct for IDs (like `manualRun`)?**
   - What we know: The two existing precedents in the codebase behave differently (see Summary/Pitfall 3); D-03 already assigns audit-trail duty to synchronous `recordEvent()`.
   - What's unclear: Whether "routed through the existing `event_outbox`/`workflows` spine" (ACT-03's literal wording) was intended to mean "genuinely writes to the `event_outbox` table" or "uses the same architectural family of durable-idempotent-transactional patterns that `event_outbox` and `workflows` both exemplify."
   - Recommendation: Follow the `manualRun` precedent (no literal `event_outbox` row) as the default, since it avoids the duplicate-audit-write risk and is the closer analog (both are manually/directly-triggered single-request operations, unlike `records.collection.created` which needs async projection).
   - **RESOLVED:** Confirmed as a locked user decision during phase-35 planning revision. `actions.service.ts::invoke` mirrors `workflows.service.ts::manualRun` exactly — `createDurableEventEnvelope()` is used only for `eventId`/`correlationId` generation; `invoke()` never calls `insertDurableEvent()`, and no `action_invocations` row has a corresponding `event_outbox` row. Durability comes from `action_invocations`' own `UNIQUE (tenant_id, action_kind, idempotency_key)` constraint; audit comes from `recordEvent()` per D-03. This is stated explicitly in Plan 35-05's `<objective>` and `must_haves.truths` so verify-phase and execute-phase treat the absence of an `event_outbox` row as intended behavior, not a requirement-coverage gap.

2. **What HTTP status code for "declared but not implemented" action kinds (D-02)?**
   - What we know: `action.record.update` and `action.connector.invoke` must throw "a clear 'not implemented' error" per D-02; existing project convention only documents 400/403/404/502.
   - What's unclear: Whether to use `501 Not Implemented` (semantically exact, but not yet used anywhere in this codebase) or reuse an existing convention like `400` with a specific message.
   - Recommendation: `AppError(501, 'Action kind not yet implemented: <kind>')` — semantically correct and easily greppable/testable; low risk to change later since it's a leaf-level implementation detail, not a contract other phases depend on.
   - **RESOLVED:** `501` is the locked status code. Plan 35-04's `notImplemented()` helper throws `AppError(501, ...)` for `action.record.update`/`action.connector.invoke`; Plan 35-05's `actions.service.test.ts` asserts `invoke()` surfaces this `501` to the caller after the invocation is durably recorded and audited.

3. **Where does the shared notification executor physically live, and does `action.workflow.run`'s handler call `workflowsService` directly or via some intermediary?**
   - What we know: `workflows` and `actions` will need to reference each other's logic (see Pattern 1/A3).
   - What's unclear: Final file/module placement.
   - Recommendation: Place in `actions.handlers.ts`, imported by `workflows.service.ts`; verify with `tsc` that no circular import is introduced before finalizing.
   - **RESOLVED:** The `actions` domain owns the shared executor. `executeNotificationCreateAction` lives in `apps/api/src/domains/actions/actions.handlers.ts`; `workflows.service.ts::manualRun` imports and calls it directly (Plan 35-04, Task 1). `action.workflow.run`'s handler, also in `actions.handlers.ts`, imports and calls `workflowsService.manualRun` directly (Plan 35-04, Task 2) — passing through the real caller `RequestContext`, no intermediary/HTTP round-trip. This produces a genuine module-level cycle between `actions.handlers.ts` and `workflows.service.ts` (correcting the earlier recommendation's assumption that `tsc` alone would confirm safety): the cycle exists and is real, but is safe because both cross-file imports are referenced only inside function bodies, never evaluated at module top-level. Plan 35-04 adds an explicit runtime verify step (`require()`-and-check-exports smoke test, run in addition to `tsc`) proving neither module's exports resolve to `undefined` under this cycle.

## Environment Availability

Skipped — this phase has no external service/tool dependencies. All work targets the existing PostgreSQL database (already running per project's Docker Compose setup) and existing in-process Express/Node code; no new CLI tools, external APIs, or services are introduced.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Node.js built-in test runner (`node:test`) via `ts-node/register` |
| Config file | none — invoked directly via `package.json` script |
| Quick run command | `npm --prefix apps/api test -- --test-name-pattern="actions"` (or equivalent `node --require ts-node/register --test src/domains/actions/**/*.test.ts`) |
| Full suite command | `npm --prefix apps/api test` (runs `node --require ts-node/register --test src/**/*.test.ts`) |

Precedent: `apps/api/src/domains/workflows/workflows.service.test.ts` and `apps/api/src/core/events/outbox.test.ts` both use `node:test` + `node:assert/strict` + `mock.method()` for dependency mocking (no Jest/Vitest in this codebase). The new `actions.service.test.ts` should follow the exact same shape: a local `ctx()` builder (copy from `workflows.service.test.ts` lines 28-50), row-fixture builders, and `mock.method(db, 'connect', ...)` / `mock.method(actionsRepository, '<method>', ...)` for isolating the service under test.

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| ACT-01 | Invoking an undeclared `action_kind` is rejected before any handler runs | unit | `node --require ts-node/register --test src/domains/actions/actions.service.test.ts` | ❌ Wave 0 |
| ACT-01 | Declared kinds (`action.notification.create`, `action.workflow.run`) validate input against their specific Zod schema | unit | same file | ❌ Wave 0 |
| ACT-02 | Invocation without a grant row for `(company_id, action_kind)` is rejected with 403, even with `action.invoke` capability present | unit | same file | ❌ Wave 0 |
| ACT-02 | Invocation with a grant row succeeds | unit | same file | ❌ Wave 0 |
| ACT-03 | Repeated invocation with the same idempotency key returns the existing `action_invocations` row and does not re-execute the handler (mirrors `workflows.service.test.ts`'s "manualRun returns existing run for duplicate idempotency key" test) | unit | same file | ❌ Wave 0 |
| ACT-03 | `action.workflow.run` genuinely produces a `workflow_runs` row (not just an `action_invocations` row) | integration | `node --require ts-node/register --test src/domains/actions/actions.service.test.ts` (mocking `workflowsService.manualRun`, asserting it was called) | ❌ Wave 0 |
| ACT-04 | Every invocation (success and failure) calls `recordEvent()` with trigger source/action id/caller/status | unit | same file, `mock.method(activityLog, 'recordEvent', ...)`-style assertion | ❌ Wave 0 |
| ACT-04 (manual) | End-to-end: real `POST /actions/invoke` call (Postman/curl) against a locally running API produces a real `action_invocations` row, `action_invocation_steps` row(s), and an `activity_events` row, inspectable via direct SQL | manual (per D-04) | `psql` query against `action_invocations`/`action_invocation_steps`/`activity_events` after the API call | N/A — manual by design |

### Sampling Rate
- **Per task commit:** `node --require ts-node/register --test src/domains/actions/**/*.test.ts`
- **Per wave merge:** `npm --prefix apps/api test` (full suite — must stay green, including unmodified `workflows.service.test.ts` and `outbox.test.ts`)
- **Phase gate:** Full suite green before `/gsd:verify-work`, plus the D-04 manual API/Postman check with direct-SQL row inspection

### Wave 0 Gaps
- [ ] `apps/api/src/domains/actions/actions.service.test.ts` — covers ACT-01, ACT-02, ACT-03, ACT-04 (unit-level)
- [ ] `apps/api/src/domains/actions/actions.repository.test.ts` — tenant-scoping assertions on grant/invocation SQL, mirroring `workflows.service.test.ts`'s "repository tenant scoping is present" test
- [ ] `apps/api/src/core/events/outbox.test.ts` — extend with a test proving the name-to-handler registry dispatches correctly for a second event name (Pattern 3 refactor), without breaking the existing `records.collection.created` test
- [ ] Framework install: none — `node:test` is already wired via the existing `test` npm script

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-------------------|
| V2 Authentication | yes (indirect) | Existing `authenticateToken` middleware (unchanged) — every `actions` route mounts behind it, matching every other domain |
| V3 Session Management | no | No new session handling introduced |
| V4 Access Control | yes — this phase's core concern | Two-layer check: coarse `assertCapability(ctx, 'action.invoke')` + fine-grained per-`(company_id, action_kind)` grant row queried at execution time (ACT-02) |
| V5 Input Validation | yes | Zod schema per `ActionKind` (outer envelope + per-kind input), rejecting undeclared kinds and malformed payloads before any handler runs (ACT-01) |
| V6 Cryptography | no | No credentials/secrets handled by this phase (that's Phase 40's `connectors`/`secretBox` scope) |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|----------------------|
| Privilege escalation via undeclared action invocation (calling an `action_kind` string not in the fixed union) | Elevation of Privilege | Outer Zod schema's `action_kind` field is a `z.enum([...])` (or discriminated union) over the fixed `ActionKind` list — any other string fails validation with 400 before capability/grant checks even run |
| Cross-tenant grant bypass (company A invoking an action only company B was granted) | Elevation of Privilege / Tampering | `installed_action_grants` query is always scoped `WHERE company_id = $1 AND action_kind = $2` using `requireCompanyId(ctx)` — never a caller-supplied `company_id` |
| Replay / double-execution via repeated idempotency key or missing key | Repudiation / Tampering | `UNIQUE (tenant_id, action_kind, idempotency_key)` constraint + `ON CONFLICT DO NOTHING` insert-or-find, exactly mirroring `workflow_runs`; if no key supplied, generate one server-side (`randomUUID()`) so at minimum no two concurrent requests with the same generated key silently double-execute (though a client not supplying a key gets no cross-request idempotency guarantee — this matches `ManualRunSchema`'s existing optional-key behavior) |
| Audit-log tampering/omission hiding unauthorized actions | Repudiation | `recordEvent()`'s existing "never throws into the caller's happy path" design means an audit-log failure can't be used to silently suppress the action's own success/failure state, but also means a determined attacker triggering DB errors specifically on the `activity_events` insert would not block the action itself — accepted as existing project-wide behavior, not a new risk introduced by this phase |
| Sensitive input/output leakage in audit trail (ACT-04's "redacted inputs/outputs" requirement) | Information Disclosure | No existing redaction helper found in `activityLog.ts` or `outbox.ts` — this phase must add explicit redaction (e.g., strip/mask known-sensitive fields before persisting to `action_invocation_steps.output`/`recordEvent()`'s payload) since none of the copied precedents (`manualRun`, `records.repository.ts`) currently redact anything. Flag as new work, not a reuse — see below. |

**Redaction gap called out explicitly:** ACT-04 requires "redacted inputs/outputs," but neither `workflow_run_steps.output` nor `activity_events.payload` in the existing codebase perform any redaction — they store the full JSON payload as-is (`JSON.stringify(input.output ?? {})`). This phase's `action_invocation_steps` write path needs new redaction logic (e.g., a small denylist/allowlist function run on `input`/`output` before persisting) since there is no existing precedent to copy for this specific piece. Confidence: HIGH that no existing redaction helper exists (verified by reading `activityLog.ts`, `outbox.ts`, and `workflows.repository.ts::insertStep` in full) — this is a genuine new-code requirement, not a reuse opportunity.

## Sources

### Primary (HIGH confidence — direct codebase inspection)
- `apps/api/src/core/events/outbox.ts` — full file read; `insertDurableEvent`, `claimDueEvents`, `publishDurableEvent` (line 198 hardcoded `if`), `dispatchDueEvents`
- `apps/api/src/core/events/outbox.test.ts` — confirms `publishDurableEvent`'s exact transactional shape and the `records.collection.created` projection test
- `apps/api/src/core/events/activityLog.ts` — full file read; `recordEvent()`'s best-effort, never-throws design
- `apps/api/src/domains/workflows/workflows.service.ts` — full file read; `manualRun` (lines 95-190), confirming it never calls `insertDurableEvent`
- `apps/api/src/domains/workflows/workflows.repository.ts`, `workflows.routes.ts`, `workflows.controller.ts`, `dto/workflows.dto.ts`, `workflows.types.ts` — full domain read as the layering analog
- `apps/api/src/domains/workflows/workflows.service.test.ts` — confirms `node:test` testing pattern, `ctx()` builder idiom, mock-based isolation
- `apps/api/src/core/capabilities/index.ts` — full file read; confirms the coarse-collapse behavior of `capabilityService.can()`
- `apps/api/src/core/auth/request-context.ts` — full file read; `RequestContext`, `requireCompanyId`, `requireUserId`
- `apps/api/src/domains/records/records.repository.ts` (lines 1-50) — the genuine `insertDurableEvent` precedent, contrasted with `manualRun`
- `apps/api/src/domains/index.ts` — router registration pattern (22 existing domain mounts)
- `apps/api/src/domains/folders/folders.routes.ts` — confirms `requireCapability('workspace.admin')` as the established admin-gate idiom
- `apps/api/src/workers/eventOutbox.worker.ts` — confirms the 30-second BullMQ repeatable-job dispatch cadence for `event_outbox`
- `apps/api/src/core/errors/AppError.ts`, `apps/api/src/core/errors/asyncHandler.ts` — error-handling conventions
- `database/migrations/027_workflows.sql` — schema template for `action_invocations`/`action_invocation_steps`
- `database/migrations/` directory listing (`ls`) — confirmed migrations exist through `029_tree_sort_order.sql`; next number is **030**
- `apps/api/package.json` — confirmed `"test": "node --require ts-node/register --test src/**/*.test.ts"`, `zod`/`pg` as existing pinned dependencies
- `apps/api/src/domains/notifications/notifications.service.ts` — `create()` signature used by the shared notification executor

### Secondary (MEDIUM confidence)
- `.planning/research/SUMMARY.md` §"Phase 35," §"Reconciled Contradiction," Pitfall 2/3 — milestone-level research already proposing concrete shapes (`installed_action_grants`, `action.invoke`), cross-checked against and reconciled with direct code reading above

### Tertiary (LOW confidence)
None — no findings in this research pass relied on unverified WebSearch or training-data-only claims; this phase is entirely a codebase-internal generalization exercise.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — zero new dependencies, all reuse of already-pinned, already-used libraries
- Architecture: HIGH — every pattern verified by direct, full-file code reading (not inference), including the load-bearing `manualRun` vs. `records.repository.ts` distinction that milestone-level research did not surface
- Pitfalls: HIGH — every pitfall anchored to specific, quoted existing code; the `event_outbox`/`manualRun` ambiguity (Pitfall 3) is a genuine finding of this research pass not present in `.planning/research/SUMMARY.md`

**Research date:** 2026-07-20
**Valid until:** 30 days (stable internal codebase; no external API/library drift risk since no new dependencies)
