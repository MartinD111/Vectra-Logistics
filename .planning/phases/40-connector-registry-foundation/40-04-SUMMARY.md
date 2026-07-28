---
phase: 40-connector-registry-foundation
plan: 04
subsystem: api
tags: [express, zod, capability-gating, connector-registry, http-domain]

# Dependency graph
requires:
  - phase: 40-03
    provides: "connectorsService: listCatalog, getConnectionDetail, connect, disconnect, setEnabled, testConnection, getLogs"
provides:
  - "connectors.controller.ts: 7 thin asyncHandler-wrapped HTTP handlers delegating to connectorsService"
  - "connectors.routes.ts: Express Router with 3 open read endpoints and 4 integration.admin-gated write endpoints"
  - "connectors domain mounted at /api/v1/connectors in domains/index.ts"
affects: [40-06, 40-07, 41-outlook-migration, 42-gmail-connector]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Thin controller pattern: every handler is asyncHandler + requireRequestContext(req) + one connectorsService call + res.json/status, no business logic in the controller layer (matches actions.controller.ts)"
    - "Read/write split in routes: GET endpoints (catalog, connection detail, logs) have no capability gate; all 4 POST mutation endpoints (create/disconnect/toggle/test) require requireCapability('integration.admin'), reusing the existing capability from integrations.routes.ts rather than introducing a new one"

key-files:
  created:
    - apps/api/src/domains/connectors/connectors.controller.ts
    - apps/api/src/domains/connectors/connectors.routes.ts
  modified:
    - apps/api/src/domains/index.ts

key-decisions:
  - "No new CapabilityName value introduced — reused 'integration.admin', the same capability already gating /integrations/settings, per the plan's explicit instruction"
  - "Zod .safeParse() + AppError(400, issue message) inlined per-handler in createConnection/toggleConnection rather than extracted into a shared local validationMessage helper — only 2 call sites, extraction would add indirection without reducing duplication meaningfully"

requirements-completed: [CONN-01, CONN-02, CONN-03, CONN-04]

# Metrics
duration: 6min
completed: 2026-07-28
---

# Phase 40 Plan 04: Connector HTTP Domain (Controller, Routes, Mount) Summary

**Thin Express controller/router exposing connectorsService over HTTP at /api/v1/connectors, with 3 open read endpoints (catalog, connection detail, logs) and 4 integration.admin-gated write endpoints (connect, disconnect, toggle, test), mounted into domains/index.ts alongside every other domain**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-07-28T13:52:00Z
- **Completed:** 2026-07-28T13:58:00Z
- **Tasks:** 2
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments
- `connectors.controller.ts` — 7 thin `asyncHandler`-wrapped handlers (`listCatalog`, `getConnectionDetail`, `createConnection`, `disconnectConnection`, `toggleConnection`, `testConnection`, `listConnectionLogs`), each delegating directly to `connectorsService` with no business logic or repository access
- `connectors.routes.ts` — Express Router: `router.use(authenticateToken)` then 3 open GET routes and 4 `requireCapability('integration.admin')`-gated POST routes
- `apps/api/src/domains/index.ts` mounts the new domain: `router.use('/connectors', connectorsRouter)`, following the exact `actionsRouter`/`pluginsRouter` two-line-addition precedent

## Task Commits

Each task was committed atomically:

1. **Task 1: connectors.controller.ts** - `ea3e992` (feat)
2. **Task 2: connectors.routes.ts + domain mount** - `a1eab3f` (feat)

_No TDD tasks in this plan — HTTP wiring layer only, no `<behavior>` blocks._

## Files Created/Modified
- `apps/api/src/domains/connectors/connectors.controller.ts` - 7 handlers: `listCatalog`, `getConnectionDetail`, `createConnection`, `disconnectConnection`, `toggleConnection`, `testConnection`, `listConnectionLogs`
- `apps/api/src/domains/connectors/connectors.routes.ts` - Router wiring auth + capability gates; `export default router`
- `apps/api/src/domains/index.ts` - added `import connectorsRouter from './connectors/connectors.routes'` and `router.use('/connectors', connectorsRouter)`

## Decisions Made
- Followed the plan's literal handler bodies and route wiring exactly — no deviation from the specified `CreateConnectionSchema`/`ToggleConnectionSchema` validation idiom or route ordering.
- Kept the `.safeParse()` + `AppError(400, ...)` validation inline in each handler rather than extracting a shared local helper, since the plan explicitly left that as optional and only 2 handlers need it.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

**Environment limitation (not a code defect):** This worktree has no `node_modules` installed anywhere (checked worktree root and `apps/api`, same limitation noted in the 40-03 summary), so `tsc` could not be run to type-check this plan's changes directly. Verified type correctness by manual review against:
- `connectors.service.ts`'s exact method signatures (`listCatalog(ctx)`, `getConnectionDetail(ctx, id)`, `connect(ctx, connectorId)`, `disconnect(ctx, id)`, `setEnabled(ctx, id, enabled)`, `testConnection(ctx, id)`, `getLogs(ctx, id, limit)`) from Plan 40-03.
- `connectors.dto.ts`'s `CreateConnectionSchema`/`ToggleConnectionSchema` field shapes from Plan 40-03.
- `requireRequestContext`/`RequestWithContext` and `asyncHandler`/`AppError` signatures matched exactly against `actions.controller.ts`'s working usage of the same imports.
- `requireCapability`/`authenticateToken` signatures matched exactly against `actions.routes.ts`'s working usage.
- `CapabilityName` confirmed to already include `'integration.admin'` at `apps/api/src/core/capabilities/index.ts` line 18 — no new capability value added.

Also grep-verified every literal acceptance criterion: no `connectorsRepository` reference in the controller, 7 `asyncHandler(` wraps, exactly 4 `requireCapability('integration.admin')` matches in the routes file, `router.get('/', listCatalog)` present, and both the import line and mount line present in `domains/index.ts`.

Live `curl` verification against a running API server (per this plan's `<verification>` block) was not performed in this sandboxed worktree (no running server/DB, no installed dependencies) — this should be included in the phase's live-verification checklist alongside Plans 40-01/40-02/40-03's deferred runtime verification.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

The connector registry now has a complete HTTP surface at `/api/v1/connectors/*`: `GET /` (catalog), `GET /connections/:id` (detail), `GET /connections/:id/logs` (logs) open to any authenticated company user; `POST /connections` (connect), `POST /connections/:id/disconnect`, `POST /connections/:id/toggle`, `POST /connections/:id/test` all gated behind `integration.admin`. This is the only HTTP surface Plans 40-06/40-07 (frontend) need to call. No blockers for downstream plans. Live runtime/curl verification against a real running stack remains deferred to the phase's overall verification pass (consistent with 40-01/40-02/40-03).

---
*Phase: 40-connector-registry-foundation*
*Completed: 2026-07-28*

## Self-Check: PASSED

All created/modified files verified present on disk (`apps/api/src/domains/connectors/connectors.controller.ts`, `apps/api/src/domains/connectors/connectors.routes.ts`, `apps/api/src/domains/index.ts` modified, this SUMMARY.md). Both commit hashes (`ea3e992`, `a1eab3f`) confirmed present in `git log --oneline --all`.
