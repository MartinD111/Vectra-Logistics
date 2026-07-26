---
phase: 39
slug: marketplace-publish-review-gate
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-07-26
---

# Phase 39 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js built-in `node:test` + `node:assert/strict`, run via `ts-node/register` (matches existing `plugins.repository.test.ts` / `plugins.service.test.ts`) |
| **Config file** | none — `apps/api/package.json`'s `"test"` script glob |
| **Quick run command** | `node --require ts-node/register --test src/domains/plugins/*.test.ts` (scoped to the domain) |
| **Full suite command** | `npm test` (from `apps/api`) → `node --require ts-node/register --test src/**/*.test.ts` |
| **Estimated runtime** | ~60–120 seconds |

---

## Sampling Rate

- **After every task commit:** Run `node --require ts-node/register --test src/domains/plugins/*.test.ts`
- **After every plan wave:** Run `npm test` (from `apps/api`) — full suite
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 120 seconds

---

## Per-Task Verification Map

> Filled per plan during execution. Key invariants this phase MUST assert (from RESEARCH.md Validation Architecture):

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| MKT-01 | `draft→submitted` transition rejected if not owner / not in `draft` status | unit (mocked repo) | `node --require ts-node/register --test src/domains/plugins/plugins.service.test.ts` | ✅ existing file, extend |
| MKT-02 | Reviewer allow-list check rejects non-allow-listed email (DB-resolved, not JWT-claimed); patch-release auto-approval comparison (`version_patch` bump + unchanged `declared_action_kinds`) | unit | new `src/core/auth/marketplaceReviewer.test.ts`; extend `plugins.service.test.ts` | ❌ Wave 0 |
| MKT-03 | Cross-company catalog (`plugin_versions_visible()`) is cross-company-visible; `plugin_installs`/review records are NOT cross-tenant-readable | integration (real DB) | new `src/domains/plugins/plugins.marketplace.integration.test.ts` | ❌ Wave 0 |
| MKT-04 | Revoke requires a text reason; revoked version is a permanent dead-end row (no resubmit/edit); `installed_action_grants` untouched on revoke | unit | extend `plugins.service.test.ts` | ✅ existing file, extend |
| MKT-05 | Import endpoint blocked when `deploymentCapabilities.mode !== 'on-prem'`; placeholder `companies` row upsert on import; skip-on-conflict by `(publisher_company_id, id, version)` | unit + integration | extend `plugins.service.test.ts` (mode gate) + new integration test (real upsert) | ❌ Wave 0 (integration part) |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` — MKT-03 real-DB tenant-isolation proof, modeled on `folders.integration.test.ts`
- [ ] `apps/api/src/core/auth/marketplaceReviewer.test.ts` — MKT-02's allow-list check in isolation

*No new framework/fixture setup needed — `node:test` + real `db` pool + `mock` module are already fully wired for both unit and integration styles in this domain.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|--------------------|
| Review queue page UX (D-02/D-03) — full manifest JSON + declared_action_kinds + publishing company visible per submission | MKT-01, MKT-02 | Visual/interaction confirmation | Submit a plugin version as company A, log in as an allow-listed reviewer, confirm the queue lists it with full manifest and approve/reject actions |
| Revocation warning badge renders on the installing company's `InstalledPluginsCard.tsx` row (D-09) | MKT-04 | Visual confirmation, reuses existing badge slot | Revoke a published version as reviewer; confirm installing company sees a warning badge with the reviewer's reason, and the install's actions still execute (D-10) |
| On-prem export/import round-trip against a genuinely separate Postgres instance | MKT-05 | Requires a second DB instance to prove FK-portability handling (placeholder companies, NULL user FKs) | Export catalog bundle from cloud instance; import into a fresh on-prem DB; confirm no FK violations and `imported_at` timestamp is set |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
