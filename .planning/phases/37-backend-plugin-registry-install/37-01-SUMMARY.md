---
phase: 37-backend-plugin-registry-install
plan: 01
subsystem: database
tags: [postgresql, migration, zod, typescript, plugin-registry]

# Dependency graph
requires:
  - phase: 35-action-capability-foundation
    provides: "installed_action_grants table (030_actions.sql) this plan extends with plugin_install_id; actions.types.ts/actions.dto.ts Row+DTO conventions mirrored here"
  - phase: 36-mini-program-to-durable-action-wiring
    provides: "EXAMPLE_PLUGINS manifest shapes (examples.ts) transcribed as the 4 seeded builtin plugin_versions rows"
provides:
  - "plugin_versions table: immutable, keyed (publisher_company_id, plugin_id, version) via UNIQUE NULLS NOT DISTINCT"
  - "plugin_installs table: one pinned install per plugin per tenant"
  - "installed_action_grants extended with nullable plugin_install_id + renamed uniqueness constraint (tenant_id, plugin_install_id, action_kind)"
  - "4 builtin plugins (dedupe, wordcount, rowcountcallout, runworkflow) seeded as immutable plugin_versions rows"
  - "every existing company auto-installed + auto-granted for all 4 builtins (D-05)"
  - "plugins.types.ts: PluginOrigin, PluginVersionRow, PluginInstallRow, PluginInstallDetail"
  - "dto/plugins.dto.ts: InstallPluginSchema, UpgradePluginInstallSchema"
affects: [37-02, 37-03, 37-04, 37-05, 37-06, 37-07, 37-08]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "UNIQUE NULLS NOT DISTINCT for nullable-owner dedup keys (PG15 feature) — first use in this codebase"
    - "Dollar-quoted string literals ($tag$...$tag$::jsonb) for seeding large JSONB manifest blobs, avoiding manual single-quote escaping"
    - "Cross-join backfill INSERT (companies x builtin plugin_versions) with ON CONFLICT DO NOTHING for retroactive per-tenant provisioning"

key-files:
  created:
    - database/migrations/031_plugins.sql
    - apps/api/src/domains/plugins/plugins.types.ts
    - apps/api/src/domains/plugins/dto/plugins.dto.ts
  modified: []

key-decisions:
  - "installed_action_grants_tenant_kind_uniq dropped and replaced by installed_action_grants_tenant_install_kind_uniq UNIQUE NULLS NOT DISTINCT (tenant_id, plugin_install_id, action_kind) — grant rows with plugin_install_id IS NULL preserve the pre-existing Phase 35 company-wide shape; rows with it set are install-scoped (this phase's new model)"
  - "plugin_versions.manifest transcribed verbatim from apps/workspaces/src/lib/miniProgram/plugins/examples.ts using dollar-quoted JSONB literals; each blob was independently JSON-parsed and diffed against the source file's fields (id/logic.kind/durableAction) to confirm exact transcription before commit"
  - "declared_action_kinds is '{}' for dedupe/wordcount/rowcountcallout and ARRAY['action.workflow.run'] for runworkflow, matching each manifest's presence/absence of durableAction"

patterns-established:
  - "plugin_versions rows are write-once: the only INSERT path uses ON CONFLICT ON CONSTRAINT ... DO NOTHING; no UPDATE statement exists anywhere against this table (T-37-01 mitigation)"

requirements-completed: [PLG-01, PLG-02, PLG-03, PLG-04, PLG-05]

# Metrics
duration: 20min
completed: 2026-07-24
---

# Phase 37 Plan 01: Backend Plugin Registry Schema & Contracts Summary

**Immutable `plugin_versions`/`plugin_installs` schema with `UNIQUE NULLS NOT DISTINCT` builtin dedup, install-scoped `installed_action_grants` extension, the 4 EXAMPLE_PLUGINS seeded as immutable builtin rows, every existing company auto-installed + auto-granted, and matching `plugins.types.ts`/`dto/plugins.dto.ts` TypeScript contracts.**

## Performance

- **Duration:** ~20 min
- **Started:** 2026-07-24T05:40:00Z (approx, base commit 516a214)
- **Completed:** 2026-07-24T06:00:50Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- `031_plugins.sql`: idempotent migration creating `plugin_versions` (immutable, `UNIQUE NULLS NOT DISTINCT (publisher_company_id, plugin_id, version)` so NULL-owner builtin rows dedupe correctly) and `plugin_installs` (one pinned install per plugin per tenant via `UNIQUE (tenant_id, plugin_id)`)
- Extended `installed_action_grants` (030_actions.sql) with a nullable `plugin_install_id` FK, dropped the old `(tenant_id, action_kind)` constraint, and added the new `UNIQUE NULLS NOT DISTINCT (tenant_id, plugin_install_id, action_kind)` constraint
- Seeded the 4 `EXAMPLE_PLUGINS` (dedupe, wordcount, rowcountcallout, runworkflow) as immutable builtin `plugin_versions` rows using dollar-quoted JSONB literals transcribed verbatim from `examples.ts`
- Backfilled every existing company with an auto-install (`plugin_installs`) and auto-confirmed grant (`installed_action_grants`) for each builtin, satisfying D-05 ("builtins keep working with zero user action")
- `plugins.types.ts`: `PluginOrigin`, `PluginVersionRow`, `PluginInstallRow`, `PluginInstallDetail` mirroring the new tables field-for-field
- `dto/plugins.dto.ts`: `InstallPluginSchema`, `UpgradePluginInstallSchema` Zod DTOs, neither accepting `tenant_id`/`company_id`

## Task Commits

Each task was committed atomically:

1. **Task 1: Write migration 031_plugins.sql (schema + builtin seed + auto-install/auto-grant backfill)** - `b3c8ab9` (feat)
2. **Task 2: Define plugins.types.ts and dto/plugins.dto.ts** - `c778cac` (feat)

_Note: worktree mode — plan metadata commit (SUMMARY.md) is committed separately per parallel-execution instructions; STATE.md/ROADMAP.md are not touched by this agent._

## Files Created/Modified
- `database/migrations/031_plugins.sql` - `plugin_versions`, `plugin_installs` tables; `installed_action_grants` ALTER; builtin seed; auto-install/auto-grant backfill
- `apps/api/src/domains/plugins/plugins.types.ts` - `PluginOrigin`, `PluginVersionRow`, `PluginInstallRow`, `PluginInstallDetail`
- `apps/api/src/domains/plugins/dto/plugins.dto.ts` - `InstallPluginSchema`, `UpgradePluginInstallSchema`

## Decisions Made
- Used `UNIQUE NULLS NOT DISTINCT` (PG15) rather than a plain `UNIQUE` constraint on `plugin_versions` — a plain `UNIQUE` would let re-running the seed create duplicate NULL-owner (builtin) rows since standard SQL NULL semantics treat every NULL as distinct.
- `pinned_version_id` on `plugin_installs` uses `ON DELETE RESTRICT` (not `CASCADE`) against `plugin_versions` — a version row must never be able to disappear out from under a live install.
- Documented in-file (per the plan's explicit instruction) that Plan 37-03 must update `actions.repository.ts::createGrant`'s `ON CONFLICT` target to match the renamed `installed_action_grants_tenant_install_kind_uniq` constraint — that repository change is intentionally NOT part of this migration.

## Deviations from Plan

None - plan executed exactly as written.

**Environment note (not a plan deviation):** The worktree had no `node_modules` installed at all. Ran `npm install` at the repo root to provision the already-declared dependencies from `package-lock.json` (no new packages added). This is environment provisioning, not a code deviation.

**Environment limitation (verification):** No live PostgreSQL instance was reachable in this sandboxed worktree (no Docker daemon available — `docker info`/`docker ps` returned no output and no running containers; `DATABASE_URL` in `.env.example` points to a `postgres` Docker-network hostname that does not resolve outside `docker compose`). The plan's `<verify><automated>` step (`node --require ts-node/register apps/api/src/scripts/migrate.ts`) could therefore not be executed live. In its place, verification was performed statically:
- Confirmed `031_plugins.sql` contains `UNIQUE NULLS NOT DISTINCT`, the exact constraint names (`plugin_versions_publisher_id_version_uniq`, `installed_action_grants_tenant_install_kind_uniq`), the `DROP CONSTRAINT IF EXISTS installed_action_grants_tenant_kind_uniq` step, and the `plugin_install_id` column addition.
- Extracted each of the 4 dollar-quoted JSONB manifest blobs from the SQL file and `JSON.parse`'d them independently, confirming valid JSON syntax and correct `id`/`logic.kind`/`durableAction` fields matching `examples.ts` (only `runworkflow` carries a `durableAction` with `kind: 'action.workflow.run'`).
- `npm --prefix apps/api run build` exits 0 with `plugins.types.ts` and `dto/plugins.dto.ts` in the tree (Task 2's actual `<verify>` command, which did run successfully).
- Live application of the migration, the idempotency re-run check, and the `SELECT COUNT(*)` acceptance-criteria queries against a real database remain unexecuted and are flagged below as a deferred item for the next environment with DB access (e.g. CI, or a follow-on plan/verification pass).

## Issues Encountered
None beyond the environment limitations noted above (no Docker/Postgres access, resolved via static verification; no `node_modules`, resolved via `npm install`).

## User Setup Required

None - no external service configuration required. (A running PostgreSQL instance is required to apply this migration in any environment that will exercise it — standard project setup via `docker compose up`, not a new requirement introduced by this plan.)

## Next Phase Readiness
- `plugins.types.ts` and `dto/plugins.dto.ts` compile cleanly and are ready for Plan 37-02 (repository) and Plan 37-04 (service) to import without contract ambiguity.
- `031_plugins.sql` is structurally complete and statically verified; it has not yet been applied against a live database in this environment. The first environment with DB access (CI or a later plan's execution) should run `node --require ts-node/register apps/api/src/scripts/migrate.ts` twice and confirm the plan's full acceptance-criteria `SELECT` queries before this is considered fully DB-verified — flagged as a deferred item, not a missing requirement (the migration file itself fully implements PLG-01 through PLG-05 as specified).
- No blockers for Plan 37-02/37-03/37-04.

---
*Phase: 37-backend-plugin-registry-install*
*Completed: 2026-07-24*

## Self-Check: PASSED

All created files found on disk (`database/migrations/031_plugins.sql`, `apps/api/src/domains/plugins/plugins.types.ts`, `apps/api/src/domains/plugins/dto/plugins.dto.ts`) and both task commits (`b3c8ab9`, `c778cac`) verified present in `git log --oneline --all`.
