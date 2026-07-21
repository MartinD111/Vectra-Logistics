---
phase: 36
slug: mini-program-to-durable-action-wiring
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-07-21
approved: 2026-07-21
---

# Phase 36 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | No framework — plain `node:assert`-based smoke scripts run via `npx tsx`, matching the only existing frontend test precedent in this app (`apps/workspaces/src/components/tree/treeFilters.test.ts`, `treeFindPath.test.ts`); no jest/vitest config exists in `apps/workspaces` |
| **Config file** | none — each smoke file is invoked directly via `npx tsx <file>`; no `package.json` `test` script exists yet in `apps/workspaces` |
| **Quick run command** | `npx tsx <changed-test-file>.test.ts` (run the specific smoke test for whichever file the current task just touched) |
| **Full suite command** | Run all 4 new frontend smoke files individually: `npx tsx apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts && npx tsx apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts && npx tsx apps/workspaces/src/lib/miniProgram/plugins/durableAction.test.ts && npx tsx apps/workspaces/src/lib/miniProgram/plugins/examples.test.ts`, plus `npm --prefix apps/workspaces run build` (compile/type-check gate) and `npm --prefix apps/api test` (backend regression — Phase 36 makes zero backend changes, so this must stay green as a pure regression check, not new coverage) |
| **Estimated runtime** | ~1-2s per `tsx` smoke file (4 files, ~5-8s total); `npm --prefix apps/workspaces run build` ~30-90s; `npm --prefix apps/api test` ~existing baseline, unaffected by this phase |

---

## Sampling Rate

- **After every task commit:** Run the `npx tsx` smoke test for the file(s) that task just created/modified (see Per-Task Verification Map below); for non-test tasks (e.g. Plan 36-01 Task 2, Plan 36-02 Task 2), run `npm --prefix apps/workspaces run build` instead
- **After every plan wave:** Run the full suite command above (all 4 smoke files + build + backend regression)
- **Before `/gsd:verify-work`:** Full suite must be green; Plan 36-03's 3 manual checkpoints must all be explicitly operator-confirmed (no automated command substitutes for them)
- **Max feedback latency:** ~90 seconds (dominated by `npm --prefix apps/workspaces run build`; the `tsx` smoke tests themselves return in under 2 seconds each)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 36-01-01 | 01 | 1 | MPA-01 | T-36-01 | `validateManifest()` rejects `durableAction.kind` outside the 2-member implemented set; accepts valid/absent `durableAction` | unit | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` | ❌ created by this task | ⬜ pending |
| 36-01-02 | 01 | 1 | MPA-01 | T-36-SC / T-36-02 | `actions.api.ts` client compiles and mirrors `workflows.api.ts`'s shape; no runtime behavior test needed (pure typed wrapper, no logic) | build/compile | `npm --prefix apps/workspaces run build` | ❌ created by this task | ⬜ pending |
| 36-01-03 | 01 | 1 | MPA-01 (D-03) | T-36-01 | `manifest.ts`'s `IMPLEMENTED_DURABLE_ACTION_KINDS` matches the backend's actual non-stub `ACTION_HANDLERS` entries — lockstep enforced, not just documented | unit (text-parsing drift check) | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts` | ❌ created by this task | ⬜ pending |
| 36-02-01 | 02 | 2 | MPA-02 | T-36-05 / T-36-06 | `mapConfigFrom`/`buildActionInput` produce fresh-per-click idempotency keys, never reused; `mapActionErrorMessage` maps 403/501/other to fixed human-readable strings | unit | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/durableAction.test.ts` | ❌ created by this task | ⬜ pending |
| 36-02-02 | 02 | 2 | MPA-01, MPA-02 | T-36-04 / T-36-05 / T-36-06 / T-36-07 | `runAction()` calls the real endpoint post-sandbox, branches on `invocation.status` (resolved-failed ≠ success), reuses one `clickKey` across both idempotency-key layers | build/compile (no React component test framework exists in this app — behavior proven live in Plan 36-03) | `npm --prefix apps/workspaces run build` | ❌ modified by this task | ⬜ pending |
| 36-02-03 | 02 | 2 | MPA-01, MPA-02 (D-04/D-10/D-11) | T-36-07 | "Run Workflow" example plugin is `origin: 'builtin'`, bound to `durableAction: { kind: 'action.workflow.run' }`, and passes `validateManifest()` | unit | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/examples.test.ts` | ❌ created by this task | ⬜ pending |
| 36-03-01 | 03 | 3 | MPA-02 (Pitfall #2) | T-36-08 | Capability grants exist for `action.workflow.run`/`action.notification.create` for the test tenant | manual (checkpoint:human-action) | N/A — manual by design, no test infra for admin-gated grant creation | N/A | ⬜ pending |
| 36-03-02 | 03 | 3 | MPA-02 (Pitfall #3) | T-36-10 | A real, `active` workflow with exactly one `action.notification.create` node is configured as the plugin's target | manual (checkpoint:human-action) | N/A — manual by design, requires an authenticated builder session | N/A | ⬜ pending |
| 36-03-03 | 03 | 3 | MPA-02 (success criteria #3, #4) | T-36-09 / T-36-10 | Real `workflow_runs` row on click; double-click produces exactly one invocation; two separate clicks produce two distinct idempotency keys; invalid-workflow click renders inline error, not false success | manual (checkpoint:human-verify, 7 numbered steps) | N/A — no browser-automation (Playwright/Cypress) infra exists in this repo; manual by design, matches Phase 35's own D-04 precedent | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

There is no separate "Wave 0" plan in this phase's wave structure (waves start at Wave 1 with Plan 36-01). The 4 new frontend smoke-test files RESEARCH.md flagged as Wave 0 gaps are instead closed inline, via `tdd="true"` tasks that write the failing test before the implementation (RED → GREEN), within their owning task:

- [ ] `apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` — created in Plan 36-01 Task 1 (tdd), covers MPA-01's closed-vocabulary validation
- [ ] `apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts` — created in Plan 36-01 Task 3, covers D-03's lockstep-enforcement requirement
- [ ] `apps/workspaces/src/lib/miniProgram/plugins/durableAction.test.ts` — created in Plan 36-02 Task 1 (tdd), covers MPA-02's key-freshness and error-mapping requirements at the unit level
- [ ] `apps/workspaces/src/lib/miniProgram/plugins/examples.test.ts` — created in Plan 36-02 Task 3, covers the "Run Workflow" proof-of-concept plugin's validity
- [ ] Framework install: none required — `npx tsx` already resolvable today (confirmed: `tsx v4.23.1`, transitively present in `package-lock.json` at `^4.8.1`); if a fresh environment finds it unavailable, `npm install -D tsx --workspace @vectra/workspaces` is the fix and introduces no new untrusted package

`wave_0_complete: false` in this document's frontmatter reflects that these files do not exist on disk yet as of this revision — they are created during phase execution, not pre-staged ahead of it. This is intentional (matches this repo's TDD convention of writing the test immediately before its implementation within the same task) and is not a gap requiring a separate Wave 0 plan.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| A capability grant for `action.workflow.run`/`action.notification.create` exists for the test tenant | MPA-02 (Pitfall #2) | Grant creation requires an authenticated `workspace.admin` session against a running API; no seed migration exists and creating one is explicitly out of this phase's scope (deferred to Phase 37's PLG-04) | Plan 36-03 Task 1: call `POST /api/v1/actions/grants` twice (once per action kind) as `workspace.admin`, then confirm via `GET /api/v1/actions/grants` |
| A real, `active` workflow with exactly one `action.notification.create` node is configured as the plugin's target | MPA-02 (Pitfall #3) | Requires an authenticated builder session and either creating or confirming a specific workflow's graph shape/status; no fixture/seed workflow exists | Plan 36-03 Task 2: create/confirm the workflow in `/automations/builder`, publish if draft, copy its id into the "Run Workflow" plugin's settings |
| A mini-program click produces a real `workflow_runs` row, confirmed via direct SQL | MPA-02 (success criterion #3) | No browser-automation (Playwright/Cypress) infrastructure exists in this repo; requires a running API + Postgres + browser session | Plan 36-03 Task 3, step 3-4: click "Run Workflow", then `SELECT ... FROM action_invocations`/`workflow_runs ORDER BY created_at DESC LIMIT 1` |
| Double-click does not double-execute; two separate clicks produce two distinct idempotency keys | MPA-02 (success criterion #4) | Requires real-time UI interaction (rapid double-click) observed via DevTools Network tab against a live dev server; no component-level test framework exists in `apps/workspaces` | Plan 36-03 Task 3, steps 5-6: rapid double-click (confirm 1 request), then a separate non-overlapping click (confirm 2nd distinct `idempotency_key` row) |
| A resolved-but-failed invocation (`invocation.status: 'failed'`, HTTP 201) renders as an inline error, not a false success | MPA-02 (D-13, Blocker fix) | Requires observing live UI state (inline message color/text) after pointing the plugin at an invalid/draft workflow and clicking; no component test framework exists | Plan 36-03 Task 3, step 7: point at a non-existent/draft workflow id, click, confirm a short human-readable inline error renders (not "Action completed") |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies — all 6 automated tasks (Plans 36-01/36-02) have an `<automated>` verify command; all 3 manual tasks (Plan 36-03) are `checkpoint:human-action`/`checkpoint:human-verify` by necessity (no browser-automation infra, admin-session-gated setup), documented above
- [x] Sampling continuity: no 3 consecutive tasks without automated verify — Plan 36-03's 3 consecutive manual tasks are the sole exception, and are explicitly justified (live end-to-end proof against a running system, mirroring Phase 35's own D-04 precedent) rather than an oversight
- [x] Wave 0 covers all MISSING references — the 4 new smoke-test files are accounted for above and mapped to the specific task that creates each one (no standalone Wave 0 plan needed given this repo's inline-TDD convention)
- [x] No watch-mode flags — all commands are one-shot (`npx tsx <file>`, `npm run build`, `npm test`), none use `--watch`
- [x] Feedback latency < 90s — dominated by the Next.js build step; the `tsx` smoke tests themselves return in under 2 seconds each
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-07-21
