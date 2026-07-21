---
phase: 35-action-capability-foundation
verified: 2026-07-21T18:44:08Z
status: gaps_found
score: 15/16 must-haves verified
overrides_applied: 0
gaps:
  - truth: "Audit trail / invocation status accurately reflects the true outcome of the delegated handler (ACT-03 durability intent + ACT-04 audit-trail accuracy — 'status' field)"
    status: partial
    reason: >
      Code-review finding CR-01 (35-REVIEW.md, Critical): `action.workflow.run`'s handler
      (actions.handlers.ts:58-63) passes through workflowsService.manualRun's result without
      inspecting `detail.run.status`. manualRun swallows business failures internally and
      returns normally with `run.status: 'failed'` instead of throwing. actionsService.invoke
      (actions.service.ts:99-119) only distinguishes success/failure by whether the handler
      threw, so a business-failed workflow run is persisted and audited as
      action_invocations.status = 'succeeded' while the embedded output_redacted.status says
      'failed'. Verified directly in code (actions.handlers.ts:58-63, actions.service.ts:100-119)
      and confirmed the regression is untested: actions.service.test.ts's
      "invoke action.workflow.run genuinely delegates..." test (line 250) only exercises the
      default workflowRun() fixture whose status is 'succeeded' — the failure path is never
      exercised by any of the 31 passing tests. This affects only the action.workflow.run kind's
      failure path; action.notification.create, and the record.update/connector.invoke 501 paths
      are unaffected and correctly tracked.
    artifacts:
      - path: "apps/api/src/domains/actions/actions.handlers.ts"
        issue: "Line 58-63: 'action.workflow.run' handler returns detail.run.status verbatim without checking it against 'succeeded' before returning normally; a 'failed' embedded status is never surfaced as a thrown error to actionsService.invoke's success/failure branch."
      - path: "apps/api/src/domains/actions/actions.service.ts"
        issue: "Line 99-119: invoke() only treats a handler call as failed if it throws — it never inspects the handler's own returned output for a business-failure signal, so action_invocations.status and the recordEvent() audit payload's status both read 'succeeded' for a workflow run that actually failed."
    missing:
      - "In ACTION_HANDLERS['action.workflow.run'], check `detail.run.status !== 'succeeded'` and throw `AppError(502, detail.run.error_text ?? 'Workflow run did not succeed')` instead of returning the failed status silently (fix proposed verbatim in 35-REVIEW.md CR-01)."
      - "Add a regression test in actions.service.test.ts mocking workflowsService.manualRun to resolve with run: workflowRun({ status: 'failed' }) and asserting the resulting action_invocations.status is 'failed', not 'succeeded'."
---

# Phase 35: Action & Capability Foundation Verification Report

**Phase Goal:** Establish the action-capability foundation — a closed, versioned action vocabulary; durable, tenant-scoped, idempotent invocation storage; two-layer authorization (coarse `action.invoke` capability + fine-grained per-tenant grant); a static per-kind handler dispatch registry; and a redacted audit trail — culminating in a real, reachable HTTP surface proven end-to-end via manual verification (no new UI ships this phase).

**Verified:** 2026-07-21T18:44:08Z
**Status:** gaps_found
**Re-verification:** No — initial verification (retry after a prior mid-response API failure; no earlier VERIFICATION.md existed)

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | ACT-01: Fixed 4-member `ActionKind` vocabulary, every kind has input+output Zod schemas; undeclared kind rejected at outermost parse | ✓ VERIFIED | `actions.types.ts` `ACTION_KINDS`/`ActionKind`; `dto/actions.dto.ts` `ACTION_INPUT_SCHEMAS`/`ACTION_OUTPUT_SCHEMAS` cover all 4 kinds; `ActionInvokeEnvelopeSchema` uses `z.enum(ACTION_KINDS)`; test `invoke rejects an undeclared action_kind with 400 before findGrant runs` passes |
| 2 | ACT-01: DB-level closed vocabulary (CHECK constraint), defense in depth beyond Zod | ✓ VERIFIED | `030_actions.sql` — 2 identical `CHECK (action_kind IN (...))` constraints on `action_invocations` and `installed_action_grants` |
| 3 | ACT-02: Coarse `action.invoke` capability exists, checked via `assertCapability`/`requireCapability` | ✓ VERIFIED | `capabilities/index.ts` — `'action.invoke'` in `CapabilityName` union, falls into the authenticated-company case group (not admin-only); `actions.routes.ts` gates `POST /invoke` with `requireCapability('action.invoke')` |
| 4 | ACT-02: Fine-grained per-`(tenant, action_kind)` grant required even when the coarse capability passes; queried fresh on every call, never cached | ✓ VERIFIED | `actions.service.ts:44-47` calls `actionsRepository.findGrant` after both Zod parses, before dispatch; test `invoke rejects with 403 when no grant exists even with a valid action.invoke capability` passes |
| 5 | ACT-03: Idempotent insert-or-find on `UNIQUE(tenant_id, action_kind, idempotency_key)`; repeated calls dedupe, handler runs exactly once | ✓ VERIFIED | `actions.repository.ts::createOrFindInvocation` uses `ON CONFLICT ... DO NOTHING` + SELECT fallback; test `invoke deduplicates a repeated idempotency key without re-running the handler` passes |
| 6 | ACT-03: Every repository query touching the 3 new tables is tenant-scoped | ✓ VERIFIED | All `actions.repository.ts` methods bind `tenant_id`/`tenantId`; test `repository tenant scoping is present on action read/write SQL paths` passes |
| 7 | ACT-03: `action.workflow.run` genuinely delegates to `workflowsService.manualRun` (not a stub) | ✓ VERIFIED (success path only) | `actions.handlers.ts:58-63` calls `workflowsService.manualRun(ctx, ...)` directly, forwarding the real `ctx`; test proves the mock was called with the workflow id. **Caveat:** see Truth #14 below — the delegated call's own failure outcome is not correctly propagated |
| 8 | ACT-03/D-02: `action.record.update`/`action.connector.invoke` throw `AppError(501)`; still produce a durable failed row + audit event before the 501 surfaces | ✓ VERIFIED | `actions.handlers.ts::notImplemented`; `actions.service.ts` catches, records failed step + `markComplete('failed', ...)`, commits, then rethrows after `recordEvent`; test confirms both durable row and audit fire before 501 |
| 9 | ACT-03: `ACTION_HANDLERS` is a static compiled registry — no `eval`/`new Function`/dynamic `require` | ✓ VERIFIED | Manual read of `actions.handlers.ts` — plain object literal, no dynamic dispatch; grep for `eval(`/`new Function(` returns nothing |
| 10 | ACT-03 (prereq): `publishDurableEvent` dispatches via `EVENT_PROJECTORS` name-to-handler registry, not a hardcoded `if`; existing `records.collection.created` behavior unchanged | ✓ VERIFIED | `outbox.ts:198-204`; tests `publishDurableEvent projects records.collection.created...` and the new `...skips projection for an unregistered event_name...` both pass |
| 11 | ACT-03 (locked interpretation): no literal `event_outbox` row is written for action invocations — `action_invocations`' own UNIQUE constraint is the durability guarantee | ✓ VERIFIED (by design, per locked decision) | Zero occurrences of `insertDurableEvent` in `actions.service.ts`; test `invoke never calls insertDurableEvent — no event_outbox row is written...` passes. Per explicit phase-level locked decision (35-05-PLAN.md, 35-CONTEXT.md), this is intended behavior, not a gap |
| 12 | ACT-04: `recordEvent()` called exactly once per real (non-deduplicated) invocation, after the transaction commits, with redacted input/output | ✓ VERIFIED | `actions.service.ts:151-167` — `recordEvent` call is outside the `try/catch/finally` transaction block, gated by `shouldAudit`; test confirms exactly-once call and payload shape |
| 13 | ACT-04: No secret-shaped field reaches storage or the audit payload unredacted, at any nesting depth | ✓ VERIFIED | `actions.redaction.ts::redactPayload` — recursive, pattern-matches `password\|secret\|token\|api_key\|credential\|authorization\|...`; test `invoke redacts sensitive fields into both storage and the audit payload...` passes |
| 14 | ACT-03/ACT-04: The audit trail's `status` field accurately reflects the delegated handler's true business outcome, not just whether it threw | ✗ **FAILED (partial)** | **CR-01** (35-REVIEW.md, Critical) — confirmed directly in code: `action.workflow.run` business failures (`workflowsService.manualRun` returning normally with `run.status: 'failed'`) are recorded as `action_invocations.status = 'succeeded'`. Untested by any of the 31 passing tests — the workflow.run test only exercises the default `'succeeded'` fixture. See Gaps section |
| 15 | HTTP surface: all 4 routes (`POST /invoke`, `GET /invocations/:id`, `POST /grants`, `GET /grants`) mounted at `/api/v1/actions` and correctly gated | ✓ VERIFIED | `actions.routes.ts`, `domains/index.ts:25,52` — `router.use('/actions', actionsRouter)`; route-level `requireCapability` gates match plan spec exactly; `npm run build` passes |
| 16 | D-04: A real end-to-end API call against a live API + Postgres produces real, correctly redacted rows in `action_invocations`/`action_invocation_steps`/`activity_events`, with zero `event_outbox` rows for `action.invoked` | ✓ VERIFIED (human-verified) | Documented in 35-06-SUMMARY.md "Decisions Made" — operator ran all 7 D-04 steps directly with the orchestrator (sandboxed shell could not reach Docker) and typed "approve"; treated as legitimate per explicit task instructions, not a gap |

**Score:** 15/16 truths verified (1 partial failure — CR-01)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `database/migrations/030_actions.sql` | `action_invocations`, `action_invocation_steps`, `installed_action_grants` tables, CHECK constraints, UNIQUE constraints, indexes | ✓ VERIFIED | All 3 `CREATE TABLE IF NOT EXISTS` present; both CHECK-constraint occurrences present; both UNIQUE constraints present; no `INSERT INTO event_outbox` |
| `apps/api/src/domains/actions/actions.types.ts` | `ACTION_KINDS`, `ActionKind`, row interfaces, `ActionHandlerFn` | ✓ VERIFIED | All exports present, field-for-field match to plan spec |
| `apps/api/src/domains/actions/dto/actions.dto.ts` | Envelope schema, per-kind input/output schema registries, grant schema | ✓ VERIFIED | All exports present; `CreateGrantSchema` has exactly one field (`action_kind`), no `company_id` |
| `apps/api/src/core/events/outbox.ts` | `EVENT_PROJECTORS` registry | ✓ VERIFIED | Present, single entry, behavior-preserving (tested) |
| `apps/api/src/core/capabilities/index.ts` | `'action.invoke'` CapabilityName | ✓ VERIFIED | Present, coarse-gated, correct case group |
| `apps/api/src/domains/actions/actions.repository.ts` | Full CRUD/transactional surface | ✓ VERIFIED | All 8 methods present (`createOrFindInvocation`, `markRunning`, `markComplete`, `insertStep`, `invocationDetail`, `findGrant`, `createGrant`, `listGrants`); every query tenant-scoped |
| `apps/api/src/domains/actions/actions.handlers.ts` | `executeNotificationCreateAction`, `ACTION_HANDLERS` | ✓ VERIFIED (functionally wired) | Both exported; `action.workflow.run` entry has the CR-01 status-propagation defect noted above |
| `apps/api/src/domains/actions/actions.redaction.ts` | `redactPayload` | ✓ VERIFIED | Present, recursive, pattern matches all listed sensitive-key shapes |
| `apps/api/src/domains/actions/actions.service.ts` | `invoke`, `getInvocationDetail`, `createGrant`, `listGrants` | ✓ VERIFIED (with CR-01 caveat) | All 4 methods present; transaction/audit control flow matches plan spec exactly |
| `apps/api/src/domains/actions/actions.controller.ts` | 4 thin `asyncHandler`-wrapped delegates | ✓ VERIFIED | Present, 1-3 lines each, matches `workflows.controller.ts` idiom |
| `apps/api/src/domains/actions/actions.routes.ts` | Route wiring w/ capability gates | ✓ VERIFIED | All 4 routes present with correct gates |
| `apps/api/src/domains/index.ts` | `actionsRouter` mounted at `/actions` | ✓ VERIFIED | Import + `router.use('/actions', actionsRouter)` present |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| `dto/actions.dto.ts` | `actions.types.ts` | `ACTION_KINDS` import → `z.enum` | ✓ WIRED | Confirmed in source |
| `outbox.ts::publishDurableEvent` | `EVENT_PROJECTORS[event.event_name]` | registry lookup | ✓ WIRED | Confirmed; tests pass |
| `capabilities/index.ts` CapabilityName | authenticated-company case group | `case 'action.invoke':` | ✓ WIRED | Confirmed, correct group |
| `actions.repository.ts::createOrFindInvocation` | `action_invocations` UNIQUE constraint | `ON CONFLICT (...) DO NOTHING` | ✓ WIRED | Confirmed; tests pass |
| `actions.repository.ts::findGrant` | `installed_action_grants` | tenant+kind-scoped SELECT | ✓ WIRED | Confirmed; tests pass |
| `workflows.service.ts::manualRun` | `actions.handlers.ts::executeNotificationCreateAction` | direct import (workflows → actions) | ✓ WIRED | Confirmed; 4 pre-existing `workflows.service.test.ts` tests still pass |
| `actions.handlers.ts ACTION_HANDLERS['action.workflow.run']` | `workflowsService.manualRun` | direct call (actions → workflows) | ✓ WIRED, but ⚠️ **output not fully consumed** | Call happens genuinely (not a stub) but the returned `run.status` is not inspected before treating the call as successful — see Truth #14/CR-01 |
| `actions.service.ts::invoke` | `actionsRepository.findGrant` | queried every call, never cached | ✓ WIRED | Confirmed via source order + test |
| `actions.service.ts::invoke` | `activityLog.ts::recordEvent` | called once after COMMIT, redacted payload | ✓ WIRED | Confirmed via source order + test |
| `actions.service.ts::invoke` | `actions.redaction.ts::redactPayload` | applied to input and output before persistence | ✓ WIRED | Confirmed |
| `domains/index.ts` | `actions.routes.ts` | `router.use('/actions', actionsRouter)` | ✓ WIRED | Confirmed |
| `actions.routes.ts POST /invoke` | `requireCapability('action.invoke')` | route-level middleware | ✓ WIRED | Confirmed |
| `actions.routes.ts POST/GET /grants` | `requireCapability('workspace.admin')` | route-level middleware | ✓ WIRED | Confirmed |

### Data-Flow Trace (Level 4)

Not applicable in the traditional sense — this phase ships no UI, so there is no component render path to trace. The equivalent trace for a backend domain is the transaction control-flow trace performed above (Truths #5-14): request body → Zod parse → grant lookup → `ACTION_HANDLERS` dispatch → DB persistence → `recordEvent()`. That full path was traced and is real (backed by genuine DB queries and a genuine delegated `workflowsService.manualRun` call, not static/hardcoded returns), with the single confirmed defect being the status-accuracy issue documented under Truth #14 (CR-01).

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| API build compiles cleanly | `npm --prefix apps/api run build` | exit 0, no errors | ✓ PASS |
| Full actions + workflows + outbox test suite | `node --require ts-node/register --test src/domains/actions/actions.repository.test.ts src/domains/actions/actions.service.test.ts src/domains/workflows/workflows.service.test.ts src/core/events/outbox.test.ts` | 31/31 tests pass, 0 failures | ✓ PASS |
| No debt markers (TBD/FIXME/XXX/TODO/HACK/PLACEHOLDER) in actions-domain files or modified core files | `grep -rniE "TBD\|FIXME\|XXX\|TODO\|HACK\|PLACEHOLDER..."` across `actions/`, `030_actions.sql`, `outbox.ts`, `capabilities/index.ts` | No matches | ✓ PASS |

### Probe Execution

Not applicable — this phase has no `scripts/*/tests/probe-*.sh` files and none are referenced in any PLAN/SUMMARY. Step 7c: SKIPPED (no declared or conventional probes for this phase).

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|--------------|--------|----------|
| ACT-01 | 35-01, 35-04, 35-05 | Fixed, versioned, server-owned action catalog; untrusted callers cannot extend it | ✓ SATISFIED | Truths #1, #2 |
| ACT-02 | 35-02, 35-03, 35-05, 35-06 | Two-layer authorization: coarse `action.invoke` capability + fine-grained per-tenant grant, checked at execution time | ✓ SATISFIED | Truths #3, #4 |
| ACT-03 | 35-01, 35-02, 35-03, 35-04, 35-05 | Durable, idempotent execution producing `action_invocation` + step-log rows | ⚠️ **SATISFIED WITH KNOWN DEFECT** | Truths #5-#11 pass; Truth #14 (CR-01) shows the durable row's `status` field is not always accurate for delegated `action.workflow.run` business failures |
| ACT-04 | 35-05, 35-06 | Every invocation audit-logged (trigger source, action id, caller, status, redacted inputs/outputs) | ⚠️ **SATISFIED WITH KNOWN DEFECT** | Truths #12, #13 pass; Truth #14 (CR-01) — the audited `status` field inherits the same inaccuracy for `action.workflow.run` failures |

No orphaned requirements: REQUIREMENTS.md maps exactly ACT-01 through ACT-04 to Phase 35, and all 4 appear in the merged `requirements:` frontmatter across the 6 plans.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `apps/api/src/domains/actions/actions.handlers.ts` | 58-63 | Handler output not validated for embedded business failure before treating as success (CR-01) | 🛑 Blocker (goal-relevant, tracked as the phase gap above) | `action_invocations.status`/audit `status` incorrect for delegated workflow-run failures |
| `apps/api/src/core/capabilities/index.ts` | 62 | `reason: isWorkspaceAdmin(ctx) ? 'admin' : 'admin'` — dead ternary, both branches identical (WR-01, already in 35-REVIEW.md) | ⚠️ Warning | Diagnostic-only; does not affect actual allow/deny outcome for `action.invoke`/`workspace.admin` gates |
| `apps/api/src/domains/actions/actions.service.ts` | 116, 128 | `attempts: 1` hardcoded rather than using `markRunning`'s returned `attempts` (WR-02, already in 35-REVIEW.md) | ⚠️ Warning | Currently harmless (nothing retries yet); will corrupt step history once retries are added |
| `apps/api/src/domains/actions/actions.handlers.ts` | 13-27 | `executeNotificationCreateAction` hardcodes `type: 'workflow'` / `link: '/automations'` even for non-workflow callers (WR-03, already in 35-REVIEW.md) | ⚠️ Warning | Mislabels notification origin for direct `action.notification.create` callers |
| `apps/api/src/domains/actions/actions.handlers.ts` ↔ `workflows.service.ts` | — | Module-level import cycle, safe only because both references are call-time-only (WR-04, already in 35-REVIEW.md) | ⚠️ Warning | Fragile invariant; proven safe today by dedicated runtime check, but risky for future refactors |
| `database/migrations/030_actions.sql` | 13-14, 61-62 | `action_kind` CHECK vocabulary duplicated verbatim across 2 tables + the TS `ACTION_KINDS` array (3 places total) (WR-05, already in 35-REVIEW.md) | ⚠️ Warning | Adding a 5th action kind requires updating 3 locations in lockstep or inserts fail |
| `apps/api/src/domains/actions/actions.service.ts` | 120-139 | HTTP-level failures from the delegated workflow run are absorbed into a generic 201 "failed" invocation rather than surfacing the original status code (WR-06, already in 35-REVIEW.md) | ⚠️ Warning | Inconsistent API contract between `POST /workflows/:id/manual-runs` (real 404/400) and `POST /actions/invoke` (`action.workflow.run` always 201) |
| `apps/api/src/domains/actions/actions.controller.ts` | 11-14 | `:id` not validated as UUID before query (IN-01, already in 35-REVIEW.md) | ℹ️ Info | Malformed id surfaces as 500 instead of 400 |
| `apps/api/src/core/capabilities/index.ts` | 81-88 | Unreachable `default` branch with misleading `reason` (IN-02, already in 35-REVIEW.md) | ℹ️ Info | Cosmetic; branch is unreachable under normal TS usage |

All Warning/Info items above were already surfaced by the independent code review (35-REVIEW.md) and are carried forward here for completeness; only CR-01 rises to the level of a phase-goal-relevant gap under goal-backward verification, because it directly contradicts the observable truth that ACT-03/ACT-04's audit trail accurately reflects invocation outcome.

### Human Verification Required

None outstanding. D-04's manual end-to-end verification (7 steps: grant creation, successful invocation, idempotency dedupe, grant-check-before-dispatch 403/501 ordering, redacted DB row inspection, zero-`event_outbox`-rows confirmation) was already performed directly between the orchestrator and the human operator during Plan 35-06 execution (Docker was unreachable from the sandboxed execution shell), and the operator typed "approve" after confirming all 7 steps. This is documented in `35-06-SUMMARY.md`'s "Decisions Made" section and is treated as a legitimately completed human verification per explicit task instruction, not re-requested here.

### Gaps Summary

Phase 35 delivers a real, working `actions` domain: the closed vocabulary is genuinely closed (Zod + DB CHECK), the two-layer authorization genuinely requires both the coarse capability and a fresh per-tenant grant lookup on every call, the durable transaction genuinely deduplicates via a DB-level UNIQUE constraint, redaction is genuinely new and reaches both storage and the audit trail, and the full HTTP surface is mounted, gated, and was manually proven end-to-end against a live API and database. 31/31 automated tests pass and the API builds cleanly.

One confirmed, code-review-documented defect (CR-01) prevents a clean pass: `action.workflow.run`'s handler does not check the delegated `workflowsService.manualRun` call's own returned `run.status` before treating it as a success. Because `manualRun` swallows business failures internally (returns normally rather than throwing), a workflow run that genuinely fails is persisted and audited in `action_invocations`/`activity_events` as `status: 'succeeded'`. This is narrowly scoped — it affects only the `action.workflow.run` kind's business-failure path, not `action.notification.create`, not the 501 not-implemented paths, and not the vocabulary/authorization/idempotency/redaction guarantees, all of which are correctly implemented and test-proven. The fix is small and already specified verbatim in `35-REVIEW.md` (CR-01): check `detail.run.status !== 'succeeded'` in the handler and throw instead of returning silently, plus one regression test.

Because this defect directly undermines the observable truth that the audit trail (ACT-04) and durable invocation record (ACT-03) accurately reflect invocation outcome — not merely a cosmetic or forward-looking concern like the other Warning-level findings — it is reported as a phase gap rather than folded into the general anti-pattern list. Recommend either (a) a small closure plan targeting CR-01 specifically before Phase 36 builds on `action.workflow.run`, or (b) an explicit override if the team accepts the current behavior as an acceptable interim state, given Phase 36's own success criteria do not currently depend on `action_invocations.status` accuracy for workflow runs.

---

_Verified: 2026-07-21T18:44:08Z_
_Verifier: Claude (gsd-verifier)_
