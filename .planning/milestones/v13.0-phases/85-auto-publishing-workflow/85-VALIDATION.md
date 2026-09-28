---
phase: 85
slug: auto-publishing-workflow
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-09-28
---

# Phase 85 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js native test runner (`node:test` + `node:assert/strict`) via `ts-node` |
| **Config file** | `apps/api/tsconfig.json` |
| **Quick run command** | `npm --prefix apps/api test -- src/domains/spot-market/spot-publishing.service.test.ts` |
| **Full suite command** | `npm --prefix apps/api test -- src/domains/spot-market/*.test.ts src/domains/tendering/waterfall.service.test.ts` |
| **Estimated runtime** | ~4 seconds |

---

## Sampling Rate

- **After every task commit:** Run quick run command
- **After every plan wave:** Run full suite command
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 85-01-01 | 01 | 1 | SPOT-03 | T-85-01, T-85-05 | SQL migration 085 adds `spot_market_postings` table with tenant FK, indexes, and collection schema updates | unit/migration | `npm run build --workspace=apps/api` | ❌ W0 | ⬜ pending |
| 85-01-02 | 01 | 1 | SPOT-03 | T-85-04 | Extend `ISpotProviderAdapter` with publishing/withdrawal methods; Timocom & Transporeon implement mock simulation | unit | `npm run build --workspace=apps/api` | ❌ W0 | ⬜ pending |
| 85-01-03 | 01 | 1 | SPOT-03 | T-85-01, T-85-02, T-85-03, T-85-04, T-85-05 | `SpotPublishingService` enforces strict margin semaphore gate, parallel multi-posting, posting persistence, and withdrawal sync | unit/integration | `npm --prefix apps/api test -- src/domains/spot-market/spot-publishing.service.test.ts` | ❌ W0 | ⬜ pending |
| 85-02-01 | 02 | 1 | SPOT-03 | T-85-07 | `WaterfallTenderingService` hooks into auto-publishing on exhaustion, wires auto-withdrawal into `acceptTender` | integration | `npm --prefix apps/api test -- src/domains/tendering/waterfall.service.test.ts` | ❌ W0 | ⬜ pending |
| 85-02-02 | 02 | 1 | SPOT-03 | T-85-06 | REST endpoints `/publish`, `/withdraw`, `/postings` authenticated with tenant validation; frontend client methods | route/controller | `npm run build --workspace=apps/api` | ❌ W0 | ⬜ pending |
| 85-02-03 | 02 | 2 | SPOT-03 | T-85-02, T-85-07, T-85-08 | Comprehensive integration tests verifying cascade to spot market, margin violation fallback, acceptance withdrawal, and controller actions | integration | `npm --prefix apps/api test -- src/domains/tendering/waterfall.service.test.ts src/domains/spot-market/spot-market.controller.test.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `database/migrations/085_spot_market_postings.sql` — Idempotent migration for spot market postings
- [ ] `apps/api/src/domains/spot-market/spot-publishing.service.test.ts` — Comprehensive unit test harness for publishing service
- [ ] Stubs and shared fixtures for Timocom and Transporeon freight offer publishing and withdrawal

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real Timocom / Transporeon live sandbox freight offer | SPOT-03 | Requires commercial API freight posting credentials | Set sandbox credentials in `/integrations`, exhaust carrier waterfall, and verify freight offer appears in exchange portal |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 5s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-28
