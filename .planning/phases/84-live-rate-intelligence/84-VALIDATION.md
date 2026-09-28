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
| 84-01-01 | 01 | 1 | SPOT-02 | T-84-01 | SQL migration adds `spot_rate_benchmarks` table with tenant FK and index | unit/migration | `node dist/scripts/migrate.js --dry-run` or migration check | ❌ W0 | ⬜ pending |
| 84-01-02 | 01 | 1 | SPOT-02 | T-84-02 | Haversine distance, 1.28x winding factor, EU tariff bands, deterministic route hash variance | unit | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-01-03 | 01 | 2 | SPOT-02 | T-84-03 | Hierarchical lane resolution (exact -> region -> country) & equipment multipliers | integration | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-01-04 | 01 | 2 | SPOT-02 | T-84-04 | Dual margin & arbitrage deltas, all-in cost normalization, 3-tier semaphore ('favorable'/'neutral'/'unfavorable') | unit | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-01-05 | 01 | 3 | SPOT-02 | T-84-05 | Redis 4h TTL cache, PostgreSQL snapshot persistence, graceful stale fallback on provider error | integration | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-01-06 | 01 | 3 | SPOT-02 | T-84-06 | Multi-tenant isolation: verify tenant A cannot retrieve or mutate tenant B rate cache/benchmarks | security/integration | `npm --prefix apps/api test -- src/domains/spot-market/rate-intelligence.service.test.ts` | ❌ W0 | ⬜ pending |
| 84-02-01 | 02 | 1 | SPOT-02 | T-84-07 | Rate intelligence REST endpoints: GET `/corridor`, GET `/loads/:loadId`, POST `/loads/:loadId/refresh` | route/controller | `npm --prefix apps/api test -- src/domains/spot-market/*.test.ts` | ❌ W0 | ⬜ pending |
| 84-02-02 | 02 | 2 | SPOT-02 | T-84-08 | Frontend client fetcher & React Query hooks for rate intelligence with force-refresh | frontend/build | `npm --prefix apps/workspaces run build` | ❌ W0 | ⬜ pending |
| 84-02-03 | 02 | 2 | SPOT-02 | T-84-09 | UI components: simulation tariff slider in SpotExchangeModal and interactive RateIntelligenceCard in drawer | frontend/build | `npm --prefix apps/workspaces run build` | ❌ W0 | ⬜ pending |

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
