---
phase: 35-action-capability-foundation
reviewed: 2026-07-21T00:00:00Z
depth: standard
files_reviewed: 16
files_reviewed_list:
  - apps/api/src/core/capabilities/index.ts
  - apps/api/src/core/events/outbox.test.ts
  - apps/api/src/core/events/outbox.ts
  - apps/api/src/domains/actions/actions.controller.ts
  - apps/api/src/domains/actions/actions.handlers.ts
  - apps/api/src/domains/actions/actions.redaction.ts
  - apps/api/src/domains/actions/actions.repository.test.ts
  - apps/api/src/domains/actions/actions.repository.ts
  - apps/api/src/domains/actions/actions.routes.ts
  - apps/api/src/domains/actions/actions.service.test.ts
  - apps/api/src/domains/actions/actions.service.ts
  - apps/api/src/domains/actions/actions.types.ts
  - apps/api/src/domains/actions/dto/actions.dto.ts
  - apps/api/src/domains/index.ts
  - apps/api/src/domains/workflows/workflows.service.ts
  - database/migrations/030_actions.sql
findings:
  critical: 1
  warning: 6
  info: 2
  total: 9
status: issues_found
---

# Phase 35: Code Review Report

**Reviewed:** 2026-07-21T00:00:00Z
**Depth:** standard
**Files Reviewed:** 16
**Status:** issues_found

## Summary

This phase adds a new `actions` domain (idempotent action invocation, capability grants) plus a
new `action.invoke` capability, and refactors `workflows.service.ts` to delegate notification
creation through a shared `executeNotificationCreateAction` helper in `actions.handlers.ts`. The
idempotency, tenant-scoping, and redaction mechanics are generally solid and well covered by
tests (`actions.repository.test.ts`, `actions.service.test.ts`, `outbox.test.ts`).

However, there is one provable correctness bug (BLOCKER): the `action.workflow.run` action kind
reports the parent `action_invocations` row as `succeeded` even when the delegated workflow run
itself failed, because `workflowsService.manualRun` swallows business failures internally and
returns normally with `run.status: 'failed'` rather than throwing — and `actionsService.invoke`
only distinguishes success/failure by whether the handler threw, not by inspecting the handler's
own output. This directly undermines the audit/status trail this phase is meant to establish.

Several other issues were found: a dead ternary that always reports `reason: 'admin'` regardless
of actual admin status, a hardcoded `attempts: 1` in `actions.service.ts` that ignores the actual
attempt count returned by `markRunning` (diverging from the equivalent, correct pattern in
`workflows.service.ts`), a newly-introduced module-level circular dependency between
`actions.handlers.ts` and `workflows.service.ts` that is currently safe but fragile, mislabeled
notification `type`/`link` defaults now that the helper is shared by a non-workflow caller, and a
duplicated `action_kind` CHECK-constraint vocabulary across two tables in the migration.

## Critical Issues

### CR-01: `action.workflow.run` invocations are recorded as "succeeded" even when the delegated workflow run fails

**File:** `apps/api/src/domains/actions/actions.handlers.ts:58-63`
**File:** `apps/api/src/domains/actions/actions.service.ts:99-119`

**Issue:**
`workflowsService.manualRun` (see `apps/api/src/domains/workflows/workflows.service.ts:144-182`)
catches business failures from the underlying action execution internally and returns a normal
(non-throwing) `WorkflowRunDetail` whose `run.status` is `'failed'`. The `action.workflow.run`
handler in `actions.handlers.ts` passes this straight through:

```ts
'action.workflow.run': async (ctx, input) => {
  const detail = await workflowsService.manualRun(ctx, input.workflow_id as string, {
    idempotency_key: input.idempotency_key as string | undefined,
  });
  return { workflow_run_id: detail.run.id, status: detail.run.status };  // may be 'failed'
},
```

Back in `actionsService.invoke` (`actions.service.ts:99-119`), the handler call is only treated as
a failure if it *throws*. Since the handler above never throws for a failed-but-completed workflow
run (`ActionWorkflowRunOutputSchema` accepts `status: 'failed'` as valid output), the surrounding
code takes the success branch unconditionally:

```ts
const result = await handler(ctx, parsedInput.data as Record<string, unknown>);
const outputSchema = ACTION_OUTPUT_SCHEMAS[actionKind];
const parsedOutput = outputSchema.safeParse(result);
if (!parsedOutput.success) { throw new AppError(500, 'Action handler produced invalid output'); }
...
await actionsRepository.insertStep(client, { ..., status: 'succeeded', ... });
await actionsRepository.markComplete(client, invocation.id, tenantId, 'succeeded', null, outputRedacted);
```

The parent `action_invocations` row (and its step row) end up with `status: 'succeeded'` while the
embedded `output_redacted.status` says `'failed'`. Any consumer relying on
`action_invocations.status` — dashboards, retry logic, audit trail readers — will incorrectly
conclude the action succeeded. This is untested: `actions.service.test.ts`'s
`action.workflow.run` test (`:250-275`) only mocks `manualRun` to resolve with the default
`workflowRun()` fixture, whose `status` is `'succeeded'`; the failure path is never exercised.

**Fix:** Treat a non-succeeded embedded run status as a handler failure, e.g.:

```ts
'action.workflow.run': async (ctx, input) => {
  const detail = await workflowsService.manualRun(ctx, input.workflow_id as string, {
    idempotency_key: input.idempotency_key as string | undefined,
  });
  if (detail.run.status !== 'succeeded') {
    throw new AppError(502, detail.run.error_text ?? 'Workflow run did not succeed');
  }
  return { workflow_run_id: detail.run.id, status: detail.run.status };
},
```

Add a regression test that mocks `workflowsService.manualRun` to resolve with
`run: workflowRun({ status: 'failed' })` and asserts the resulting `action_invocations.status` is
`'failed'`.

## Warnings

### WR-01: `CapabilityResult.reason` is always `'admin'` for the admin-gated branch, even when access is denied

**File:** `apps/api/src/core/capabilities/index.ts:58-65`
**Issue:**
```ts
case 'workspace.admin':
case 'integration.admin':
  return {
    allowed: isWorkspaceAdmin(ctx),
    reason: isWorkspaceAdmin(ctx) ? 'admin' : 'admin',   // both branches produce 'admin'
    capability,
    metadata,
  };
```
The ternary is dead — `reason` is `'admin'` whether or not the caller is actually an admin. Any
caller (logging, audit trail, error messages, future UI) that inspects `reason` to explain *why*
a `workspace.admin`/`integration.admin` check failed will see `'admin'` for both the allowed and
denied cases, which is misleading for diagnostics/observability.

**Fix:** Either extend `CapabilityResult['reason']` with a distinct value for the denial (e.g.
`'not-admin'`) or drop the redundant ternary and return a reason that actually differentiates
outcomes:
```ts
reason: isWorkspaceAdmin(ctx) ? 'admin' : 'missing-user',
```
(picking whichever semantics are intended — but not the same literal on both branches).

### WR-02: `attempts` is hardcoded to `1` instead of using the actual invocation attempt count

**File:** `apps/api/src/domains/actions/actions.service.ts:97, 116, 128`
**Issue:** `actionsRepository.markRunning` returns the updated `ActionInvocationRow` (with the
freshly incremented `attempts` column), but the return value is discarded:
```ts
await actionsRepository.markRunning(client, invocation.id, tenantId);   // return value ignored
...
await actionsRepository.insertStep(client, { ..., attempts: 1, ... });  // magic number
...
await actionsRepository.insertStep(client, { ..., attempts: 1, ... });  // magic number (failure path)
```
This is inconsistent with the equivalent, correct pattern in `workflows.service.ts:144,160,176`,
which captures `const running = await workflowsRepository.markRunRunning(...)` and uses
`attempts: running.attempts`. Today the hardcoded `1` happens to be correct because nothing in
this phase retries a failed invocation, but the schema (`attempts INTEGER ... CHECK (attempts >=
0)`, `action_invocations_tenant_recent_idx`, etc.) is explicitly built to support retries later.
Once a retry path is added, every retried step will be persisted with `attempts: 1` regardless of
the real attempt number, corrupting the audit/step history.

**Fix:**
```ts
const running = await actionsRepository.markRunning(client, invocation.id, tenantId);
...
await actionsRepository.insertStep(client, { ..., attempts: running.attempts, ... });
```

### WR-03: Shared notification helper hardcodes `type: 'workflow'` and `link: '/automations'`, now used by a non-workflow caller

**File:** `apps/api/src/domains/actions/actions.handlers.ts:13-27`
**Issue:** `executeNotificationCreateAction` is documented as "single implementation of
create-a-workflow-triggered-notification", and hardcodes:
```ts
const notification = await notificationsService.create({
  userId: input.userId,
  type: 'workflow',
  title: input.title,
  body: input.body,
  link: input.link ?? '/automations',
});
```
This function is now also the handler body for `ACTION_HANDLERS['action.notification.create']`
(`actions.handlers.ts:48-57`), which is reachable directly via `POST /actions/invoke` completely
independent of any workflow — e.g. a future connector, or a direct API caller with an
`action.notification.create` grant. Such notifications will still be persisted/emitted with
`type: 'workflow'` and default to linking to `/automations`, mislabeling their origin for any
frontend code that branches on notification `type` (icon, grouping, filtering).

**Fix:** Either accept `type`/default `link` as parameters (defaulting appropriately per caller),
or give the actions-domain handler its own `type: 'action'`-style value distinct from the
workflow-specific one:
```ts
export async function executeNotificationCreateAction(input: {
  userId: string; title: string; body?: string; link?: string; type?: string;
}): Promise<{ notificationId: string }> {
  const notification = await notificationsService.create({
    userId: input.userId,
    type: input.type ?? 'action',
    ...
  });
  ...
}
```

### WR-04: Newly-introduced circular module dependency between `actions.handlers.ts` and `workflows.service.ts`

**File:** `apps/api/src/domains/actions/actions.handlers.ts:4`
**File:** `apps/api/src/domains/workflows/workflows.service.ts:7`
**Issue:** `actions.handlers.ts` imports `workflowsService` from `workflows.service.ts`, while
`workflows.service.ts` imports `executeNotificationCreateAction` from `actions.handlers.ts`. The
in-file comment (`actions.handlers.ts:40-46`) acknowledges this is a "genuine module-level cycle"
and asserts it's safe because both references are only used inside function bodies. That is
correct today (CommonJS/TS property-access-at-call-time makes the cycle resolve safely once both
modules finish loading), but it is a fragile invariant: any future change that reads either
binding eagerly (e.g. destructuring the import into a local `const` instead of dot-accessing it,
switching to strict ESM live-binding semantics that behave differently, or adding a module-level
side effect that calls into the other module) would silently reintroduce a `TypeError: ... is not
a function` at process startup, and only in whichever module happens to load second.

**Fix:** Extract `executeNotificationCreateAction` (and any other function shared between the two
domains) into a neutral module (e.g. `apps/api/src/domains/notifications/notificationActions.ts`
or a shared `core` location) that both `actions.handlers.ts` and `workflows.service.ts` import
from, eliminating the cycle entirely rather than relying on call-time resolution.

### WR-05: `action_kind` vocabulary is duplicated verbatim across two CHECK constraints in the migration

**File:** `database/migrations/030_actions.sql:13-14, 61-62`
**Issue:**
```sql
action_kind TEXT NOT NULL
  CHECK (action_kind IN ('action.notification.create','action.workflow.run','action.record.update','action.connector.invoke')),
```
appears identically in both `action_invocations` and `installed_action_grants`. This list must
stay in sync with the TypeScript `ACTION_KINDS` array in `actions.types.ts` by hand across three
locations (two SQL CHECK constraints + one TS array). Adding a new action kind to `ACTION_KINDS`
without a follow-up migration updating both CHECK constraints will cause `INSERT`s for the new
kind to fail with a check-constraint violation (500) in production, rather than a clean
validation error, and the two constraints could also drift from each other if only one is
updated.

**Fix:** Consider a shared Postgres `DOMAIN`/`ENUM` type for `action_kind` referenced by both
tables, or at minimum a migration-authoring convention/test that asserts the CHECK constraint
list matches `ACTION_KINDS` exactly.

### WR-06: HTTP-level failures from the delegated workflow run are swallowed into a generic 201 "failed" invocation

**File:** `apps/api/src/domains/actions/actions.service.ts:120-139`
**Issue:** When `ACTION_HANDLERS['action.workflow.run']` throws (e.g. `workflowsService.manualRun`
throws `AppError(404, 'Workflow not found')` or `AppError(400, 'Workflow must be active before
manual run')`), `actionsService.invoke`'s catch block records the invocation as `'failed'` and
still commits and returns normally with **HTTP 201**, embedding only the stringified error message
(`error_text`) — the original status code is discarded (the only status that is specially
preserved is `501`, for the "not implemented" case). Calling `POST /workflows/:id/manual-runs`
directly for the same bad `workflow_id` surfaces a genuine `404`; calling the same operation via
`POST /actions/invoke` with `action_kind: 'action.workflow.run'` instead always returns `201` with
`status: 'failed'` embedded. This is an inconsistent API contract for the same underlying
operation reached through two different entry points, and it means client error-handling code
(and standard 4xx/5xx-based alerting) cannot easily distinguish "bad request" from "downstream
failure" through the actions API without string-matching `error_text`.

**Fix:** Either document this as an intentional "always-201, poll status" contract for the actions
API (and note the tradeoff), or special-case common client errors (4xx `AppError`s) similarly to
how `501` is already special-cased, re-throwing them instead of absorbing them into a generic
`'failed'` invocation.

## Info

### IN-01: `GET /actions/invocations/:id` does not validate that `:id` is a UUID before querying

**File:** `apps/api/src/domains/actions/actions.controller.ts:11-14`
**Issue:** `req.params.id` is passed straight to `actionsRepository.invocationDetail`, whose SQL
casts the parameter against the `UUID` column type. A malformed id (e.g. `abc`) will cause
Postgres to throw an "invalid input syntax for type uuid" error, which is not specifically
handled and will surface as a generic 500 rather than a clean 400. This mirrors the existing
`workflows` domain's `getWorkflowRun` pattern, so it is not a new regression, but it is worth
tightening while the domain is still new.
**Fix:** Validate `req.params.id` with a UUID-shaped Zod schema (or `zod.string().uuid()`) before
calling into the service, returning `AppError(400, 'Invalid invocation id')` on failure.

### IN-02: Unreachable/misleading `default` branch in `CapabilityService.can`

**File:** `apps/api/src/core/capabilities/index.ts:81-88`
**Issue:** The `switch` over `CapabilityName` is exhaustive given the type union, so the `default`
branch is unreachable under normal TypeScript usage. It returns `reason: 'missing-user'` even
though `ctx.user` was already confirmed non-null earlier in the function (`:50-52`), which would
be a misleading diagnostic if this branch were ever hit (e.g. via a type-unsafe caller or a JS
consumer bypassing TS).
**Fix:** Either remove the now-truly-unreachable default (letting TS enforce exhaustiveness with a
`never` check), or give it a reason that isn't self-contradictory, e.g. a dedicated
`'unknown-capability'` reason value.

---

_Reviewed: 2026-07-21T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
