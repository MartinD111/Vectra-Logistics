---
phase: 37-backend-plugin-registry-install
plan: 05
subsystem: api
tags: [express, plugins, actions, capability-gating]

# Dependency graph
requires:
  - phase: 37-backend-plugin-registry-install
    provides: plugins.service.ts (37-04), install-scoped grant resolution (37-03)
provides:
  - plugins.controller.ts (6 thin asyncHandler handlers)
  - plugins.routes.ts (capability-gated Router, /installs before /:id/... ordering)
  - domains/index.ts mount of pluginsRouter at /plugins
  - Live-confirmed regression check: Phase 36's Run Workflow builtin caller still resolves a grant under the per-install check
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns: [thin-controller-delegates-to-service, requireCapability route gating, literal-path-before-wildcard route ordering]

key-files:
  created: [apps/api/src/domains/plugins/plugins.controller.ts, apps/api/src/domains/plugins/plugins.routes.ts]
  modified: [apps/api/src/domains/index.ts]

key-decisions:
  - "Mirrored actions.controller.ts/actions.routes.ts shape exactly for consistency"
  - "/installs and /installs/:id/upgrade registered before /:id/versions to avoid Express wildcard misrouting"

patterns-established:
  - "Mutating plugin endpoints gated workspace.admin; read endpoints gated program.build, matching actions domain precedent"

requirements-completed: [PLG-01, PLG-03, PLG-04]

# Metrics
duration: ~10min (Task 1) + operator live verification
completed: 2026-07-26
---

# Phase 37 Plan 05: Plugins Domain API Wiring Summary

**Plugins REST API mounted at /api/v1/plugins/* with capability-gated routes; live-verified that Phase 36's Run Workflow builtin caller still resolves a grant under the new per-install check**

## Performance

- **Duration:** ~10 min (Task 1, automated) + operator-run live checkpoint
- **Tasks:** 2 (1 automated, 1 human-verify checkpoint)
- **Files modified:** 3

## Accomplishments
- `plugins.controller.ts` — 6 thin handlers delegating to `pluginsService`
- `plugins.routes.ts` — `authenticateToken` + per-route `requireCapability`, with `/installs`-prefixed routes ordered before `/:id/...` wildcard routes
- `domains/index.ts` mounts `pluginsRouter` at `/plugins`
- Live checkpoint confirmed all 4 verification steps pass, most critically that Phase 36's `action.workflow.run` builtin caller still resolves a valid grant (no regression from Plan 37-03's per-install grant threading)

## Task Commits

1. **Task 1: plugins.controller.ts + plugins.routes.ts + domain mount** - `7174bfe` (feat)

**Plan metadata:** this file (docs: complete plan)

## Files Created/Modified
- `apps/api/src/domains/plugins/plugins.controller.ts` - 6 asyncHandler-wrapped route handlers
- `apps/api/src/domains/plugins/plugins.routes.ts` - capability-gated Router
- `apps/api/src/domains/index.ts` - mounts pluginsRouter at /plugins

## Decisions Made
None - followed plan as specified.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
Task 1's build verification required restoring `node_modules` via `npm ci` in the isolated worktree (no new/unpinned packages — installed exactly what `package-lock.json` specifies). Task 2's checkpoint could not be run inside the orchestrator's sandbox (no functional Docker/Postgres access there); the 4 curl-based verification steps were handed to the operator, who confirmed all 4 pass against their live dev environment.

## Next Phase Readiness
Backend half of Phase 37 (schema, repository, service, actions cross-cutting, API wiring) is complete and live-verified. Frontend half (37-06, 37-07, 37-08) is also complete. Phase 37 is fully done pending final phase verification.

---
*Phase: 37-backend-plugin-registry-install*
*Completed: 2026-07-26*
