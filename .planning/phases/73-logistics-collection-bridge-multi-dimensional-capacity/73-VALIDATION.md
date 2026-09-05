---
phase: 73
slug: logistics-collection-bridge-multi-dimensional-capacity
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-09-05
---

# Phase 73 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js built-in test runner (`node:test`, `node:assert/strict`) & Python `unittest` |
| **Config file** | `apps/api/tsconfig.json` & `services/matching-engine/requirements.txt` |
| **Quick run command** | `cd apps/api; node --require ts-node/register --test src/domains/ltl/capacity.test.ts` |
| **Full suite command** | `cd apps/api; node --require ts-node/register --test src/domains/records/logistics_collections_073.test.ts src/domains/ltl/gazetteer.test.ts src/domains/ltl/capacity.test.ts src/domains/ltl/ltl.service.test.ts; cd ../../services/matching-engine; python -m unittest discover -s tests -p "test_*.py"` |
| **Estimated runtime** | ~6 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd apps/api; node --require ts-node/register --test src/domains/ltl/capacity.test.ts` (or relevant unit test)
- **After every plan wave:** Run full test suite command across API and matching engine
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 10 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 73-01-01 | 01 | 1 | LTL-01 | T-73-01 | Idempotent migration; property schema safety | schema | `cd apps/api; node --require ts-node/register --test src/domains/records/logistics_collections_073.test.ts` | ❌ W0 | ⬜ pending |
| 73-01-02 | 01 | 1 | LTL-01 | — | Offline hub lookup with Nominatim fallback | unit | `cd apps/api; node --require ts-node/register --test src/domains/ltl/gazetteer.test.ts` | ❌ W0 | ⬜ pending |
| 73-02-01 | 02 | 1 | LTL-02 | — | Correct 3D trailer limits and volumetric conversion | unit | `cd apps/api; node --require ts-node/register --test src/domains/ltl/capacity.test.ts` | ❌ W0 | ⬜ pending |
| 73-02-02 | 02 | 1 | LTL-02 | — | Python matching engine rejects 3D capacity overflows | unit | `cd services/matching-engine; python -m unittest discover -s tests -p "test_*.py"` | ❌ W0 | ⬜ pending |
| 73-03-01 | 03 | 2 | LTL-01 | T-73-02 | Tenant scoping on collection queries & candidate extraction | integration | `cd apps/api; node --require ts-node/register --test src/domains/ltl/ltl.service.test.ts` | ❌ W0 | ⬜ pending |
| 73-03-02 | 03 | 2 | LTL-01 | — | Debounced WebSocket invalidation & suggestion auto-expiration | integration | `cd apps/api; node --require ts-node/register --test src/domains/ltl/ltl.service.test.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/domains/records/logistics_collections_073.test.ts` — stubs for schema migration verification
- [ ] `apps/api/src/domains/ltl/gazetteer.test.ts` — stubs for European gazetteer resolution
- [ ] `apps/api/src/domains/ltl/capacity.test.ts` — stubs for multi-dimensional capacity calculation and route leg delta simulation
- [ ] `apps/api/src/domains/ltl/ltl.service.test.ts` — stubs for collections bridge and candidate extraction
- [ ] `services/matching-engine/tests/test_ltl.py` — stubs for Python 3D capacity matching engine

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Dispatcher visual unlocated warning badge | LTL-01 | Visual UI rendering in Load Builder drawer | Open `/dispatch`, view unassigned shipment with unresolved address, verify amber 'Unlocated' badge appears |
| Vehicle preset selection dropdown | LTL-02 | Interactive drawer form state | Open Load Builder for draft load, change preset from Semi-Trailer to Rigid 18t, verify capacity limits update |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 10s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-05
