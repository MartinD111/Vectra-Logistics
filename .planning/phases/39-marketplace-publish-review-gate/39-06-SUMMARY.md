---
phase: 39-marketplace-publish-review-gate
plan: 06
subsystem: api
tags: [express, marketplace, review-gate, plugins, routing]

# Dependency graph
requires:
  - phase: 39-marketplace-publish-review-gate
    provides: "Plan 39-05's plugins.service.ts business logic (submitForReview, listReviewQueue, listPublishedCatalog, approve, reject, revoke, exportCatalog, importCatalog, getLastSyncedAt, installFromCatalog) and Plan 39-02's requireMarketplaceReviewerMw middleware"
provides:
  - "10 new HTTP endpoints on the plugins domain router: submit, queue, published, approve, reject, revoke, export, import, sync-status, install-from-catalog"
  - "requireOnPremImport local Express middleware composing deployment-mode gating alongside role-based requireCapability"
affects: [39-07-frontend-marketplace-client]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Literal-segment-first route registration (T-37-14): /marketplace/* and /installs/:id/submit registered before generic /:id/* wildcards"
    - "Composed middleware chains: requireCapability('workspace.admin') + requireOnPremImport for deployment-mode-gated endpoints"

key-files:
  created: []
  modified:
    - apps/api/src/domains/plugins/plugins.controller.ts
    - apps/api/src/domains/plugins/plugins.routes.ts

key-decisions:
  - "requireOnPremImport defined locally in plugins.routes.ts (not core/auth/) since it is specific to the marketplace import endpoint, composed alongside requireCapability rather than folded into one conditional"
  - "POST /marketplace/:versionId/install gated by requireCapability('workspace.admin'), NOT requireMarketplaceReviewerMw — installing a marketplace-origin plugin is an ordinary company-admin action (D-06/D-08), matching the existing POST /:id/install gate exactly"
  - "exportMarketplaceCatalog responds with the bundle object directly (res.json(bundle)), not wrapped in { bundle }, so the same JSON shape round-trips through POST /marketplace/import unmodified"

requirements-completed: [MKT-01, MKT-02, MKT-03, MKT-04, MKT-05]

# Metrics
duration: 20min
completed: 2026-07-27
---

# Phase 39 Plan 06: Marketplace Publish & Review Gate HTTP Wiring Summary

**Wired all 10 of Plan 39-05's marketplace service methods to HTTP: 10 thin controller handlers and 10 correctly-ordered, correctly-gated Express routes in plugins.routes.ts, closing the loop from schema through business logic to a reachable API surface.**

## Performance

- **Duration:** 20 min
- **Started:** 2026-07-27T08:50:00Z
- **Completed:** 2026-07-27T09:10:14Z
- **Tasks:** 3
- **Files modified:** 2

## Accomplishments
- Added 10 new `asyncHandler`-wrapped controller exports to `plugins.controller.ts`, each a 2-4 line thin delegation to `plugins.service.ts` with no business logic in the controller layer.
- Added 10 new routes to `plugins.routes.ts`, all registered before the existing `/:id/*` wildcards per the file's established T-37-14 literal-routes-first convention, confirmed via manual source-order trace.
- Added a new local `requireOnPremImport` middleware composing a deployment-mode check alongside `requireCapability('workspace.admin')` on `POST /marketplace/import`.
- Correctly split reviewer-only endpoints (6, gated by `requireMarketplaceReviewerMw`) from the company-admin install-from-catalog endpoint (gated by `requireCapability('workspace.admin')`, deliberately not reviewer-gated per D-06/D-08).

## Task Commits

Each task was committed atomically:

1. **Task 1: Add 9 controller handlers** - `71585dd` (feat)
2. **Task 2: Add 9 routes + requireOnPremImport local middleware** - `b77d570` (feat)
3. **Task 3: Add installMarketplaceVersion handler + route (D-06 install-from-catalog)** - `3db6b96` (feat)

**Plan metadata:** (this commit, added after SUMMARY.md)

## Files Created/Modified
- `apps/api/src/domains/plugins/plugins.controller.ts` - Added `submitPluginForReview`, `listMarketplaceReviewQueue`, `listMarketplacePublished`, `approveMarketplaceVersion`, `rejectMarketplaceVersion`, `revokeMarketplaceVersion`, `exportMarketplaceCatalog`, `importMarketplaceCatalog`, `getMarketplaceSyncStatus`, `installMarketplaceVersion`
- `apps/api/src/domains/plugins/plugins.routes.ts` - Added `requireOnPremImport` local middleware and 10 new routes (`/installs/:id/submit`, 6 `/marketplace/*` reviewer routes, `/marketplace/sync-status`, `/marketplace/import`, `/marketplace/:versionId/install`)

## Decisions Made
- Split Task 2 (9 routes gated by reviewer/no-gate) from Task 3 (`installMarketplaceVersion`, admin-gated) to keep each commit's middleware-gating story unambiguous and independently verifiable via grep, per the plan's own task split.
- `requireOnPremImport` follows the exact synchronous try/next/catch-next shape as `requireCapability`, not the async IIFE shape of `requireMarketplaceReviewerMw`, since the deployment-mode check inside it (`ctx.deploymentCapabilities.allowsCatalogImport`) is synchronous.

## Deviations from Plan

None — plan executed exactly as written. All 10 endpoints, gating, and route ordering match the plan's `<interfaces>` and `<action>` blocks precisely.

**Environment note (not a plan deviation):** This worktree had no `node_modules` installed (fresh git worktree checkout, dependencies not symlinked from the main repo by default). Created Windows directory junctions (`node_modules`, `apps/api/node_modules`) pointing at the main repo's already-installed `node_modules` to run `npm --prefix apps/api run build` for verification — no packages were installed or modified, this is a local environment fix only (gitignored, no repo changes), not a Rule 3 package-install deviation.

## Issues Encountered
None — all three `npm --prefix apps/api run build` verification runs exited 0 with no errors after resolving the pre-existing node_modules environment gap above.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- The full 10-endpoint marketplace HTTP surface (`submit`, `queue`, `published`, `approve`, `reject`, `revoke`, `export`, `import`, `sync-status`, `install`) is live, correctly gated, and correctly ordered — Plan 39-07's frontend client can now code directly against this contract.
- No blockers.

---
*Phase: 39-marketplace-publish-review-gate*
*Completed: 2026-07-27*

## Self-Check: PASSED

All 3 modified/created files verified present on disk; all 4 commit hashes (`71585dd`, `b77d570`, `3db6b96`, `f8c3566`) verified present in git log.
