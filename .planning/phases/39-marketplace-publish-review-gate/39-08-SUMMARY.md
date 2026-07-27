---
phase: 39-marketplace-publish-review-gate
plan: 08
subsystem: ui
tags: [react, nextjs, react-query, marketplace, plugin-registry]

# Dependency graph
requires:
  - phase: 39-marketplace-publish-review-gate
    provides: "Plan 39-07's useSubmitForReview/useAvailablePlugins/useInstallFromCatalog hooks, useSyncStatus hook, InstalledPlugin.pinned_version_status/revoked_reason fields, AvailablePlugin type"
provides:
  - "Submit for marketplace action + two-step confirm panel on draft-status non-builtin installs (D-05)"
  - "Status badge (draft/submitted/published/rejected/revoked) on every non-builtin install (MKT-01)"
  - "Revocation warning badge reusing the update-available visual slot, mutually exclusive with it (D-09)"
  - "Last-synced timestamp line for marketplace-origin installs (D-15)"
  - "'Available from other companies' install-from-catalog section with capability-grant confirm discipline (D-06/D-08)"
affects: [39-09, 39-10]

# Tech tracking
tech-stack:
  added: []
  patterns: ["Two-step amber confirm panel per action (submit/install), mirroring existing upgrade/grant-capabilities pattern exactly"]

key-files:
  created: []
  modified: [apps/workspaces/src/components/settings/InstalledPluginsCard.tsx]

key-decisions:
  - "Status badge excluded for builtin installs (always 'published', pure visual noise)"
  - "Revoked badge takes priority over update-available badge in the same visual slot — a revoked version is a permanent dead-end (D-11), so both signals simultaneously would be confusing"
  - "Catalog entries filtered client-side by publisher_company_id !== own company and not already in own installs list; authoritative enforcement remains server-side (409s) per the plan's threat model"

patterns-established:
  - "Confirm-panel state shape { <idField>: string; ...disclosure fields } mirrored exactly for submit and install-from-catalog flows, matching the pre-existing upgrade/grant shape"

requirements-completed: [MKT-01, MKT-03, MKT-04, MKT-05]

# Metrics
duration: 5min
completed: 2026-07-27
---

# Phase 39 Plan 08: Installed Plugins Card marketplace lifecycle UI Summary

**Extended InstalledPluginsCard.tsx with submit-for-review, status/revocation badges, last-synced timestamp, and a cross-company install-from-catalog section — the full publish/review/install lifecycle UI on one existing settings surface, zero new pages.**

## Performance

- **Duration:** ~5 min (commit span 11:33:01 - 11:37:10 local)
- **Started:** 2026-07-27T09:33:00Z (approx, first commit)
- **Completed:** 2026-07-27T09:37:19Z
- **Tasks:** 3
- **Files modified:** 1

## Accomplishments
- "Submit for marketplace" action with two-step amber confirm panel, gated to draft-status non-builtin installs only
- STATUS_TONE badge covering all 5 lifecycle states (draft/submitted/published/rejected/revoked)
- Revocation badge reusing the exact "update available" visual slot, mutually exclusive with it, carrying the reviewer's reason
- Muted "Synced {date}" line for marketplace-origin installs, silently absent when null
- "Available from other companies" section: cross-company approved+published plugins not yet installed, gated behind the same capability-disclosure confirm panel as every other install path

## Task Commits

Each task was committed atomically:

1. **Task 1: Submit action + confirm panel + status badge** - `b7110ed` (feat)
2. **Task 2: Revocation badge + last-synced timestamp** - `fd2dcf8` (feat)
3. **Task 3: "Available from other companies" install-from-catalog section (D-06)** - `8b1f2f0` (feat)

_No separate plan-metadata commit — orchestrator handles STATE.md/ROADMAP.md updates centrally after the wave completes (worktree mode)._

## Files Created/Modified
- `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` - Extended with submit action, status/revocation badges, last-synced line, and the install-from-catalog section, per UI-SPEC.md's locked copy/color contract

## Decisions Made
- Reused the file's own established `manifest.durableAction ? [manifest.durableAction.kind] : []` derivation pattern (from `onGrantClick`) for both the submit and install-from-catalog confirm panels' action disclosure, rather than inventing a new derivation
- `STATUS_TONE` uses exactly the 5 light-mode tone classes specified in the plan's interfaces block (no dark-mode variants were specified for this particular tone map, unlike `ORIGIN_TONE`) — followed the plan's exact literal values rather than inferring dark variants
- Catalog-entry install button styled with the neutral slate/gray "secondary action" treatment (matching the existing Upgrade button's style) rather than the primary-600 accent, since UI-SPEC.md reserves primary-600/500 specifically for "Confirm and submit"/"Confirm and install" among this task's new elements

## Deviations from Plan

None - plan executed exactly as written. All three tasks' `<action>` blocks were followed verbatim, including exact copy strings, class names, handler shapes, and filtering logic.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- InstalledPluginsCard.tsx now fully covers the publish → review-pending → published/rejected/revoked lifecycle for a publishing company, plus cross-company plugin discovery/install
- `npm --prefix apps/workspaces run build` exits 0 after every task
- Manual visual verification against UI-SPEC.md's color/copy/spacing contract deferred to Plan 39-10's end-to-end checkpoint (per this plan's `<verification>` section)
- No blockers for sibling plan 39-09 (separate file, no overlap) or downstream 39-10 end-to-end checkpoint

---
*Phase: 39-marketplace-publish-review-gate*
*Completed: 2026-07-27*

## Self-Check: PASSED

- FOUND: apps/workspaces/src/components/settings/InstalledPluginsCard.tsx
- FOUND: .planning/phases/39-marketplace-publish-review-gate/39-08-SUMMARY.md
- FOUND: b7110ed, fd2dcf8, 8b1f2f0, 02ccf91
