---
phase: 37-backend-plugin-registry-install
plan: 03
subsystem: api
tags: [actions, plugins, grants, zod, postgres, capability-enforcement]

# Dependency graph
requires:
  - phase: 37-backend-plugin-registry-install
    provides: "Plan 37-01's plugin_versions/plugin_installs schema, the renamed installed_action_grants_tenant_install_kind_uniq constraint, and auto-install/auto-grant backfill for existing builtins"
provides:
  - "ActionInvokeEnvelopeSchema optional plugin_id field"
  - "actionsRepository.resolvePluginInstallId() — resolves a tenant's plugin_installs row from a manifest's stable string plugin id"
  - "actionsRepository.findGrantForInvocation() — install-scoped grant lookup extending installed_action_grants via IS NOT DISTINCT FROM"
  - "actions.service.ts::invoke() now resolves install-scoped grants when plugin_id is present, and legacy plugin_install_id IS NULL grants when absent"
  - "createGrant's ON CONFLICT target fixed to (tenant_id, plugin_install_id, action_kind), matching Plan 37-01's renamed constraint"
affects: [37-04, 37-05, 37-06, 37-07, 37-08]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Install-scoped grant resolution: client-supplied plugin_id is resolved server-side to a plugin_installs.id before any grant lookup runs — a client never supplies a raw install UUID directly"

key-files:
  created: []
  modified:
    - apps/api/src/domains/actions/dto/actions.dto.ts
    - apps/api/src/domains/actions/actions.repository.ts
    - apps/api/src/domains/actions/actions.repository.test.ts
    - apps/api/src/domains/actions/actions.service.ts
    - apps/api/src/domains/actions/actions.service.test.ts

key-decisions:
  - "createGrant's INSERT column list and values were left unchanged (plugin_install_id still implicitly NULL) — only the ON CONFLICT target column list changed, per plan instruction, since CreateGrantSchema's tenant-wide grant shape is deliberately unchanged"
  - "The existing findGrant(tenantId, actionKind) method was left in place (now dead code after invoke() was swapped to findGrantForInvocation) rather than deleted, per plan instruction to avoid an unrelated breaking change"

requirements-completed: [PLG-04]

# Metrics
duration: 25min
completed: 2026-07-24
---

# Phase 37 Plan 03: Install-Scoped Action Grants Summary

**Threaded `plugin_id` through the actions invoke envelope and grant-check path so `installed_action_grants` lookups are genuinely per-install (D-03), with an explicit regression test proving Phase 36's builtin `action.workflow.run` caller (`vectra.runworkflow`) still resolves a valid grant under the new check (D-05).**

## Performance

- **Duration:** ~25 min
- **Started:** 2026-07-24T05:54:23Z (worktree base)
- **Completed:** 2026-07-24T06:18:23Z
- **Tasks:** 2 completed
- **Files modified:** 5

## Accomplishments
- `ActionInvokeEnvelopeSchema` now accepts an optional `plugin_id`, backward-compatible with any caller that omits it
- `actionsRepository.resolvePluginInstallId()` and `actionsRepository.findGrantForInvocation()` added, both tenant-scoped and covered by new repository tests
- `actions.service.ts::invoke()` swapped its grant check from the old tenant+kind-only `findGrant` to the new install-scoped `findGrantForInvocation`, resolving `plugin_install_id` via `resolvePluginInstallId` when `plugin_id` is present and falling back to `null` (legacy shape) when absent
- Fixed a real correctness bug: `createGrant`'s `ON CONFLICT` target was updated from `(tenant_id, action_kind)` to `(tenant_id, plugin_install_id, action_kind)`, matching Plan 37-01's renamed 3-column constraint — without this fix every `workspace.admin` grant call would fail at the database level
- Added an explicitly-named Phase 36 regression test (`invoke resolves an install-scoped grant for plugin_id vectra.runworkflow, keeping Phase 36's builtin Run Workflow caller working under the per-install check (D-05, PLG-04)`) proving the auto-installed/auto-granted builtin from Plan 37-01's migration resolves correctly

## Task Commits

Each task was committed atomically:

1. **Task 1: Extend invoke envelope + repository resolution methods + fix createGrant's ON CONFLICT target** - `3611bd7` (feat)
2. **Task 2: Swap invoke()'s grant check to install-scoped resolution; re-verify Phase 36's builtin caller** - `ad74c9f` (feat)

_Both tasks were tdd="true"; RED/GREEN were combined into single commits per task since the plan's `<behavior>`/`<action>` blocks specified tests and implementation together rather than as separate gates — tests were written and verified passing before each commit._

## Files Created/Modified
- `apps/api/src/domains/actions/dto/actions.dto.ts` - Added optional `plugin_id` field to `ActionInvokeEnvelopeSchema`
- `apps/api/src/domains/actions/actions.repository.ts` - Added `resolvePluginInstallId`, `findGrantForInvocation`; fixed `createGrant`'s `ON CONFLICT` target
- `apps/api/src/domains/actions/actions.repository.test.ts` - Renamed/updated the `createGrant` ON CONFLICT test; added 6 new tests (DTO parse x2, `resolvePluginInstallId` x1, `findGrantForInvocation` x2)
- `apps/api/src/domains/actions/actions.service.ts` - `invoke()` now resolves `pluginInstallId` from `plugin_id` (403 if unresolved) then calls `findGrantForInvocation`
- `apps/api/src/domains/actions/actions.service.test.ts` - Migrated all `findGrant` mocks to `findGrantForInvocation`; added 4 new tests (Phase 36 regression, unknown plugin_id 403 short-circuit, no-plugin_id legacy fallback, 403-on-no-grant against the new lookup)

## Decisions Made
- Left `actionsRepository.findGrant` in place as dead code rather than deleting it, per the plan's explicit instruction to avoid an unrelated breaking change in this plan's scope
- `actions.types.ts::InstalledActionGrantRow` was left unchanged (no `plugin_install_id` field added) since it's not in the plan's `files_modified` list and TypeScript doesn't validate the interface against actual SQL result columns — `SELECT *` rows still carry the column at runtime, just untyped on this interface

## Deviations from Plan

None - plan executed exactly as written. All 4 `files_modified` entries were touched exactly as scoped; no new files were created.

## Issues Encountered
- The worktree had no local `node_modules` (git worktrees don't carry gitignored directories); resolved by setting `NODE_PATH` to point at the main repo's root and `apps/api` `node_modules` so `ts-node/register` and all dependencies resolved correctly for `node --test`. This is a test-environment workaround only, not a code change.
- Running the full `npm --prefix apps/api test` suite surfaces pre-existing, unrelated failures in this sandboxed environment: folders-domain integration tests and `server.*.test.ts` require a live PostgreSQL/Redis connection (`SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string`), and `redis.ts` fails a `ts-node` type-check because the `redis` package isn't resolved via `NODE_PATH`. These are pre-existing environment/infrastructure limitations, not regressions introduced by this plan — confirmed by running `actions.repository.test.ts` and `actions.service.test.ts` in isolation (16/16 and 14/14 pass) and by inspecting that every failing test file is outside this plan's `files_modified` scope. One additional flake was observed only under full-suite load: `findGrant returns the row when a match exists` intermittently fails on a `created_at` millisecond-precision `Date` mismatch between two independently-constructed `grant()` helper calls in the pre-existing (unmodified) test body — reproducibly passes when the file is run alone (3/3 runs). This is pre-existing test flakiness unrelated to this plan's changes and out of scope per the deviation rules' scope boundary.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- `actions.service.ts::invoke()`'s grant check is now install-scoped and ready for later Phase 37 plans (marketplace publish, AI-authored plugins, connector lifecycle) that need per-install grant enforcement rather than tenant-wide grants
- Phase 36's builtin `Run Workflow` caller is proven, by an explicit automated test, to still resolve a valid grant — RESEARCH.md Pitfall 2 (this phase's single highest-risk item) is closed
- No blockers for downstream 37-0x plans that depend on this grant-resolution path

---
*Phase: 37-backend-plugin-registry-install*
*Completed: 2026-07-24*
