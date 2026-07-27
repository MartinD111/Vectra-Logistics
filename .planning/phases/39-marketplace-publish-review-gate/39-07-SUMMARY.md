---
phase: 39-marketplace-publish-review-gate
plan: 07
subsystem: api-client
tags: [react-query, typescript, plugins, marketplace, frontend-client]

# Dependency graph
requires:
  - phase: 39-06
    provides: "Backend UI-facing marketplace endpoints (submit, queue, published, approve, reject, revoke, sync-status, install-from-catalog) and PluginInstallDetail/PluginVersionRow/ReviewQueueItem wire shapes"
provides:
  - "plugins.api.ts extended with 8 marketplace methods and 3 new exported types (PluginReviewStatus, PluginVersionSummary, ReviewQueueItem)"
  - "InstalledPlugin carries pinned_version_status/revoked_reason; AvailablePlugin carries id/publisher_company_id"
  - "usePluginInstalls.ts gains useSubmitForReview/useAvailablePlugins/useInstallFromCatalog"
  - "New usePluginReview.ts with useReviewQueue/usePublishedCatalog/useApproveVersion/useRejectVersion/useRevokeVersion/useSyncStatus"
affects: [39-08, 39-09]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Thin apiFetch<T>() wrapper methods added directly to the existing pluginsApi object literal, no class/try-catch, matching actions.api.ts convention"
    - "Reviewer-facing hooks gate on `!!user` (cross-tenant allow-list eligibility), not `!!user?.company_id` (tenant membership) — deliberately different enabled guard from installer-facing hooks"

key-files:
  created:
    - apps/workspaces/src/lib/hooks/usePluginReview.ts
  modified:
    - apps/workspaces/src/lib/api/plugins.api.ts
    - apps/workspaces/src/lib/hooks/usePluginInstalls.ts

key-decisions:
  - "installFromCatalog resolves strictly by versionId (catalog row id), never plugin_id+version, matching backend's collision-safe getVersionById() path (D-06)"
  - "useApproveVersion invalidates both reviewQueueKey and publishedCatalogKey since approval moves a row out of the queue and into the published catalog"
  - "useRevokeVersion invalidates only publishedCatalogKey, not the installs key — the revoked plugin's install badge belongs to a different company's session than the reviewer's"

patterns-established:
  - "Reviewer-facing React Query hooks (useReviewQueue/usePublishedCatalog) use 15s staleTime vs 30s for installer-facing hooks, reflecting active-review-workflow freshness needs"

requirements-completed: [MKT-01, MKT-03, MKT-04, MKT-05]

# Metrics
duration: 12min
completed: 2026-07-27
---

# Phase 39 Plan 07: Marketplace Frontend API Client & Hooks Summary

**Extended `plugins.api.ts` with 8 typed marketplace methods (submit/queue/published/approve/reject/revoke/sync-status/install-from-catalog) and added 9 React Query hooks across `usePluginInstalls.ts` and new `usePluginReview.ts`, establishing the exact contracts Plan 39-08/39-09 consume.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-07-27T09:11:00Z
- **Completed:** 2026-07-27T09:23:00Z
- **Tasks:** 2 completed
- **Files modified:** 3 (1 created, 2 modified)

## Accomplishments
- `plugins.api.ts` now exposes every UI-facing marketplace endpoint (`submitForReview`, `listReviewQueue`, `listPublishedCatalog`, `approveVersion`, `rejectVersion`, `revokeVersion`, `getSyncStatus`, `installFromCatalog`), each correctly typed against Plan 39-06's response envelopes.
- `InstalledPlugin` and the internal `RawInstallDetail` both carry `pinned_version_status`/`revoked_reason`, flattened through `flattenInstallDetail()` — Plan 39-08's status/revocation badges need no second network request.
- `AvailablePlugin` carries `id`/`publisher_company_id`, resolving D-06's ambiguity concern (never `plugin_id`+`version` for install-from-catalog resolution).
- `usePluginReview.ts` created with all 6 reviewer-facing hooks (`useReviewQueue`, `usePublishedCatalog`, `useApproveVersion`, `useRejectVersion`, `useRevokeVersion`, `useSyncStatus`), each with the query-key invalidation behavior Plan 39-09's review queue UI depends on.
- `usePluginInstalls.ts` gained `useSubmitForReview`, `useAvailablePlugins`, and `useInstallFromCatalog` — the last two forming D-06's complete read/write path for "Available from other companies."

## Task Commits

Each task was committed atomically:

1. **Task 1: Extend plugins.api.ts** - `9e358c5` (feat)
2. **Task 2: Add useSubmitForReview/useAvailablePlugins/useInstallFromCatalog + new usePluginReview.ts hooks** - `d135b5f` (feat)

**Plan metadata:** committed as part of this SUMMARY commit (worktree mode — orchestrator handles STATE.md/ROADMAP.md updates after merge)

## Files Created/Modified
- `apps/workspaces/src/lib/api/plugins.api.ts` - Added `PluginReviewStatus`/`PluginVersionSummary`/`ReviewQueueItem` types; extended `InstalledPlugin`/`AvailablePlugin`/`RawInstallDetail`; added 8 methods to `pluginsApi`
- `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` - Added `useSubmitForReview`, `useAvailablePlugins`, `useInstallFromCatalog`; added `availableQk` query key constant
- `apps/workspaces/src/lib/hooks/usePluginReview.ts` - New file: `useReviewQueue`, `usePublishedCatalog`, `useApproveVersion`, `useRejectVersion`, `useRevokeVersion`, `useSyncStatus`

## Decisions Made
None beyond what the plan specified — plan executed as written, including all inline rationale comments for the D-06 catalog-row-id resolution and the asymmetric invalidation rules (approve invalidates both queue+published; reject invalidates only queue; revoke invalidates only published, not installs).

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 39-08 (`InstalledPluginsCard.tsx`) can consume `useSubmitForReview`, `useAvailablePlugins`, `useInstallFromCatalog`, and the extended `InstalledPlugin`/`AvailablePlugin` types with no further backend exploration.
- Plan 39-09 (`MarketplaceReviewQueue.tsx`) can consume all 6 `usePluginReview.ts` hooks exactly as specified, for both its pending-review and revoke-target sections.
- `npm --prefix apps/workspaces run build` verified passing after both tasks.
- No blockers identified for Wave 6.

---
*Phase: 39-marketplace-publish-review-gate*
*Completed: 2026-07-27*

## Self-Check: PASSED

All created/modified files verified present on disk; all 3 task/summary commits (9e358c5, d135b5f, 5982b57) verified present in git log.
