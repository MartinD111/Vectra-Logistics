---
phase: 39-marketplace-publish-review-gate
plan: 01
subsystem: api
tags: [postgres, sql-migration, zod, typescript, plugins-domain, marketplace]

# Dependency graph
requires:
  - phase: 38-ai-authored-draft-plugins
    provides: plugin_versions/plugin_installs schema (031_plugins.sql), PluginVersionRow/PluginInstallDetail base shapes, DeploymentCapabilities spine
provides:
  - "plugin_versions.status lifecycle column (draft/submitted/rejected/published/revoked) with CHECK constraint"
  - "plugin_versions_visible(tenant_id) centralized cross-tenant visibility SQL function"
  - "marketplace_sync_log table for on-prem catalog import tracking"
  - "PluginReviewStatus, ReviewQueueItem, MarketplaceSyncLogRow, ImportCatalogResult, ExportBundle(Version) TypeScript types"
  - "SubmitForReviewSchema, ReviewDecisionSchema, InstallFromCatalogSchema, ImportBundleSchema DTOs"
  - "DeploymentCapabilities.allowsCatalogImport (on-prem-only marketplace catalog import gate)"
affects: [39-02, 39-03, 39-04, 39-05, 39-06, 39-07, 39-08, 39-09]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Centralized cross-tenant visibility predicate as a single SQL function (plugin_versions_visible) instead of duplicated WHERE clauses per repository method"
    - "Review-state lifecycle modeled as additive mutable columns on an otherwise-immutable row, not a separate history table (status is a terminal state machine, revoked never reopens)"

key-files:
  created:
    - database/migrations/032_plugin_marketplace_review.sql
  modified:
    - apps/api/src/domains/plugins/plugins.types.ts
    - apps/api/src/domains/plugins/dto/plugins.dto.ts
    - apps/api/src/core/auth/request-context.ts
    - apps/api/src/domains/plugins/plugins.repository.ts
    - apps/api/src/domains/plugins/plugins.service.ts
    - apps/api/src/domains/plugins/plugins.repository.test.ts
    - apps/api/src/domains/plugins/plugins.service.test.ts
    - apps/api/src/domains/actions/actions.service.test.ts
    - apps/api/src/domains/folders/folders.integration.test.ts
    - apps/api/src/domains/folders/folders.service.test.ts
    - apps/api/src/domains/records/records.service.test.ts
    - apps/api/src/domains/workflows/workflows.service.test.ts
    - .env.example

key-decisions:
  - "plugin_versions_visible() body is exactly 3 OR-branches (builtin / own-company / published), deliberately minimal for auditability — every future cross-company read must select FROM it, never re-derive the WHERE clause"
  - "No separate plugin_reviews history table — review state is additive lifecycle metadata on the immutable plugin_versions row, since D-11 makes revoked a permanent dead-end that is never reopened"
  - "reviewed_by_email is denormalized alongside reviewed_by (a real FK) specifically so cross-deployment catalog import (on-prem sync) can preserve reviewer identity without a matching users.id existing locally"

patterns-established:
  - "SQL migrations that add columns to an existing table use six individual ALTER TABLE ... ADD COLUMN IF NOT EXISTS statements (one per column) rather than one multi-column ALTER, matching 031_plugins.sql's incremental idempotency style"
  - "When a shared Row/Detail type used across a domain is extended with new required fields, every existing hand-built construction site (service.ts return values, repository.ts joins, and test fixture factories) must be updated in the same task to keep the build and test suite green — verified via both `tsc` (excludes *.test.ts) and `node --test` (does not exclude them)"

requirements-completed: [MKT-01, MKT-02, MKT-04, MKT-05]

# Metrics
duration: ~35min
completed: 2026-07-27
---

# Phase 39 Plan 01: Marketplace Review-Gate Schema & Type Contracts Summary

**Migration 032 adds a draft→submitted→rejected/published/revoked status lifecycle to plugin_versions plus a single centralized plugin_versions_visible() cross-tenant visibility function and marketplace_sync_log table; plugins.types.ts/dto/plugins.dto.ts gain every Row/DTO shape Plans 39-02 through 39-09 build against; DeploymentCapabilities.allowsCatalogImport gates on-prem catalog import.**

## Performance

- **Duration:** ~35 min
- **Tasks:** 3/3 completed
- **Files modified:** 21 (1 created, 20 modified)

## Accomplishments
- `database/migrations/032_plugin_marketplace_review.sql` applies cleanly and idempotently against the live dev Postgres (verified with a real `node --require ts-node/register apps/api/src/scripts/migrate.ts` run, including a second no-op run)
- `plugin_versions_visible(tenant_id)` is now the single centralized cross-tenant visibility predicate, callable and returning the 4 pre-existing builtin rows
- `plugins.types.ts`/`dto/plugins.dto.ts` expose `PluginReviewStatus`, extended `PluginVersionRow`/`PluginInstallDetail`, `ReviewQueueItem`, `MarketplaceSyncLogRow`, `ImportCatalogResult`, `ExportBundle(Version)`, and the `SubmitForReviewSchema`/`ReviewDecisionSchema`/`InstallFromCatalogSchema`/`ImportBundleSchema` DTOs — all validated against the plan's documented Zod test cases
- `DeploymentCapabilities.allowsCatalogImport` is wired through `buildDeploymentCapabilities()` (`true` for on-prem, `false` for cloud) and all 6 hand-built test fixtures
- `npm --prefix apps/api run build` exits 0; the pre-existing `plugins.service.test.ts`, `plugins.repository.test.ts`, `actions.service.test.ts`, `folders.service.test.ts`, `folders.integration.test.ts`, `records.service.test.ts`, and `workflows.service.test.ts` suites all pass (159 tests total)

## Task Commits

Each task was committed atomically:

1. **Task 1: Write migration 032_plugin_marketplace_review.sql** - `44ccbe0` (feat)
2. **Task 2: Extend plugins.types.ts and dto/plugins.dto.ts** - `f000671` (feat)
3. **Task 3: Wire allowsCatalogImport + update 6 hand-built test fixtures + document MARKETPLACE_REVIEWERS** - `7bd27ca` (feat)

_Note: This is a worktree parallel-executor run — the plan-metadata commit (SUMMARY.md) is committed separately per the orchestrator's worktree protocol; STATE.md/ROADMAP.md are updated centrally by the orchestrator after merge, not by this agent._

## Files Created/Modified
- `database/migrations/032_plugin_marketplace_review.sql` - Review-gate lifecycle columns, `plugin_versions_visible()`, `marketplace_sync_log`
- `apps/api/src/domains/plugins/plugins.types.ts` - `PluginReviewStatus`, extended `PluginVersionRow`/`PluginInstallDetail`, `ReviewQueueItem`, `MarketplaceSyncLogRow`, `ImportCatalogResult`, `ExportBundle(Version)`
- `apps/api/src/domains/plugins/dto/plugins.dto.ts` - `SubmitForReviewSchema`, `ReviewDecisionSchema`, `InstallFromCatalogSchema`, `ImportBundleSchema`
- `apps/api/src/core/auth/request-context.ts` - `DeploymentCapabilities.allowsCatalogImport` + derivation in `buildDeploymentCapabilities()`
- `apps/api/src/domains/plugins/plugins.repository.ts` - `listInstalls()` now selects `pv.status`/`pv.review_reason` and derives `pinned_version_status`/`revoked_reason` (Rule 3 fix, see Deviations)
- `apps/api/src/domains/plugins/plugins.service.ts` - 4 `PluginInstallDetail`-returning methods (`install`, `authorAndInstall`, `grantCapabilities`, `upgrade`) now populate `pinned_version_status`/`revoked_reason` (Rule 3 fix)
- `apps/api/src/domains/plugins/plugins.repository.test.ts`, `plugins.service.test.ts` - `versionRow()` fixtures extended with the 7 new `PluginVersionRow` fields (Rule 3 fix)
- `apps/api/src/domains/actions/actions.service.test.ts`, `folders.integration.test.ts`, `folders.service.test.ts`, `records.service.test.ts`, `workflows.service.test.ts` - `deploymentCapabilities` fixture extended with `allowsCatalogImport: false`
- `.env.example` - Documents `MARKETPLACE_REVIEWERS`

## Decisions Made
- `plugin_versions_visible()` kept to exactly 3 OR-branches per the plan's threat-model mitigation (T-39-01b) — no additional filtering logic was added, keeping it auditable for Plan 39-03's repository rewrite.
- Followed the plan's explicit column-by-column `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` style (6 statements) rather than a single multi-column ALTER, matching `031_plugins.sql`'s idempotency convention.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Extended PluginVersionRow/PluginInstallDetail consumers to keep the build and test suite green**
- **Found during:** Task 2 (Extend plugins.types.ts and dto/plugins.dto.ts)
- **Issue:** Task 2's action (as written) only extends the type definitions in `plugins.types.ts`. Adding 7 new **required** fields to `PluginVersionRow` and 2 new required fields to `PluginInstallDetail` broke TypeScript compilation everywhere those types are hand-constructed: `plugins.repository.ts::listInstalls()`, all 4 `PluginInstallDetail`-returning methods in `plugins.service.ts`, and the `versionRow()` test fixture factories in `plugins.repository.test.ts` and `plugins.service.test.ts`. The `tsc` build (Task 2's own acceptance criterion) doesn't catch the test-file breakage because `tsconfig.json` excludes `**/*.test.ts`, but Task 3's own verification step (`node --require ts-node/register --test .../plugins.service.test.ts`) does compile and run test files, and would have failed.
- **Fix:** Added `pv.status`/`pv.review_reason` to `listInstalls()`'s SQL SELECT and derived `pinned_version_status`/`revoked_reason` (null unless status is `'revoked'`) in the repository's row-mapping and in all 4 service.ts return sites (`install`, `authorAndInstall`, `grantCapabilities`, `upgrade`), each keyed off the already-resolved `PluginVersionRow`'s own `status`/`review_reason`. Added the 7 new `PluginVersionRow` fields (with sensible defaults: `status: 'published'`, everything else `null`) to both test files' `versionRow()` fixture factories.
- **Files modified:** `apps/api/src/domains/plugins/plugins.repository.ts`, `apps/api/src/domains/plugins/plugins.service.ts`, `apps/api/src/domains/plugins/plugins.repository.test.ts`, `apps/api/src/domains/plugins/plugins.service.test.ts`
- **Verification:** `npm --prefix apps/api run build` exits 0; `node --require ts-node/register --test` on both `plugins.repository.test.ts` (16/16 pass) and `plugins.service.test.ts` (34/34 pass)
- **Committed in:** `f000671` (part of Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 3 - blocking build/test-suite regression caused directly by this plan's own type extension)
**Impact on plan:** Necessary to satisfy the plan's own stated acceptance criteria ("no existing exported symbol was renamed or removed" and the green pre-existing test suite requirement in `<verification>`). No architectural change, no scope creep — `pinned_version_status`/`revoked_reason` derivation exactly matches what the plan's Task 2 action text already describes ("Plan 39-03 populates these from the pinned version's status/review_reason").

## Issues Encountered
- The worktree had no `node_modules` installed (fresh `git worktree` checkout). Ran `npm ci --workspace @vectra/api --workspace @vectra/types --include-workspace-root` (314 packages, ~13s) to enable `tsc`/`ts-node` builds and tests.
- The migration needed a real Postgres to verify against. The repo's `docker-compose.yml` `vectra_postgres`/`vectra_api` dev containers were already running (started independently of this session) with `postgres:5433` exposed to the host; the running `schema_migrations` table was only current through `028_folder_hierarchy_invariants.sql`. Ran the worktree's own `apps/api/src/scripts/migrate.ts` against `DATABASE_URL=postgres://vectra_user:vectra_password@localhost:5433/vectra_db` (not through the `vectra_api` container, whose Docker build context is `./apps/api` only and does not include `database/migrations`), which applied `029`, `030`, `031`, and `032` in sequence — all additive/idempotent, no data loss risk.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Plan 39-02 (parallel, this same wave) and Plans 39-03 onward can now build against the finalized `plugin_versions_visible()` function, all Row/DTO shapes, and `allowsCatalogImport`.
- Plan 39-03's repository rewrite should replace the 4 hand-duplicated `WHERE (publisher_company_id IS NULL OR publisher_company_id = $1)` clauses in `plugins.repository.ts` (`listVisiblePlugins`, `latestVersionFor`, `getVersion`, `listVersions`) with `SELECT * FROM plugin_versions_visible($1)` — not done in this plan, since it's explicitly Plan 39-03's scope per the plan's `key_links`.
- No blockers.

---
*Phase: 39-marketplace-publish-review-gate*
*Completed: 2026-07-27*

## Self-Check: PASSED

All created/modified artifact paths verified present on disk; all 4 task/plan commit hashes (`44ccbe0`, `f000671`, `7bd27ca`, `a7a88e3`) verified present in `git log`.
