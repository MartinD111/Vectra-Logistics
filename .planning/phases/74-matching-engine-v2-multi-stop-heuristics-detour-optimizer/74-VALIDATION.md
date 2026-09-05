---
phase: 74
slug: matching-engine-v2-multi-stop-heuristics-detour-optimizer
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-09-05
---

# Phase 74 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Python `unittest` (Matching Engine) & Node.js native test runner (`node:test`, `node:assert/strict`) |
| **Config file** | `services/matching-engine/requirements.txt` & `apps/api/tsconfig.json` |
| **Quick run command** | `python -m unittest discover services/matching-engine/tests` |
| **Full suite command** | `$env:PYTHONPATH="services/matching-engine"; python -m unittest discover services/matching-engine/tests; cd apps/api; node --require ts-node/register --test src/domains/records/cargo_compatibility_074.test.ts src/domains/ltl/ltl.service.test.ts` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run quick test command for the modified subsystem (Python unittest or Node.js test runner)
- **After every plan wave:** Run full suite command across Python matching engine and API
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 10 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 74-01-01 | 01 | 1 | LTL-04 | T-74-01 | Schema migration for ADR & temp regimes is idempotent | schema | `cd apps/api; node --require ts-node/register --test src/domains/records/cargo_compatibility_074.test.ts` | ❌ W0 | ⬜ pending |
| 74-01-02 | 01 | 1 | LTL-03, LTL-04 | — | TypeScript interfaces mirror multi-stop and compatibility fields | typecheck | `cd apps/api; npx tsc --noEmit` | ✅ | ⬜ pending |
| 74-02-01 | 02 | 1 | LTL-04 | T-74-03 | Temperature regime and ADR segregation matrices reject hazardous co-loading | unit | `python -m unittest services/matching-engine/tests/test_compatibility.py` | ❌ W0 | ⬜ pending |
| 74-02-02 | 02 | 1 | LTL-03 | — | Marginal operating cost calculator computes fuel, tolls, and reefer surcharges | unit | `python -m unittest services/matching-engine/tests/test_cost.py` | ❌ W0 | ⬜ pending |
| 74-02-03 | 02 | 1 | LTL-03 | T-74-04 | Multi-stop insertion heuristics evaluate optimal leg pairs and prune overloads | unit | `python -m unittest services/matching-engine/tests/test_insertion.py` | ❌ W0 | ⬜ pending |
| 74-03-01 | 03 | 2 | LTL-03, LTL-04 | T-74-02 | API candidate extractions pass multi-stop legs and compatibility specs to engine | integration | `cd apps/api; npx tsc --noEmit` | ✅ | ⬜ pending |
| 74-03-02 | 03 | 2 | LTL-03 | — | Suggestions persist multi-stop insertion indexes and remaining 3D spare capacities | integration | `cd apps/api; npx tsc --noEmit` | ✅ | ⬜ pending |
| 74-03-03 | 03 | 2 | LTL-03, LTL-04 | T-74-02 | End-to-end integration test verifies candidate extraction and multi-stop scan | integration | `cd apps/api; node --require ts-node/register --test src/domains/ltl/ltl.service.test.ts` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/domains/records/cargo_compatibility_074.test.ts` — stubs for migration 074 schema checks
- [ ] `services/matching-engine/tests/test_compatibility.py` — stubs for temperature and ADR segregation tests
- [ ] `services/matching-engine/tests/test_insertion.py` — stubs for multi-stop detour insertion tests
- [ ] `services/matching-engine/tests/test_cost.py` — stubs for marginal operating cost and travel time tests

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Visual display of insertion detour cost and profit margin | LTL-03 | Visual inspection in UI | Trigger scan on `/dispatch`, inspect suggestion cards to verify detour distance, margin, and cost are formatted in euros |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 10s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-05
