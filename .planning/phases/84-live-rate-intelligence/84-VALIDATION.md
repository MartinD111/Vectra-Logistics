---
phase: 84
slug: live-rate-intelligence
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-09-28
---

# Phase 84 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js native test runner (`node:test` + `node:assert/strict`) via `ts-node` |
| **Config file** | `apps/api/tsconfig.json` |
| **Quick run command** | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` |
| **Full suite command** | `npm --prefix apps/api test -- src/domains/spot-market/*.test.ts` |
| **Estimated runtime** | ~3 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts`
- **After every plan wave:** Run `npm --prefix apps/api test -- src/domains/spot-market/*.test.ts`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 84-01-01 | 01 | 1 | SPOT-02 | T-84-01 | SQL migration 084 adds `spot_rate_benchmarks` table with tenant FK and index; domain types | unit/migration | `node dist/scripts/migrate.js --dry-run` or migration check | ❌ W0 | ⬜ pending |
| 84-01-02 | 01 | 1 | SPOT-02 | T-84-03, T-84-04 | Haversine distance, 1.28x winding factor, EU tariff bands, deterministic route hash variance, equipment multipliers | unit | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-01-03 | 01 | 2 | SPOT-02 | T-84-02, T-84-05 | Provider adapter rate benchmark extensions with simulation bias & credential protection | unit | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-01-04 | 01 | 2 | SPOT-02 | T-84-01, T-84-02, T-84-04 | Rate intelligence orchestration: hierarchical matching, Redis 4h cache, PostgreSQL persistence, parallel aggregation, dual deltas, semaphore, margin ceiling cap, stale fallback | integration | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-01-05 | 01 | 3 | SPOT-02 | T-84-01, T-84-02, T-84-04, T-84-05 | Comprehensive test harness covering all 13 core validation scenarios (distance, bands, multipliers, hierarchy, directionality, multi-exchange, fail-open, dual deltas, semaphore, cap, 4h cache, tenant isolation, stale fallback) | integration | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-02-01 | 02 | 1 | SPOT-02 | T-84-06, T-84-07 | Authenticated rate intelligence REST endpoints: GET `/corridor`, GET `/loads/:loadId`, POST `/loads/:loadId/refresh`, GET `/history` with Zod parameter validation | route/controller | `npm --prefix apps/api test -- src/domains/spot-market/*.test.ts` | ❌ W0 | ⬜ pending |
| 84-02-02 | 02 | 2 | SPOT-02 | T-84-08 | Frontend client fetcher & React Query hooks for rate intelligence with force-refresh | frontend/build | `npm --prefix apps/workspaces run build` | ❌ W0 | ⬜ pending |
| 84-02-03 | 02 | 2 | SPOT-02 | T-84-09 | Spot market settings simulation default sliders (base €/km & variance) in SpotExchangeModal.tsx | frontend/build | `npm --prefix apps/workspaces run build` | ❌ W0 | ⬜ pending |
| 84-02-04 | 02 | 3 | SPOT-02 | T-84-04, T-84-09 | Interactive RateIntelligenceCard with semaphore, spread bar, dual deltas, posting cap alert, simulated badge, sensitivity slider, embedded in TenderDetailDrawer.tsx | frontend/build | `npm --prefix apps/workspaces run build` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `database/migrations/084_spot_rate_benchmarks.sql` — Idempotent migration for rate benchmark snapshots
- [ ] `apps/api/src/domains/spot-market/rate-intelligence.service.test.ts` — Comprehensive unit & integration test harness covering 13 scenarios
- [ ] Stubs and shared fixtures for Timocom and Transporeon rate benchmark responses

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real live Timocom/Transporeon sandbox credentials | SPOT-02 | Requires live third-party commercial enterprise contracts and credentials | Configure credentials in `/integrations`, click Test Connection, and query corridor rates |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 5s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-28
