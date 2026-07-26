---
phase: 38-ai-authored-draft-plugins
plan: 01
subsystem: api
tags: [zod, postgresql, plugins, backend-domain]

# Dependency graph
requires:
  - phase: 37-backend-plugin-registry-install
    provides: plugin_versions/plugin_installs schema (031_plugins.sql), plugins domain scaffolding (repository/types/dto), insertInstall()'s PoolClient-first transaction convention
provides:
  - AuthorPluginSchema DTO (passthrough manifest, pinned version/group) for validating AI-authored plugin author requests
  - insertVersion() repository method — the first application-code INSERT into plugin_versions
affects: [38-02-author-and-install-transaction, 38-plugins-service-controller-routes]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Passthrough Zod schemas for opaque JSONB manifest storage — backend pins only the fields it must trust (identity, version, group), never re-implements client-side structural validation"
    - "Collision-surfacing INSERT (no ON CONFLICT) for immutable, uniquely-constrained rows where a constraint violation must become a 409, not a silent no-op"

key-files:
  created: []
  modified:
    - apps/api/src/domains/plugins/dto/plugins.dto.ts
    - apps/api/src/domains/plugins/plugins.repository.ts
    - apps/api/src/domains/plugins/plugins.repository.test.ts

key-decisions:
  - "AuthorPluginSchema.manifest uses .passthrough() — the backend never re-implements or loosens apps/workspaces' validateManifest(); only pluginId, manifest.id/title/version/group are pinned"
  - "No GrantCapabilitiesSchema added — Plan 38-02's grantCapabilities() takes no request body per D-10 (action set always re-derived server-side)"
  - "insertVersion() deliberately omits ON CONFLICT DO NOTHING (unlike insertInstall) — a real plugin_versions collision must surface as a genuine 23505 for the service layer to translate into AppError(409, ...)"

patterns-established:
  - "pluginId (not manifest.id) is the authoritative identifier for AI-authored plugins — Plan 38-02 must overwrite manifest.id/manifest.version from pluginId/'1.0.0' before persisting"

requirements-completed: [AIP-01]

# Metrics
duration: ~20min
completed: 2026-07-26
---

# Phase 38 Plan 01: AI-Authored Plugin Write-Path Contracts Summary

**AuthorPluginSchema DTO (loose passthrough manifest, pinned pluginId/version/group) and plugins.repository.ts::insertVersion() — the first-ever application-code INSERT into plugin_versions, transaction-client-scoped and collision-surfacing.**

## Performance

- **Duration:** ~20 min
- **Started:** 2026-07-26T14:05:00Z (approx)
- **Completed:** 2026-07-26T14:23:32Z
- **Tasks:** 2 completed
- **Files modified:** 3

## Accomplishments
- Added `AuthorPluginSchema`/`AuthorPluginDto` to `dto/plugins.dto.ts`, validating `pluginId` (strict identifier regex) and a deliberately loose passthrough `manifest` (pinned `id`/`title`/`version: '1.0.0'`/`group` enum only)
- Implemented `insertVersion(client, input)` on `PluginsRepository` — the first method in the codebase that inserts a `plugin_versions` row from application code (prior rows only ever came from the `031_plugins.sql` migration seed)
- Added 6 new unit tests for `insertVersion()` covering: passed-in-client usage, exact 11-column SQL shape + `RETURNING *`, absence of `ON CONFLICT`, semver-part derivation from the version string, and `publisherCompanyId` pass-through (never coerced to null)
- Followed TDD: RED (failing compile — method didn't exist) → GREEN (implementation, all 16 repository tests pass)

## Task Commits

Each task was committed atomically:

1. **Task 1: Add AuthorPluginSchema DTO** - `6d12f19` (feat)
2. **Task 2: Implement insertVersion() repository method + tests** - `991688a` (test, RED) → `60e3716` (feat, GREEN)

_TDD task produced 2 commits (test → feat); no refactor commit needed._

## Files Created/Modified
- `apps/api/src/domains/plugins/dto/plugins.dto.ts` - Added `AuthorPluginSchema`/`AuthorPluginDto` with passthrough manifest validation
- `apps/api/src/domains/plugins/plugins.repository.ts` - Added `insertVersion()`, the first-ever `plugin_versions` application-code INSERT
- `apps/api/src/domains/plugins/plugins.repository.test.ts` - Added 6 tests covering `insertVersion()`'s SQL shape, collision behavior, semver derivation, and tenant-scoping fidelity

## Decisions Made
- `AuthorPluginSchema.manifest` uses `.passthrough()` rather than a fully-typed `PluginBlockManifest` mirror — keeps the backend from ever re-implementing/loosening `validateManifest()`'s structural checks (AIP-01's "no AI-only bypass" requirement), and avoids importing `apps/workspaces` types into the separate `apps/api` TypeScript project
- No `GrantCapabilitiesSchema` was added, per the plan's explicit instruction — would be dead code since Plan 38-02's `grantCapabilities()` takes no request body
- `insertVersion()` intentionally has no `ON CONFLICT DO NOTHING` — differs from the neighboring `insertInstall()` pattern on purpose, so a genuine id/version collision surfaces as a real constraint violation rather than a silently swallowed no-op

## Deviations from Plan

None - plan executed exactly as written. One environment-setup step was required but is not a plan deviation: `npm install` had not yet been run in this worktree (routine dependency restoration from the existing lockfile, not a new/unverified package), which was needed before `npm --prefix apps/api run build` and the `node --require ts-node/register --test` command could run at all.

## Issues Encountered
- This worktree branch (`worktree-agent-afedf7e0a1577943f`) started 310 commits behind `main` with zero unique commits — same class of issue previously documented in STATE.md's Phase 18 blocker. Resolved with a safe `git merge main --ff-only` (fast-forward only, no conflicts, no destructive operations) before any task work began.
- `npm --prefix apps/api run build` initially failed with `Cannot find module 'redis'` because `node_modules` had never been installed in this fresh worktree checkout. Ran `npm install` at the monorepo root (restoring the existing `package-lock.json`-pinned dependency tree, not installing any new/unverified package) — build then passed cleanly.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Plan 38-02's `authorAndInstall()` transaction can now call `pluginsRepository.insertVersion()` directly, with `AuthorPluginSchema` available to validate the incoming request body
- `insertVersion()`'s `publisherCompanyId` pass-through behavior is test-locked (Test 5-equivalent) — 38-02's service layer must always pass the authoring tenant's own company id, never `null`, to preserve company-local visibility
- No blockers identified for 38-02

---
*Phase: 38-ai-authored-draft-plugins*
*Completed: 2026-07-26*
