---
phase: 94
slug: closed-loop-edi-cascade-atomic-transitions
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-09-30
---

# Phase 94 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js native test runner (`node:test`) + `node:assert/strict` |
| **Config file** | `apps/api/tsconfig.json` |
| **Quick run command** | `node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts` |
| **Full suite command** | `node --require ts-node/register --test src/domains/tendering/tendering-phase93.test.ts src/domains/tendering/waterfall.service.test.ts src/domains/edi/edi990.service.test.ts src/domains/tendering/tendering-phase94.test.ts` |
| **Estimated runtime** | ~12 seconds |

---

## Sampling Rate

- **After every task commit:** Run `node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts`
- **After every plan wave:** Run full tendering suite command
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 94-01-01 | 01 | 1 | CORE-01 | T-94-01 | Atomically locks `load_tenders` row using `SELECT ... FOR UPDATE` | unit | `node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts` | ❌ W0 | ⬜ pending |
| 94-01-02 | 01 | 1 | CORE-01 | T-94-02 | Rejects late EDI 990 Accept with 409 and preserves next carrier offer | concurrency | `node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts` | ❌ W0 | ⬜ pending |
| 94-02-01 | 02 | 2 | CORE-04 | T-94-03 | Emits X12 204 with B2A01='01' on timeout, force timeout, and withdrawal | unit | `node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts` | ❌ W0 | ⬜ pending |
| 94-02-02 | 02 | 2 | CORE-04 | T-94-04 | Catches EDI 204 cancellation errors and advances waterfall without delay | unit | `node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts` | ❌ W0 | ⬜ pending |
| 94-03-01 | 03 | 3 | CORE-03 | T-94-05 | Inbound 990 Decline ('D') cancels BullMQ job and immediately offers next carrier | integration | `node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts` | ❌ W0 | ⬜ pending |
| 94-03-02 | 03 | 3 | CORE-03 | T-94-06 | Inbound 990 Counter-Offer ('C') pauses waterfall and routes to manual review | integration | `node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/domains/tendering/tendering-phase94.test.ts` — test suite stubs for CORE-01, CORE-03, CORE-04
- [ ] Existing `raceLockedTransactions` helper in `apps/api/src/core/testUtils/concurrentRace.ts` utilized for concurrency race validation

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| *None* | — | — | All phase behaviors have automated unit, concurrency, and integration tests. |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-30
