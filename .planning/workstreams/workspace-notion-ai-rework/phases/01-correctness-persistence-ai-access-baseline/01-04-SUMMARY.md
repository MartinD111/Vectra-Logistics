---
phase: 01-correctness-persistence-ai-access-baseline
plan: 04
subsystem: api
tags: [tenant-isolation, project-pages, react-query, query-cache]

requires: []
provides:
  - Tenant- and project-safe parent relationships for project pages
  - Distinct project activity cache entries for each requested row limit
affects: [workspace-notion-canvas, project-activity]

tech-stack:
  added: []
  patterns:
    - Company-scoped parent lookup and project ownership check before page writes
    - Pure React Query key factory includes response-shaping arguments

key-files:
  created:
    - apps/api/src/domains/projects/projects.page-parent.test.ts
    - apps/workspaces/src/lib/hooks/projectActivityQueryKey.test.ts
  modified:
    - apps/api/src/domains/projects/projects.service.ts
    - apps/workspaces/src/lib/hooks/useProjects.ts

key-decisions:
  - Reuse the existing findPageForCompany lookup and keep rejected parent errors non-disclosing.
  - Preserve explicit-null unparenting and pass company/project scope through accepted writes.
  - Keep activity limit in both the cache key and listActivity request.

requirements-completed: [STAB-05]

duration: 22min
completed: 2026-10-07
---

# Phase 1 Plan 4: Tenant-Safe Parents and Activity Cache Summary

**Project pages reject foreign, cross-project, and self-parent relationships while activity queries distinguish their requested row limits.**

## Performance

- **Duration:** 22 min
- **Started:** 2026-10-07T21:12:00Z
- **Completed:** 2026-10-07T21:34:05Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments

- Validated non-null parent IDs with the existing company-scoped lookup and required the same project before create or update writes.
- Added regression coverage for inaccessible, cross-company, cross-project, and self-parent rejection; same-project parents and explicit-null unparenting remain valid. Accepted writes assert the expected company and project identifiers.
- Added a pure activity query-key factory and a regression test proving limits 20 and 100 produce different keys. The hook uses the same limit in its key and request and retains its company/project enablement guard.

## Task Commits

1. **Task 1: Enforce and test same-company same-project page parents** — `6acc788` (fix)
2. **Task 2: Make activity cache keys distinguish response limits** — `7c414a5` (TDD RED test), `18500d5` (GREEN implementation)

## Files Created/Modified

- `apps/api/src/domains/projects/projects.page-parent.test.ts` — parent ownership, rejection-before-write, and valid write regression tests.
- `apps/api/src/domains/projects/projects.service.ts` — parent validation before repository writes.
- `apps/workspaces/src/lib/hooks/projectActivityQueryKey.test.ts` — distinct-limit key regression test.
- `apps/workspaces/src/lib/hooks/useProjects.ts` — exported pure key factory used by the activity hook.

## Decisions Made

- Reused `projectsRepository.findPageForCompany`; no repository/schema changes were needed.
- Returned a non-disclosing 404 for inaccessible or out-of-project parents and retained 400 for self-parent updates.

## Deviations from Plan

None - plan executed as written. The API test script expands to the whole API suite, so the focused equivalent used Node's test runner directly with the two planned project test files.

## Issues Encountered

- The focused API run passed 17/17 tests. An existing project metrics test logged `ECONNREFUSED` while attempting a local PostgreSQL connection; the service catches that metrics error and the test still passes.
- The activity test intentionally failed before implementation with TS2339 for the missing key factory, then passed after the factory was added.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

STAB-05 has focused automated evidence. The phase orchestrator can combine this result with the remaining plan summaries and phase-level validation.

## Self-Check: PASSED

- Parent test assertions cover rejection before writes and scoped identifiers for accepted writes.
- Activity key test passes for limits 20 and 100.
- `npm run typecheck:web` passes across Workspaces, Marketplace, and CMR.

---
*Phase: 01-correctness-persistence-ai-access-baseline*
*Completed: 2026-10-07*
