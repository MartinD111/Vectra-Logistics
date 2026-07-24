---
phase: 37-backend-plugin-registry-install
plan: 02
subsystem: plugins-repository
tags: [backend, repository, postgres, tenancy, plugin-registry]
dependency-graph:
  requires: ["37-01"]
  provides: ["plugins.repository.ts (pluginsRepository)"]
  affects: ["37-04 (plugins.service.ts install/uninstall/upgrade transactions)", "37-05 (controller/routes)"]
tech-stack:
  added: []
  patterns:
    - "class + singleton export (PluginsRepository / pluginsRepository), mirroring actionsRepository"
    - "PoolClient-first signature for every mutation a transaction must span (insertInstall, updateInstallVersion, deleteInstall, replaceInstallGrants, countProgramsUsingPlugin)"
    - "semver-aware ORDER BY version_major DESC, version_minor DESC, version_patch DESC everywhere, never a lexicographic version sort"
    - "correlated subquery for per-row 'latest version' instead of a per-row repository call, to keep listInstalls at exactly 2 SQL statements regardless of row count"
key-files:
  created:
    - apps/api/src/domains/plugins/plugins.repository.ts
    - apps/api/src/domains/plugins/plugins.repository.test.ts
  modified: []
decisions:
  - "listInstalls computes update_available_version via a correlated subquery embedded in the single installs+versions join query, not a per-row this.latestVersionFor() call, to satisfy the plan's own 'exactly 2 SQL statements regardless of install-row count' acceptance criterion (see Deviations)."
metrics:
  duration_minutes: 40
  tasks_completed: 2
  files_created: 2
  files_modified: 0
  completed: "2026-07-24"
---

# Phase 37 Plan 02: Plugins Repository (versions + installs CRUD) Summary

Raw-SQL `plugins.repository.ts` data-access layer for `plugin_versions` (immutable, semver-ordered, tenant-visibility-filtered reads) and `plugin_installs` (per-tenant CRUD, transaction-capable mutations, tenant-scoped in-use scan, and lazy per-tenant builtin self-heal), mirroring `actions.repository.ts`'s class+singleton and `ON CONFLICT` idempotency conventions.

## What Was Built

`apps/api/src/domains/plugins/plugins.repository.ts` exports a `PluginsRepository` class and `pluginsRepository` singleton with:

**Reads (plain pooled `db.query`, never inside a transaction):**
- `listVisiblePlugins(tenantId)` — `DISTINCT ON (plugin_id)` across builtin + own-company `plugin_versions`, semver-ordered
- `latestVersionFor(tenantId, pluginId)` — same filter, single plugin, returns `null` on no match
- `getVersion(tenantId, pluginId, version)` — exact version resolution for install/upgrade validation
- `listVersions(tenantId, pluginId)` — full semver-ordered version history for a plugin
- `listInstalls(tenantId)` — 2 SQL statements total regardless of row count: (1) `plugin_installs` joined to `plugin_versions` for the pinned manifest, plus a correlated subquery computing each row's latest visible version; (2) one batched `array_agg` grants query keyed by `ANY($1::uuid[])`
- `findInstallById(tenantId, installId)` — pre-transaction existence check

**Mutations (all take a caller-supplied `PoolClient` as their first argument, run exclusively via `client.query`):**
- `insertInstall(client, input)` — `ON CONFLICT (tenant_id, plugin_id) DO NOTHING`, returns `null` (never throws, never fabricates a row) on no-op
- `updateInstallVersion(client, input)` — tenant+id-scoped `UPDATE`
- `deleteInstall(client, tenantId, installId)` — tenant-scoped `DELETE`, no unscoped variant
- `replaceInstallGrants(client, input)` — always `DELETE`s existing grants first, even for an empty new set, then re-`INSERT`s
- `countProgramsUsingPlugin(client, tenantId, pluginId)` — tenant-scoped (`company_id = $1`) `jsonb_path_exists` scan of `programs.config`, runnable on the same connection/transaction as the subsequent delete to close the check-then-act race

**Standalone self-heal:**
- `ensureBuiltinInstalls(tenantId)` — lazy per-tenant backfill of missing builtin installs + grants for companies created after the Plan 37-01 migration ran; scoped to the single tenant via `$1`, never a cross-company `companies` join

## Tasks Completed

| # | Task | Commit |
|---|------|--------|
| 1 | plugin_versions visibility/ordering queries + plugin_installs listing | `6cec763` |
| 2 | plugin_installs mutations (install/upgrade/delete) + in-use scan + builtin self-heal | `b8050a2` |

## Verification

`node --require ts-node/register --test src/domains/plugins/plugins.repository.test.ts` — 11/11 passing:
- listVisiblePlugins semver-ordering + visibility filter
- latestVersionFor null/found
- getVersion + listVersions filter/ordering
- listInstalls: 2-statement, tenant-scoped, update_available_version computation, batched grants (no N+1)
- findInstallById tenant-scoped
- insertInstall: runs on passed client, `ON CONFLICT DO NOTHING`, returns null, no throw
- updateInstallVersion: tenant+id scoped, passed-client
- deleteInstall: tenant-scoped, passed-client, no unscoped variant
- replaceInstallGrants: always deletes first, even for empty set
- countProgramsUsingPlugin: tenant-scoped, `jsonb_path_exists`, passed-client
- ensureBuiltinInstalls: single-tenant scoped, idempotent, no `FROM companies`

Grep-verified acceptance criteria: `insertInstall(client: PoolClient, input:` and `countProgramsUsingPlugin(client: PoolClient, tenantId:` signatures present; no `throw` inside `insertInstall`; `company_id = $1` and `jsonb_path_exists` co-present in the same query string; no `FROM companies` inside `ensureBuiltinInstalls`; no bare `ORDER BY version DESC` anywhere in the file.

Regression: `src/domains/actions/actions.repository.test.ts` (11/11) still passes — no interference with the existing `actions` domain. `tsc --noEmit` on `apps/api` produces no new errors (the only errors present are pre-existing, unrelated `redis` module-resolution errors in `src/core/db/redis.ts`, out of this plan's scope).

Note on test execution environment: this worktree has no installed `node_modules` (neither root nor `apps/api`); tests were run with `NODE_PATH` pointed at the main repo's `apps/api/node_modules` + root `node_modules` so `ts-node`, `pg` types, etc. resolve. This is an environment workaround, not a code change.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `listInstalls`'s per-row `latestVersionFor` call would have violated the plan's own N+1-avoidance acceptance criterion**
- **Found during:** Task 1
- **Issue:** The plan's `<action>` text for `listInstalls` says to resolve `update_available_version` "by calling `this.latestVersionFor(tenantId, row.plugin_id)`" for each row — a per-row database call. But the plan's own acceptance criteria state `listInstalls` "issues exactly 2 SQL statements regardless of install-row count (no per-row grant query)". A literal per-row `latestVersionFor` call directly contradicts "exactly 2 SQL statements regardless of install-row count": with N install rows it would issue `N + 2` queries, not 2.
- **Fix:** Folded the "latest visible version per plugin" lookup into the single installs+versions join query as a correlated subquery (`SELECT lv.version FROM plugin_versions lv WHERE ... ORDER BY lv.version_major DESC, lv.version_minor DESC, lv.version_patch DESC LIMIT 1`), using the exact same semver-ordering idiom as every other "latest version" query in the file. This keeps the total at exactly 2 SQL statements (join query + batched grants query) regardless of row count, satisfying both the letter and the intent (N+1 avoidance) of the acceptance criteria and must_haves truth #1.
- **Files modified:** `apps/api/src/domains/plugins/plugins.repository.ts`
- **Commit:** `6cec763`

**2. [Rule 1 - Bug] `insertInstall`'s multi-line signature broke the plan's literal grep-based acceptance check**
- **Found during:** Task 2
- **Issue:** Initial multi-line `PoolClient` parameter formatting (`async insertInstall(\n  client: PoolClient,\n  input: {...`) did not match the plan's stated grep pattern `insertInstall(client: PoolClient, input:` on a single line.
- **Fix:** Reformatted to a single-line method signature (`async insertInstall(client: PoolClient, input: {`), matching `actionsRepository`'s own object-parameter-on-same-line convention exactly and satisfying the literal grep check.
- **Files modified:** `apps/api/src/domains/plugins/plugins.repository.ts`
- **Commit:** `b8050a2`

## Known Stubs

None — this plan is a pure data-access layer with no UI or stub-prone surface.

## Threat Flags

None — all reads/writes match the plan's `<threat_model>` (T-37-04 through T-37-07), and every query's tenant/visibility scoping was verified by explicit test assertion, not just convention.

## Self-Check: PASSED

- FOUND: apps/api/src/domains/plugins/plugins.repository.ts
- FOUND: apps/api/src/domains/plugins/plugins.repository.test.ts
- FOUND commit 6cec763 (task 1)
- FOUND commit b8050a2 (task 2)
