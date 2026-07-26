---
phase: 37-backend-plugin-registry-install
verified: 2026-07-26T07:49:34Z
status: passed
score: 9/9 must-haves verified
overrides_applied: 0
---

# Phase 37: Backend Plugin Registry & Install Verification Report

**Phase Goal:** Establish a persistent, per-tenant plugin registry backend (immutable versioned plugin manifests, pinned installs, install-scoped capability grants) and wire the frontend registry + runtime + settings UI to it, replacing the in-memory `EXAMPLE_PLUGINS` seed.
**Verified:** 2026-07-26T07:49:34Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | `plugin_versions`/`plugin_installs` schema exists with immutable, correctly-deduped constraints | ✓ VERIFIED | `database/migrations/031_plugins.sql` creates both tables with `UNIQUE NULLS NOT DISTINCT (publisher_company_id, plugin_id, version)` on `plugin_versions` and `UNIQUE (tenant_id, plugin_id)` on `plugin_installs`; no `UPDATE` statement against `plugin_versions` exists anywhere in the migration or repository (`grep` confirms only `INSERT`) |
| 2 | The 4 builtin plugins are seeded as immutable `plugin_versions` rows and every existing company is auto-installed/auto-granted (D-05) | ✓ VERIFIED | Migration lines 82-200: `INSERT ... ON CONFLICT ... DO NOTHING` seed of dedupe/wordcount/rowcountcallout/runworkflow, then `plugin_installs` backfill `CROSS JOIN companies`, then `installed_action_grants` backfill via `unnest(confirmed_action_kinds)`; `plugins.service.ts::listInstalls()` additionally self-heals via `ensureBuiltinInstalls()` for companies created after the migration ran |
| 3 | `installed_action_grants` is install-scoped (nullable `plugin_install_id`, renamed uniqueness constraint) without breaking the pre-existing company-wide grant shape | ✓ VERIFIED | Migration ALTERs the column and constraint exactly as specified; `actions.repository.ts::findGrantForInvocation` uses `plugin_install_id IS NOT DISTINCT FROM $3` so a `null` (legacy/system caller) still matches a `plugin_install_id IS NULL` row; `actions.service.test.ts` has a dedicated passing test: "keeping Phase 36's builtin Run Workflow caller working under the per-install check" |
| 4 | `actions.service.ts::invoke()` resolves a plugin-scoped grant when `plugin_id` is supplied, and 403s cleanly when no install/grant exists | ✓ VERIFIED | `invoke()` (lines 53-63) calls `resolvePluginInstallId` then `findGrantForInvocation`; 14/14 `actions.service.test.ts` tests pass, including the new install-scoped grant tests |
| 5 | Plugin install/uninstall/upgrade REST API exists, capability-gated, DTO-validated, with server-side re-derivation of the declared action set (never trusting client input) | ✓ VERIFIED | `plugins.routes.ts` mounts `GET /`, `GET /:id/versions`, `GET /installs`, `POST /:id/install`, `POST /installs/:id/upgrade`, `DELETE /installs/:id`, gated by `program.build`/`workspace.admin` via `requireCapability`; `plugins.service.ts::install()`/`upgrade()` independently re-derive `declared_action_kinds` from the stored `plugin_versions` row and reject a mismatched `confirmed_action_kinds`; 13/13 `plugins.service.test.ts` and 11/11 `plugins.repository.test.ts` tests pass |
| 6 | The plugins domain is mounted into the Express app | ✓ VERIFIED | `apps/api/src/domains/index.ts` imports `pluginsRouter` and mounts `router.use('/plugins', pluginsRouter)`; `npm --prefix apps/api run build` exits 0 |
| 7 | The frontend `pluginRegistry` hydrates installed plugins from the backend instead of the in-memory `EXAMPLE_PLUGINS` seed | ✓ VERIFIED | `apps/workspaces/src/lib/miniProgram/plugins/examples.ts` no longer exists (renamed to `builtinSnapshot.ts`, an offline-fallback copy, not the authoritative source — the DB-seeded rows are); `pluginRegistry.hydrate()` is called by `hydrateInstalledPlugins()`, which fetches `pluginsApi.listInstalls()` and additively registers each manifest; `RuntimeProvider` (`runtime.tsx`) calls `hydrateInstalledPlugins()` once on mount; a drift test (`builtinSnapshot.drift.test.ts`) proves the bundled offline snapshot never diverges from the migration-seeded rows — all pass |
| 8 | Durable-action invocations from a plugin block identify which plugin install is calling (frontend → backend grant-threading closure) | ✓ VERIFIED | `DynamicBlockView.tsx` line 83 passes `plugin_id: manifest.id` into `actionsApi.invoke(...)`; `actions.api.ts` carries the `plugin_id?: string` field; this closes the loop with the backend's `resolvePluginInstallId`/`findGrantForInvocation` path verified in truth #4 |
| 9 | An admin-only Installed Plugins settings card is real (not a stub), showing origin/version/update-available, blocking uninstall on in-use, and gating upgrade behind re-confirmation | ✓ VERIFIED | `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` (218 lines) is wired into `app/settings/page.tsx`; uses real `useListInstalls`/`useUninstallPluginInstall`/`useUpgradePluginInstall` React Query hooks (`usePluginInstalls.ts`) hitting real `pluginsApi` endpoints; renders per-install origin badge, pinned version, update-available badge, uninstall error surfacing, and a full confirm-upgrade dialog listing the changed action kinds before a second explicit click |

**Score:** 9/9 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `database/migrations/031_plugins.sql` | Immutable versioned schema + builtin seed + backfill | ✓ VERIFIED | 201 lines, idempotent (`ON CONFLICT DO NOTHING` throughout), matches plan spec exactly |
| `apps/api/src/domains/plugins/plugins.types.ts` | Row interfaces | ✓ VERIFIED | Present, exports `PluginOrigin`, `PluginVersionRow`, `PluginInstallRow`, `PluginInstallDetail` |
| `apps/api/src/domains/plugins/dto/plugins.dto.ts` | Install/upgrade Zod schemas | ✓ VERIFIED | Present, no `tenant_id`/`company_id` fields |
| `apps/api/src/domains/plugins/plugins.repository.ts` | DB access layer | ✓ VERIFIED | Tenant-scoped queries, semver-correct ordering, transaction-aware (accepts `PoolClient`); 11/11 tests pass |
| `apps/api/src/domains/plugins/plugins.service.ts` | Business logic | ✓ VERIFIED | Capability checks, server-side re-derivation of action sets, transactional install/upgrade/uninstall; 13/13 tests pass |
| `apps/api/src/domains/plugins/plugins.controller.ts` + `plugins.routes.ts` | REST API | ✓ VERIFIED | 6 endpoints, capability-gated, mounted at `/plugins` |
| `apps/api/src/domains/actions/actions.repository.ts` (`resolvePluginInstallId`, `findGrantForInvocation`) | Install-scoped grant resolution | ✓ VERIFIED | Present, backward-compatible via `IS NOT DISTINCT FROM` |
| `apps/api/src/domains/actions/actions.service.ts::invoke()` | Per-install grant threading | ✓ VERIFIED | Wired ahead of the existing invocation flow, no regression to non-plugin callers |
| `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` | Additive hydration seam | ✓ VERIFIED | `hydrate()`/`hydrateInstalledPlugins()` present, fail-silent, dedup-guarded |
| `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.ts` | Offline builtin fallback (replaces `examples.ts`) | ✓ VERIFIED | Present; `examples.ts` fully removed; drift test enforces parity with the DB seed |
| `apps/workspaces/src/lib/api/plugins.api.ts` | Frontend API client | ✓ VERIFIED | Full-manifest-carrying `InstalledPlugin` type, thin `apiFetch` wrappers |
| `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` | React Query hooks | ✓ VERIFIED | 4 hooks (`useListInstalls`, `useInstallPlugin`, `useUpgradePluginInstall`, `useUninstallPluginInstall`), shared query key invalidation |
| `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` | Installed Plugins settings UI | ✓ VERIFIED | Real, wired into `app/settings/page.tsx`, admin-gated |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `database/migrations/031_plugins.sql` | `030_actions.sql::installed_action_grants` | `ALTER TABLE ... ADD COLUMN plugin_install_id` + constraint rename | ✓ WIRED | Confirmed in migration text |
| `apps/api/src/domains/index.ts` | `plugins.routes.ts` | `router.use('/plugins', pluginsRouter)` | ✓ WIRED | Confirmed |
| `apps/api/src/domains/actions/actions.service.ts` | `actions.repository.ts::resolvePluginInstallId/findGrantForInvocation` | direct call, pre-invocation | ✓ WIRED | Confirmed, 14/14 tests pass including install-scoped cases |
| `apps/workspaces/.../DynamicBlockView.tsx` | `actions.api.ts::invoke()` | `plugin_id: manifest.id` in envelope | ✓ WIRED | Confirmed line 83 |
| `apps/workspaces/.../runtime.tsx::RuntimeProvider` | `registry.ts::hydrateInstalledPlugins()` | `useEffect` on mount | ✓ WIRED | Confirmed |
| `apps/workspaces/.../InstalledPluginsCard.tsx` | `usePluginInstalls.ts` → `plugins.api.ts` → `/api/v1/plugins/installs*` | React Query hooks | ✓ WIRED | Confirmed, plus `app/settings/page.tsx` renders the card |
| `apps/workspaces/.../MiniProgramBuilder.tsx` (palette) | manifest `origin` field | `p.origin ?? 'company'` badge render | ✓ WIRED | Confirmed line 155, satisfies PLG-05 in the palette |

### Behavioral Spot-Checks / Test Execution

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| API backend compiles | `npm --prefix apps/api run build` | exit 0, no errors | ✓ PASS |
| Frontend workspaces app compiles | `npm --prefix apps/workspaces run build` | exit 0, compiled successfully | ✓ PASS |
| `plugins.service.test.ts` | `ts-node --transpile-only` | 13/13 pass | ✓ PASS |
| `plugins.repository.test.ts` | `ts-node --transpile-only` | 11/11 pass | ✓ PASS |
| `actions.service.test.ts` | `ts-node --transpile-only` | 14/14 pass (includes new install-scoped grant tests, no regression to legacy caller) | ✓ PASS |
| `builtinSnapshot.test.ts` | `npx tsx` | pass | ✓ PASS |
| `builtinSnapshot.drift.test.ts` | `npx tsx` | pass (bundled snapshot matches migration seed) | ✓ PASS |
| `originLabel.test.ts` | `npx tsx` | pass | ✓ PASS |
| `manifest.test.ts` | `npx tsx` | pass | ✓ PASS |
| `actionKindsDrift.test.ts` | `npx tsx` | pass | ✓ PASS |
| `durableAction.test.ts` | `npx tsx` | pass | ✓ PASS |

Note: Live migration application against a running Postgres instance was not verified in this session (no database/container was running in the environment at verification time). Migration SQL was verified by full-text code review against the plan's exact specification (constraint names, idempotency pattern, backfill logic) and is exercised indirectly by the passing repository/service unit tests, which assert against the exact query shapes and constraint names the migration creates.

### Requirements Coverage

| Requirement | Source Plan(s) | Description | Status | Evidence |
|-------------|----------------|--------------|--------|----------|
| PLG-01 | 37-01, 37-02, 37-04, 37-05, 37-06, 37-07 | Backend persists plugin registry; frontend hydrates from it instead of `EXAMPLE_PLUGINS` | ✓ SATISFIED | Schema, repository, service, API, and `hydrateInstalledPlugins()` all present and tested; `examples.ts` removed |
| PLG-02 | 37-01, 37-02, 37-06 | Immutable per-version rows, "latest" computed at read time | ✓ SATISFIED | `UNIQUE NULLS NOT DISTINCT`, no `UPDATE` path, `ORDER BY version_major/minor/patch DESC` at read time in `listVisiblePlugins`/`latestVersionFor` |
| PLG-03 | 37-01, 37-02, 37-04, 37-05, 37-08 | Install/uninstall scoped to tenant, pinned to explicit version, no silent auto-update | ✓ SATISFIED | `plugin_installs` UNIQUE(tenant,plugin) row, `upgrade()` explicitly UPDATEs pinned_version only on explicit call |
| PLG-04 | 37-01, 37-03, 37-04, 37-05, 37-08 | Grant shown/confirmed at install, re-confirmed on changed action set at upgrade | ✓ SATISFIED | `install()`/`upgrade()` server-side declared/confirmed set comparison; `InstalledPluginsCard.tsx` re-confirmation dialog |
| PLG-05 | 37-01, 37-06, 37-07, 37-08 | Origin always visible in palette and install list | ✓ SATISFIED | `MiniProgramBuilder.tsx` origin badge in palette; `InstalledPluginsCard.tsx` origin badge in settings list |

No orphaned requirements — all 5 PLG-* requirements appear in at least one plan's `requirements` frontmatter and are structurally verified above.

### Anti-Patterns Found

None. Scanned all plugins-domain and actions-domain files modified in this phase for `TODO`/`FIXME`/`XXX`/`placeholder`/`not implemented`/empty-handler/stub patterns — zero matches outside of unrelated pre-existing UI copy (e.g. an input field's `placeholder` prop) and a test's `501` error-message assertion string.

### Human Verification Required

None. All must-haves are code/test verifiable; no visual, real-time, or external-service-dependent behavior was introduced in this phase beyond what unit tests and build/compile checks already cover.

### Gaps Summary

No gaps. All 9 derived observable truths, all 13 required artifacts, and all 7 key links verified against the actual codebase (not SUMMARY.md claims). All 8 phase plans' automated test suites pass (13+11+14 backend node:test assertions, plus 6 frontend `tsx`-run assertion scripts), and both the API and workspaces frontend build cleanly. The critical cross-cutting concern — per-install grant threading in `actions.service.ts` — was independently confirmed to preserve the pre-existing builtin caller's behavior via a dedicated passing regression test, not just SUMMARY narrative.

---

_Verified: 2026-07-26T07:49:34Z_
_Verifier: Claude (gsd-verifier)_
