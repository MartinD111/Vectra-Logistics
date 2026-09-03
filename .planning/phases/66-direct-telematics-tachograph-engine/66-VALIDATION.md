---
phase: 66
slug: direct-telematics-tachograph-engine
status: ready
nyquist_compliant: true
wave_0_complete: true
created: 2026-09-03
---

# Phase 66 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js built-in test runner (`node:test` via `npx tsx --test`) |
| **Config file** | None — native runner |
| **Quick run command** | `npx tsx --test apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts` |
| **Full suite command** | `npx tsx --test apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts apps/api/src/domains/fleet/telematics.service.test.ts apps/api/src/workers/telematics.worker.test.ts` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run quick run command
- **After every plan wave:** Run full suite command
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 66-01-01 | 01 | 1 | TELEM-01 | T-66-01 | Rejects unauthenticated webhooks | unit | `npx tsx --test apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts` | ✅ | ⬜ pending |
| 66-01-02 | 01 | 1 | TELEM-02 | T-66-03 | Stops transition to arrived/departed while respecting manual override | unit | `npx tsx --test apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts` | ✅ | ⬜ pending |
| 66-02-01 | 02 | 2 | TELEM-03 | T-66-04 | Calculates AETR continuous, daily, and weekly limits and flags warning/violation | unit | `npx tsx --test apps/api/src/domains/fleet/telematics.service.test.ts` | ❌ W0 | ⬜ pending |
| 66-02-02 | 02 | 2 | TELEM-03 | T-66-04 | Renders AETR compliance badges in dispatch assignment and fleet blocks | build/types | `npx tsc --noEmit -p apps/workspaces/tsconfig.json` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts` — existing webhook & override tests
- [ ] `apps/api/src/domains/fleet/telematics.service.test.ts` — unit test suite for EC 561-2006 tachograph driving limits and edge cases

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real-time Socket.io stop update in Dispatch UI | TELEM-02 | Browser WebSocket connection | Open `/dispatch`, send webhook via curl, observe stop status update without reload |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-03
