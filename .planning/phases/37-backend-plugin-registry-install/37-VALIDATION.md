---
phase: 37
slug: backend-plugin-registry-install
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-07-22
---

# Phase 37 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | `node:test` via `ts-node/register` (API domain tests) + plain `node:assert` run via `npx tsx` (workspaces frontend — no test framework installed, mirroring `actionKindsDrift.test.ts` / `examples.test.ts`) |
| **Config file** | none — uses Node's built-in test runner / assert (no jest/vitest config) |
| **Quick run command** | `node --require ts-node/register --test apps/api/src/domains/plugins/*.test.ts` (scoped to the new domain) |
| **Full suite command** | API: `node --require ts-node/register --test <domain>/*.test.ts` · Frontend drift/origin: `npx tsx <test-file>.ts` |
| **Estimated runtime** | ~60–120 seconds |

---

## Sampling Rate

- **After every task commit:** Run the scoped quick command for the touched app
- **After every plan wave:** Run the full suite command
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 120 seconds

---

## Per-Task Verification Map

> Filled per plan during execution. Key invariants this phase MUST assert (from RESEARCH.md Validation Architecture):

| Invariant | Requirement | Test Type | Notes |
|-----------|-------------|-----------|-------|
| Published `plugin_versions` rows are immutable — no in-place UPDATE; "latest" is a read-time computation | PLG-02 | unit/integration | Attempt to re-publish same `(publisher_company_id, id, version)` → rejected/no mutation |
| Builtin code snapshot ↔ seeded builtin DB rows do not drift | PLG-01/PLG-02, D-02 | unit (drift guard) | Mirror `actionKindsDrift.test.ts` two-list pattern |
| Per-install grant enforced on invoke for `company`/`ai`/`marketplace`; builtins auto-resolve | PLG-04, D-03/D-05 | integration | Phase 36 `action.workflow.run` builtin caller MUST still resolve a valid grant |
| Changed action set on upgrade blocks actions until re-confirmed (no silent carry-over) | PLG-04, D-04 | integration | Grant re-confirmation gate |
| Install pins an explicit version; no silent auto-update | PLG-03, D-07 | unit/integration | Install row stores pinned version; "update available" is a badge only |
| Uninstall blocked while a mini-program still references the plugin | PLG-03, D-08 | integration | Scan `programs.config` JSONB for `kind:'plugin'` + `pluginId`, tenant-scoped |
| Palette hydrates from backend; falls back to bundled builtins when fetch fails | PLG-01, D-06 | frontend unit | Never renders a fully empty palette |
| Every plugin surfaces a visible origin label | PLG-05, D-09 | frontend unit | Label read from persisted origin column |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Backend `plugins` domain test scaffold (mirrors `apps/api/src/domains/actions` test layout)
- [ ] Frontend drift-guard test file (mirrors `actionKindsDrift.test.ts`)

*If existing infrastructure covers a requirement, note it in the plan rather than adding a Wave 0 stub.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Air-gapped palette resilience (backend unreachable → builtins still render with subtle affordance) | PLG-01, D-06 | Requires simulating backend-down in a running app | Stop API, load palette, confirm builtins render + "couldn't load installed plugins" affordance |
| Capability-consent confirmation UX on install/changed-set upgrade | PLG-04, D-04 | Interaction/visual confirmation flow | Install a non-builtin plugin; upgrade to a version with changed actions; confirm re-consent required before actions work |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies (confirmed by plan-checker across all 8 plans)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-07-22
