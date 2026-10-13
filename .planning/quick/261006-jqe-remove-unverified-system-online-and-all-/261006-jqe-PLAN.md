---
id: 261006-jqe
status: complete
date: 2026-10-06
---

# Remove unverified dashboard and project status claims

## Goal

Show dashboard health only when its summary query confirms it; never imply the system is online or all clear without evidence.

## Evidence

- The dashboard renders a static pulsing “System Online” badge and “Live overview of your operations” without a health-check source.
- It currently uses only `data` and `isLoading` from `useDashboardSummary`; absent data becomes an empty roadblocks list.
- `RoadblocksBanner` treats every empty list as a confirmed all-clear and has no loading/error/retry state.
- The same banner is also used on the project detail overview, where its dashboard summary query likewise omits loading/error/retry state.
- Preserve the existing `workspace-dashboard` class change and all unrelated working-tree edits.

## Scope and tasks

1. In the Command Center route, replace unsupported live/online claims with neutral header copy and remove the static online badge.
2. Pass confirmed loading, error/success, and retry state to `RoadblocksBanner` from both the Command Center and project detail overview routes. Keep the hook/API contract unchanged unless inspection shows it hides required query state.
3. Render distinct loading and retryable unavailable/error states. Render “All clear” only after a successful summary response with zero roadblocks; render populated roadblocks as today.
4. Add focused component coverage for loading, unavailable/error with retry affordance, successful empty, and successful populated states.

## Verification

- Run the focused `RoadblocksBanner` tests with `node scripts/test-web.mjs <focused-test-file>`.
- Run the Workspaces TypeScript check.
- Read-only browser check of `/dashboard` and a project overview: neutral Command Center header; all-clear only when the summary succeeds empty; loading/unavailable states do not claim all-clear; retry remains available on failure.
- Run scoped `git diff --check` and inspect only the two routes, banner, test, and plan changes. Preserve the Command Center route’s existing `workspace-dashboard` class and all unrelated edits.

## Constraints

- Do not change APIs, schemas, or operational records.
- Do not stage or commit; a user-staged database migration already exists. Keep implementation changes scoped to this task.

## Completion

- Removed the static Command Center “System Online” indicator and replaced “Live overview” with neutral wording, preserving the pre-existing `workspace-dashboard` class.
- Both Command Center and project overview now pass query loading/error/success state into `RoadblocksBanner`. It only shows “All clear” after successful empty results; loading and errors are distinct, and errors offer Retry.
- Verification passed: focused RoadblocksBanner tests (4), Workspaces TypeScript check, scoped `git diff --check`, and live browser review of `/dashboard` and the Toyota project overview.
- No operational records were changed. No files were staged or committed; the user-staged migration remains untouched.
