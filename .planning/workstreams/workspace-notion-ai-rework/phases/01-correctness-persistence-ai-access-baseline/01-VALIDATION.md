---
phase: 01
slug: correctness-persistence-ai-access-baseline
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-10-07
---

# Phase 01 — Validation Strategy

> Validation contract for the correctness, persistence, and AI access baseline.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | TypeScript compiler, Node.js `node:test`, and plain Node/ts-node web smoke tests |
| **Config file** | `apps/workspaces/tsconfig.json`; API tests use the `@vectra/api` workspace config |
| **Quick run command** | `npm run test:web -- "saveQueue.test.ts"` |
| **Full suite command** | `npm run typecheck:web` followed by the focused web and API tests listed below |
| **Estimated runtime** | Not measured; run the focused tests first and record actual duration during execution |

## Sampling Rate

- **After every task commit:** Run the narrow test for the changed behavior and the relevant app typecheck when types changed.
- **After every plan wave:** Run the full Phase 1 test set below.
- **Before `/gsd:verify-work`:** Complete the Phase 1 test set and record any unrelated failures separately.
- **Max feedback latency:** Keep each task's focused check narrow; no measured runtime is available yet.

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 1 | STAB-01 | — | Tender lifecycle types remain aligned with persisted statuses | typecheck + smoke | `npm run typecheck:web`; `npm run test:web -- "ControlTower.test.ts"` | Existing | ⬜ pending |
| 01-01-02 | 01 | 1 | STAB-02 | — | Marker hooks remain unconditional on invalid-coordinate paths | lint + render-path review | `npm run lint --workspace @vectra/workspaces` | Existing lint config; add focused regression coverage only if needed | ⬜ pending |
| 01-01-03 | 01 | 1 | STAB-01 | — | AI action vocabulary matches authoritative manifest and rejects unknown tokens | web smoke | `npm run test:web -- "aiGenerator.test.ts"` | Existing in worktree | ⬜ pending |
| 01-02-01 | 02 | 1 | STAB-03 | T-01-02 | Any authenticated same-company user can read sanitized AI config; only admins can write it | API route test | `npm run test --workspace @vectra/api -- src/domains/ai/ai.routes.test.ts` | Existing in worktree | ⬜ pending |
| 01-03-01 | 03 | 1 | STAB-04 | T-01-04, T-01-06 | Save queue orders revisions and retains failed data for retry | unit | `npm run test:web -- "saveQueue.test.ts"` | Existing in worktree | ⬜ pending |
| 01-03-02 | 03 | 1 | STAB-04 | T-01-05, T-01-06 | Page UI reflects the latest revision across session changes; failed saves remain retryable and unmount flush is best-effort | unit + targeted smoke | `npm run typecheck:web`; `npm run test:web -- "saveQueue.test.ts"` | Existing in worktree | ⬜ pending |
| 01-04-01 | 04 | 1 | STAB-05 | T-01-07 | Parent pages remain tenant/project scoped | API service test | `npm run test --workspace @vectra/api -- src/domains/projects/projects.page-parent.test.ts src/domains/projects/projects.service.test.ts` | Existing in worktree | ⬜ pending |
| 01-04-02 | 04 | 1 | STAB-05 | T-01-08 | Activity results are keyed by limit | query-key test | `npm run test:web -- "projectActivityQueryKey.test.ts"`; `npm run typecheck:web` | Planned in 01-04-PLAN.md | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

## Wave 0 Requirements

Existing TypeScript, web smoke-test, and API `node:test` infrastructure covers the phase. Confirm the exact focused-test argument behavior when executing the plans; add only missing regression coverage identified by the plan.

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Rapid successive edits followed by page navigation keep the newest content and truthful save status | STAB-04 | Unit tests cover queue ordering, but the integrated page lifecycle and visible status should also be checked in the browser | Edit a page twice quickly, navigate away while saving, return, and confirm the latest content persisted; repeat with a failed save and confirm the error/dirty state remains retryable. |

## Validation Sign-Off

- [ ] Every plan task has an automated verification command or an explicit dependency on existing infrastructure.
- [ ] No three consecutive tasks lack automated verification.
- [ ] Existing infrastructure covers all phase requirements; any missing test references are addressed before implementation.
- [ ] No watch-mode flags are used.
- [ ] Actual feedback latency is recorded during execution.
- [ ] `nyquist_compliant: true` is set after validation evidence is complete.

**Approval:** pending
