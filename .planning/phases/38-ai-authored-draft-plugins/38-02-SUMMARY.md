---
phase: 38-ai-authored-draft-plugins
plan: 02
subsystem: api
tags: [express, zod, postgresql, plugins, backend-domain, transactions]

# Dependency graph
requires:
  - phase: 38-ai-authored-draft-plugins
    plan: 01
    provides: AuthorPluginSchema DTO, plugins.repository.ts::insertVersion()
provides:
  - "plugins.service.ts::authorAndInstall() — AI-authoring write path (company-local, zero-grant install)"
  - "plugins.service.ts::grantCapabilities() — human capability-consent path (server-derived grant write, no pinned_version bump)"
  - "POST /author and POST /installs/:id/grant-capabilities routes"
affects: [38-03-frontend-authoring-fix, 38-05-ai-plugin-authoring-ui, 38-06, 38-07]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Origin-scoped exception physically local to one method (D-09) — confirmedActionKinds: [] hardcoded only inside authorAndInstall(), never factored into a shared helper install() also calls"
    - "Never-trust-client-input capability write — grantCapabilities() takes no request body at all; the grant set is always re-derived server-side from the stored plugin_versions.declared_action_kinds"
    - "23505 unique-violation translated to AppError(409) as a race-safety net (D-13), distinct from normal-path validation errors — frontend (Plan 38-05) treats it as a retry signal, not a user-facing error"

key-files:
  created: []
  modified:
    - apps/api/src/domains/plugins/plugins.service.ts
    - apps/api/src/domains/plugins/plugins.controller.ts
    - apps/api/src/domains/plugins/plugins.routes.ts
    - apps/api/src/domains/plugins/plugins.service.test.ts

key-decisions:
  - "authorAndInstall() gates on program.build (any authenticated company user), not workspace.admin — deliberate, since the resulting install is always zero-grant (T-38-02g, documented accepted trade-off)"
  - "grantCapabilities() gates on workspace.admin, same as install()/upgrade()/uninstall() (D-10)"
  - "grantCapabilities() takes no request body parameter — nothing for a client to supply should influence which action kinds get granted"

patterns-established:
  - "D-09's AI-origin exception (confirmedActionKinds: []) stays physically local to authorAndInstall(); install()'s actionSetsEqual() path is diff-verified byte-identical pre/post this plan"

requirements-completed: [AIP-02, AIP-03]

# Metrics
duration: ~35min (including worktree fast-forward + npm install)
completed: 2026-07-26
---

# Phase 38 Plan 02: AI-Authored Plugin Write Path & Capability Consent Summary

**`authorAndInstall()` (company-local, always-zero-grant AI-authored plugin install) and `grantCapabilities()` (server-derived, admin-gated later grant confirmation) implemented on `PluginsService`, wired to two new routes, with zero regression to the existing human install/upgrade/uninstall paths.**

## Performance

- **Duration:** ~35 min (includes worktree fast-forward from a stale base and `npm install`)
- **Started:** 2026-07-26T14:30:00Z (approx)
- **Completed:** 2026-07-26T14:45:00Z (approx)
- **Tasks:** 3 completed
- **Files modified:** 4

## Accomplishments
- Implemented `authorAndInstall()` on `PluginsService`: validates via `AuthorPluginSchema`, forces `manifest.id`/`manifest.version` to the request's `pluginId`/`'1.0.0'`, calls `insertVersion()` with `publisherCompanyId` always the authoring tenant's own id (never null), and always writes `confirmedActionKinds: []` with `replaceInstallGrants()` never called — the single deliberate D-09 exception, kept physically local to this method
- Implemented `grantCapabilities()` on `PluginsService`: admin-gated, takes no request body, re-derives the grant set from the stored `plugin_versions.declared_action_kinds`, writes grants + `confirmed_action_kinds` in one transaction without bumping `pinned_version`/`pinned_version_id` (D-10)
- Wired `authorPlugin`/`grantInstallCapabilities` controller handlers and `POST /author` / `POST /installs/:id/grant-capabilities` routes, correctly ordered ahead of the `/:id/*` wildcards (T-37-14 convention)
- Added 16 new unit tests (10 for `authorAndInstall()`, 6 for `grantCapabilities()`); full pre-existing 12-test suite for `install()`/`upgrade()`/`uninstall()`/`listInstalls()`/`listAvailable()`/`listVersions()` still passes unmodified — 28/28 total
- Diff-verified `install()`, `upgrade()`, `uninstall()`, `actionSetsEqual()`, `normalizeActionSet()` are byte-identical to before this plan

## Task Commits

Each task was committed atomically:

1. **Task 1: Implement authorAndInstall()** - `c3f78d5` (test, RED) → `d5c2d8c` (feat, GREEN)
2. **Task 2: Implement grantCapabilities()** - `530cfc2` (test, RED) → `e74f406` (feat, GREEN)
3. **Task 3: Wire controller actions + routes** - `4348f13` (feat)

_TDD tasks each produced 2 commits (test → feat); no refactor commit needed for either — GREEN implementation was already clean on first pass._

## Files Created/Modified
- `apps/api/src/domains/plugins/plugins.service.ts` - Added `authorAndInstall()` and `grantCapabilities()` methods on `PluginsService`
- `apps/api/src/domains/plugins/plugins.controller.ts` - Added `authorPlugin`/`grantInstallCapabilities` handlers
- `apps/api/src/domains/plugins/plugins.routes.ts` - Added `POST /author` and `POST /installs/:id/grant-capabilities` routes
- `apps/api/src/domains/plugins/plugins.service.test.ts` - Added 16 new tests covering both new methods' capability gates, transaction shape, tenant-scoping, D-09/D-10/D-13 guarantees, and the AIP-02 structural key-set proof

## Decisions Made
- `authorAndInstall()`'s `program.build` gate (not `workspace.admin`) is a deliberate, documented trade-off per the plan — the blast radius of any authenticated company user calling it is bounded to a powerless, zero-grant row, matching the existing gate on `listAvailable`/`listVersions`/`listInstalls` and the `ai.routes.ts` `POST /complete` proxy this feature's generation call reuses
- `grantCapabilities()` deliberately reads no request body — the only input is the `:id` URL param, since the grant set must always come from the server-stored `plugin_versions` row, never a client-supplied set

## Deviations from Plan

None - plan executed exactly as written. Two environment-setup steps were required but are not plan deviations:
1. This worktree branch (`worktree-agent-a77912f3d87da4417`) started 326 commits behind `main` with zero unique commits — same class of issue documented in Plan 38-01's Summary and STATE.md's Phase 18 blocker. Resolved with a safe `git merge main --ff-only` (fast-forward only, no conflicts, no destructive operations) before any task work began, which is what brought the `38-01-SUMMARY.md` prerequisite and `insertVersion()` repository method into this worktree in the first place.
2. `node_modules` had never been installed in this fresh worktree checkout. Ran `npm install` at the monorepo root (routine dependency restoration from the existing `package-lock.json`, not a new/unverified package) before `npm --prefix apps/api run build` and the `node --require ts-node/register --test` command could run.

One test-authoring correction (not a plan deviation, no code change): my first draft of Task 1's Test 3 sent a client `manifest.version` of `'9.9.9'` to prove the forced-overwrite behavior, but `AuthorPluginSchema.manifest.version` (from Plan 38-01) is `z.literal('1.0.0')`, so that value correctly fails validation before reaching the overwrite logic. Fixed the test fixture to keep `version: '1.0.0'` and mismatch only `manifest.id`, which is what the plan's Test 3 description actually specifies.

## Issues Encountered
- Same stale-worktree-base issue as Plan 38-01 (see Deviations above) — resolved identically via `git merge --ff-only`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- `authorAndInstall()` and `grantCapabilities()` are ready for Plan 38-05's `AiPluginAuthoring.tsx`/`authorSave.ts` frontend to call
- The `POST /author` 409 response (D-13 race-safety net) is a plain, honest 409 with a message mentioning the plugin id — Plan 38-05's frontend is responsible for treating it as a transparent re-suffix-and-retry signal, never surfacing it as a user-facing error
- `POST /installs/:id/grant-capabilities` returns the same `PluginInstallDetail` envelope shape (`{ install: { install, manifest, granted_action_kinds, update_available_version } }`) as every other install-producing/updating endpoint in this domain
- No blockers identified for downstream plans

---
*Phase: 38-ai-authored-draft-plugins*
*Completed: 2026-07-26*

## Self-Check: PASSED
