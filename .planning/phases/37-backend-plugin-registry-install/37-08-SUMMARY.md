---
phase: 37-backend-plugin-registry-install
plan: 08
subsystem: ui
tags: [react-query, nextjs, settings, plugins, capability-confirmation]

# Dependency graph
requires:
  - phase: 37-backend-plugin-registry-install (plan 06)
    provides: plugins.api.ts typed client (listInstalls/install/upgrade/uninstall) and InstalledPlugin shape
provides:
  - usePluginInstalls.ts React Query hooks (useListInstalls, useInstallPlugin, useUpgradePluginInstall, useUninstallPluginInstall)
  - InstalledPluginsCard.tsx admin-only settings card (origin badge, update-available badge, blocked uninstall, re-confirm upgrade)
  - InstalledPluginsCard mounted in settings/page.tsx after AiProviderCard
affects: [37-04, 37-05, 38, 39]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Shared React Query key ['plugins','installs'] invalidated by all 4 mutations, mirroring useAi.ts's qk convention"
    - "Local per-component tone map (ORIGIN_TONE) instead of a shared constants module, mirroring DynamicBlockView's BADGE_TONE"
    - "Two-step optimistic-then-confirm upgrade flow: first upgrade call never sends confirmed_action_kinds; only a backend re-confirm signal (message matching /re-confirm/i) surfaces the declared action set and requires an explicit second confirmed call"

key-files:
  created:
    - apps/workspaces/src/lib/hooks/usePluginInstalls.ts
    - apps/workspaces/src/components/settings/InstalledPluginsCard.tsx
  modified:
    - apps/workspaces/src/app/settings/page.tsx

key-decisions:
  - "Re-used ApiError from @vectra/api-client directly (rather than duck-typing on error.message) to read the backend's exact D-08/D-04 error text verbatim"
  - "Declared action-set list shown in the re-confirm panel is read from the install's own manifest.durableAction (not invented client-side or parsed out of the error string), satisfying T-37-21's mitigation"

requirements-completed: [PLG-03, PLG-04, PLG-05]

# Metrics
duration: ~15min
completed: 2026-07-24
---

# Phase 37 Plan 08: Installed Plugins Settings UI Summary

**Admin-only "Installed Plugins" settings card wired to 4 new React Query hooks — shows origin/version/update-available state per install, blocks uninstall with the backend's exact in-use message, and requires an explicit re-confirmation step (never a client-guessed capability list) before any changed-action-set upgrade lands.**

## Performance

- **Duration:** ~15 min
- **Tasks:** 2 completed
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments
- `usePluginInstalls.ts` wraps `pluginsApi` in 4 React Query hooks sharing one invalidated query key, mirroring `useAi.ts`'s established conventions exactly (including the `enabled: !!user?.company_id` gate)
- `InstalledPluginsCard.tsx` gives an admin full visibility into every installed plugin (builtin/company/ai/marketplace) with an origin badge, pinned version, and a non-intrusive "update available" badge (D-07)
- Uninstall renders the backend's exact `AppError` in-use message inline per row, never a generic failure string (D-08)
- Upgrade never sends a client-fabricated `confirmed_action_kinds`; the first attempt is unconfirmed, and only a backend re-confirm signal surfaces the declared action set (read from the install's own manifest) for explicit user confirmation before any grant change is sent (D-04, T-37-21 mitigation)
- Card mounted in `settings/page.tsx` immediately after `AiProviderCard`, matching the page's existing card-stacking convention

## Task Commits

Each task was committed atomically:

1. **Task 1: usePluginInstalls.ts React Query hooks** - `d7ab17a` (feat)
2. **Task 2: InstalledPluginsCard.tsx + mount in settings/page.tsx** - `7cf5711` (feat)

## Files Created/Modified
- `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` - 4 React Query hooks wrapping `pluginsApi` (list/install/upgrade/uninstall), one shared invalidated query key
- `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` - admin-only settings card: install list, origin/version/update badges, blocked uninstall, re-confirm upgrade flow
- `apps/workspaces/src/app/settings/page.tsx` - imports and mounts `<InstalledPluginsCard />` after `<AiProviderCard />`

## Decisions Made
- Used `ApiError` from `@vectra/api-client` (already exported from the package's public `index.ts`) to read `.message` off caught mutation errors directly, rather than duck-typing on `Error`.
- The re-confirm panel's declared action-kind list is sourced from the install's own `manifest.durableAction.kind` (the data already present client-side for that install), not parsed out of the error string or guessed — keeping the "never fabricate a capability list" invariant intact even though the backend's Plan 37-04 upgrade endpoint contract wasn't available in this worktree to verify verbatim against (see Issues Encountered).

## Deviations from Plan

None - plan executed exactly as written. The plan's own text explicitly allowed substituting an equally valid alternative flow for the upgrade re-confirmation UX as long as the net behavior held; the two-step optimistic-then-confirm flow as specified was implemented as-is.

## Issues Encountered

Plans 37-04 (upgrade/uninstall service logic with the exact `AppError` message text) and 37-05 (controller/routes/capability gate) are sibling wave-3 plans executing in parallel worktrees and were not present in this worktree at execution time — `apps/api/src/domains/plugins/plugins.service.ts` does not exist here yet. This plan's own `<interfaces>` section anticipated exactly this: it documents that a 409/400 surfaces as `error.message` on an `ApiError` instance without needing the literal backend string. The component reads `.message` verbatim (grep-verified, no hardcoded fallback text used for the actual error path) and detects the re-confirm case via `/re-confirm/i` against that live message, so no assumption about the backend plan's exact wording is baked in beyond what the interface contract already specified. This is expected to compose correctly once merged with 37-04/37-05 in the wave's integration commit; no manual follow-up required, but flagging for the orchestrator's post-wave verification pass.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- `usePluginInstalls.ts` hooks are ready for reuse by a future plugin-authoring/marketplace-browse UI (Plans 38/39)
- `InstalledPluginsCard` currently renders with no installs loaded until 37-04/37-05's backend routes land in the merged main branch — verified via build only, not a live install list (no backend routes available in this isolated worktree); flagged as `human_needed` follow-up for the wave's live-checkpoint pass, consistent with this plan's own `<verification>` section deferring manual UAT to Plan 37-05's live checkpoint scope
- No blockers for downstream plans

---
*Phase: 37-backend-plugin-registry-install*
*Completed: 2026-07-24*

## Self-Check: PASSED

- FOUND: apps/workspaces/src/lib/hooks/usePluginInstalls.ts
- FOUND: apps/workspaces/src/components/settings/InstalledPluginsCard.tsx
- FOUND commit: d7ab17a
- FOUND commit: 7cf5711
