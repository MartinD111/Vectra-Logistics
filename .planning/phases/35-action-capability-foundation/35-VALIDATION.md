---
phase: 35
slug: action-capability-foundation
status: draft
nyquist_compliant: true
wave_0_complete: true
created: 2026-07-20
updated: 2026-07-21
---

# Phase 35 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js built-in test runner (`node:test`) via `ts-node/register` |
| **Config file** | none — invoked directly via `apps/api/package.json`'s `test` script |
| **Quick run command** | `cd apps/api && node --require ts-node/register --test src/domains/actions/<file>.test.ts` (per-task, run the specific new/modified test file) |
| **Full suite command** | `npm --prefix apps/api test` |
| **Type-check command** | `npm --prefix apps/api run build` (used by contract/wiring-only tasks with no new runtime logic to unit-test) |
| **Estimated runtime** | ~5-10 seconds (small, mocked-DB unit suite; no live Postgres required for automated tests) |

---

## Sampling Rate

- **After every task commit:** Run the task's specific `<verify><automated>` command (either the relevant `*.test.ts` file or `npm --prefix apps/api run build`)
- **After every plan wave:** Run `npm --prefix apps/api test` (full suite)
- **Before `/gsd:verify-work`:** Full suite must be green, plus the Plan 35-06 Task 2 manual D-04 checkpoint must be approved
- **Max feedback latency:** ~10 seconds (all automated checks are either `tsc` or a single mocked-DB test file, no live infrastructure dependency)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 35-01-01 | 01 | 1 | ACT-01, ACT-03 | T-35-01, T-35-04 | Migration creates closed-vocabulary CHECK constraints + idempotency unique constraint | structural | `node -e "..."` (see plan) | ❌ W0 | ⬜ pending |
| 35-01-02 | 01 | 1 | ACT-01 | T-35-01, T-35-03 | ActionKind union + Zod schemas closed; CreateGrantSchema has no company_id | type-check | `npm --prefix apps/api run build` | ❌ W0 | ⬜ pending |
| 35-02-01 | 02 | 1 | ACT-03 | T-35-06 | publishDurableEvent dispatches via static registry, behavior-preserving | unit | `node --require ts-node/register --test src/core/events/outbox.test.ts` | ✅ (extends existing) | ⬜ pending |
| 35-02-02 | 02 | 1 | ACT-02 | T-35-02 (partial) | 'action.invoke' resolves to coarse authenticated-company check | type-check | `npm --prefix apps/api run build` | ❌ W0 | ⬜ pending |
| 35-03-01 | 03 | 2 | ACT-02, ACT-03 | T-35-04, T-35-09, T-35-02 (supporting) | Idempotent insert-or-find; every query tenant-scoped; findGrant uncached | unit | `node --require ts-node/register --test src/domains/actions/actions.repository.test.ts` | ❌ W0 | ⬜ pending |
| 35-04-01 | 04 | 2 | ACT-01, ACT-03 | T-35-08 | Single shared notification executor; workflows.service.ts 4 existing tests still pass | unit (regression) | `node --require ts-node/register --test src/domains/workflows/workflows.service.test.ts` | ✅ (existing) | ⬜ pending |
| 35-04-02 | 04 | 2 | ACT-01, ACT-03 | T-35-06, T-35-10 | ACTION_HANDLERS static+closed; action.workflow.run genuinely delegates; not-implemented kinds throw 501 | type-check | `npm --prefix apps/api run build` | ❌ W0 | ⬜ pending |
| 35-05-01 | 05 | 3 | ACT-04 | T-35-05 | redactPayload denylist-redacts sensitive keys at any depth | type-check | `npm --prefix apps/api run build` | ❌ W0 | ⬜ pending |
| 35-05-02 | 05 | 3 | ACT-01, ACT-02, ACT-03, ACT-04 | T-35-01, T-35-02, T-35-03, T-35-04, T-35-05, T-35-07, T-35-11 | invoke() enforces vocabulary, grant, idempotency, redaction, audit end-to-end | unit | `node --require ts-node/register --test src/domains/actions/actions.service.test.ts` | ❌ W0 | ⬜ pending |
| 35-06-01 | 06 | 4 | ACT-02, ACT-04 | T-35-02, T-35-12, T-35-09 | Routes correctly gated; domain mounted | type-check | `npm --prefix apps/api run build` | ❌ W0 | ⬜ pending |
| 35-06-02 | 06 | 4 | ACT-04 (D-04) | — | Real end-to-end API call produces real, redacted, audited rows | manual | operator-run curl/Postman + direct SQL, see plan `<how-to-verify>` | N/A — manual by design | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/domains/actions/actions.repository.test.ts` — created in Plan 35-03, covers ACT-02/ACT-03 repository-level behavior
- [ ] `apps/api/src/domains/actions/actions.service.test.ts` — created in Plan 35-05, covers ACT-01 through ACT-04 service-level behavior
- [ ] `apps/api/src/core/events/outbox.test.ts` — extended (not created) in Plan 35-02 with a new registry-dispatch test
- [ ] Framework install: none — `node:test` already wired via the existing `apps/api` `test` npm script

*All Wave 0 gaps are closed within this phase's own plans (35-03, 35-05 create the missing test files; 35-02 extends an existing one) — no cross-phase dependency.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real end-to-end action invocation against a live API + Postgres, producing inspectable rows in `action_invocations`, `action_invocation_steps`, `activity_events` | ACT-03, ACT-04 (D-04) | D-04 explicitly declines a UI trigger this phase and no HTTP-level test framework (e.g. supertest) exists in this codebase — unit tests mock `db`/`client`, so live-DB row shape and the full HTTP request/response cycle are unverified by automation | See Plan 35-06 Task 2 `<how-to-verify>` — 7 numbered steps covering grant creation, successful invocation, idempotent replay, not-implemented 501 path, and direct SQL inspection |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies (10 of 11 tasks are `<automated>`; the 1 exception is Plan 35-06 Task 2, explicitly `<manual>` per D-04's locked decision, not a gap)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify (only 1 manual task total, at the very end of the wave sequence)
- [x] Wave 0 covers all MISSING references (actions.repository.test.ts, actions.service.test.ts created within this phase's own plans; outbox.test.ts extended)
- [x] No watch-mode flags
- [x] Feedback latency < 10s (mocked-DB unit tests, no live infra in the automated path)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-07-21 (by planner, at plan-creation time — per-task automated commands verified against actual `apps/api/package.json` test script and existing test file patterns)
