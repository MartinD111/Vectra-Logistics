---
phase: 93
slug: 93-tendering-schema-ranking-config-bridge
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-09-29
---

# Phase 93 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js Test Runner (`node:test` + `node:assert/strict`) |
| **Config file** | `apps/api/package.json` |
| **Quick run command** | `node --require ts-node/register --test apps/api/src/domains/tendering/tendering-phase93.test.ts` |
| **Full suite command** | `npm run test` (via `scripts/test-api.mjs tendering`) |
| **Estimated runtime** | ~3.5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `node --require ts-node/register --test apps/api/src/domains/tendering/tendering-phase93.test.ts`
- **After every plan wave:** Run full suite command
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 93-01-01 | 01 | 1 | RANK-01 | T-93-01 | SQL injection prevented via parameterized query | unit | `node --require ts-node/register --test apps/api/src/domains/tendering/tendering-phase93.test.ts` | ❌ W0 | ⬜ pending |
| 93-01-02 | 01 | 1 | RANK-01 | T-93-02 | Input validation rejects negative or invalid weights | unit | `node --require ts-node/register --test apps/api/src/domains/tendering/tendering-phase93.test.ts` | ❌ W0 | ⬜ pending |
| 93-02-01 | 02 | 2 | RANK-02 | T-93-03 | Custom weights normalized to 1.0 preventing scoring overflow | integration | `node --require ts-node/register --test apps/api/src/domains/tendering/tendering-phase93.test.ts` | ❌ W0 | ⬜ pending |
| 93-02-02 | 02 | 2 | CORE-02 | T-93-04 | Tenant isolation enforced on EDI transaction link | integration | `node --require ts-node/register --test apps/api/src/domains/tendering/tendering-phase93.test.ts` | ❌ W0 | ⬜ pending |
| 93-03-01 | 03 | 3 | RANK-01 | — | UI displays accurate candidate scores and preset pills | manual / visual | Visual inspection via workspaces app | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/domains/tendering/tendering-phase93.test.ts` — stubs and tests for `RANK-01`, `RANK-02`, and `CORE-02`.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Waterfall modal candidate preview and preset selector rendering | RANK-01, UI | Frontend UI interaction and visual layout | Open Dispatch loads table, click "Configure & Preview", verify preset pills and score breakdowns |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 5s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-29
