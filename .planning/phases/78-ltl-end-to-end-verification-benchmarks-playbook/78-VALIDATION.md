---
phase: 78
slug: ltl-end-to-end-verification-benchmarks-playbook
status: ready
nyquist_compliant: true
wave_0_complete: false
created: 2026-09-27
---

# Phase 78 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js built-in test runner for API (`node --test`), TypeScript |
| **Config file** | `apps/api/tsconfig.json` |
| **Quick run command** | `node --require ts-node/register --test apps/api/src/domains/ltl/ltl.e2e.test.ts` |
| **Full suite command** | `npm -w apps/api run test && npm -w apps/api run build` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run the specific tests modified or related to the component.
- **After Wave 1 (Playbook):** Launch `npm run dev` and visually verify the Drawer in `/dispatch` works as intended.
- **After Wave 2 (Tests & Benchmark):** Run `npm -w apps/api run test` and `npm -w apps/api run benchmark:ltl`.

---

## Risk Factors

| Component | Risk Level | Mitigation Strategy |
|-----------|------------|---------------------|
| Playbook UI | Low | Standard React component based on existing patterns. |
| E2E Tests | High | Mocking the exact shape of `collection_records` will be complex. Test setup will need careful assertions against the HTTP endpoints and database. |
| Benchmarking | Medium | External factors could cause latency fluctuations. Run multiple times and average, or check for spikes. |
