# Phase 37: Backend Plugin Registry & Install - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-22
**Phase:** 37-Backend Plugin Registry & Install
**Areas discussed:** Builtin storage/source of truth, Install grant model, Palette hydration & air-gapped fallback, Upgrade & uninstall UX, Builtin/code drift reconciliation, Builtin install-default

---

## Builtins source (where EXAMPLE_PLUGINS live)

| Option | Description | Selected |
|--------|-------------|----------|
| Seed as DB rows | Builtins become immutable seeded rows; one uniform read path; origin from column | ✓ |
| Code-defined, merged at read | Builtins stay in examples.ts, DB holds only non-builtins, merged at read | |

**User's choice:** Seed as DB rows.
**Notes:** Drove D-01. Uniform immutable-row model across all origins; later reconciled with the offline-render need (see drift reconciliation below).

---

## Install grant model (PLG-04)

| Option | Description | Selected |
|--------|-------------|----------|
| Per-install grant (new scoping) | Grant tied to install → declared action kinds; changed-action upgrade re-confirms and blocks | ✓ |
| Reuse company-wide grant | Just ensure existing (tenant_id, action_kind) grants exist; coarser | |

**User's choice:** Per-install grant (new scoping).
**Notes:** Drove D-03/D-04. This is the model narrowing Phase 35 D-06 anticipated. Raised the follow-up tension about Phase 36's builtin caller.

---

## Palette hydration & air-gapped fallback (PLG-01)

| Option | Description | Selected |
|--------|-------------|----------|
| Builtins always local + fetch overlay | Builtins render from code instantly; fetch adds non-builtins; fetch fail keeps builtins | ✓ |
| Full fetch, loading + error states | Everything from backend; skeleton then empty+retry on fail | |
| Fetch + cache last-good | Cache last successful list; fall back to cache on fail | |

**User's choice:** Builtins always local + fetch overlay.
**Notes:** Drove D-06. Best on-prem/air-gapped resilience; never a fully empty palette.

---

## Upgrade & uninstall UX (PLG-02/03)

| Option | Description | Selected |
|--------|-------------|----------|
| Update badge + uninstall leaves visible-broken | Badge; uninstall → placeholder in affected programs | |
| Update badge + block uninstall if in use | Badge; uninstall blocked while any program references the plugin | ✓ |
| No update signal, manual only | No badge; manual version list; uninstall → placeholder | |

**User's choice:** Update badge + block uninstall if in use.
**Notes:** Drove D-07/D-08. Update is always explicit (no auto-apply); uninstall forces cleanup rather than shipping broken program state.

---

## Builtin/code drift reconciliation (follow-up to Q1+Q3 tension)

| Option | Description | Selected |
|--------|-------------|----------|
| DB canonical, code snapshot = fallback, drift test | DB authoritative; bundled snapshot for offline; CI drift test fails on divergence | ✓ |
| DB-only, bundle last-fetched cache | No hand-maintained snapshot; offline via cached last fetch; staleness not drift | |

**User's choice:** DB canonical, code snapshot = fallback, drift test.
**Notes:** Drove D-02. Mirrors the existing actionKindsDrift.test.ts guard pattern.

---

## Builtin install-default (follow-up to per-install-grant tension)

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-install + auto-grant builtins | Builtins implicitly installed + granted per company; explicit consent only for company/ai/marketplace | ✓ |
| Builtins require explicit install too | Uniform model; even builtins need install + consent; changes Phase 36 behavior | |

**User's choice:** Auto-install + auto-grant builtins.
**Notes:** Drove D-05. Keeps Phase 36's builtin "Run Workflow" proof working unchanged under the new per-install grant check.

---

## Claude's Discretion

- Exact `plugin_versions` / `plugin_installs` schema shapes, column/table names, migration number (`031_*.sql`).
- Whether per-install grant scoping extends vs. supersedes the existing `installed_action_grants` table.
- Origin badge visual treatment.
- Where the "update available" computation lives (palette read vs. installs endpoint).
- Whether uninstall's "in use" check is request-time scan vs. maintained reference count.

## Deferred Ideas

None — discussion stayed within phase scope. The "leave visible-broken placeholder on uninstall" alternative was considered and explicitly declined in favor of blocking uninstall while in use.
