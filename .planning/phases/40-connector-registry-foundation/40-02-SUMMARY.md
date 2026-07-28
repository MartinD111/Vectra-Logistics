---
phase: 40-connector-registry-foundation
plan: 02
subsystem: database
tags: [postgresql, typescript, zod, connector-registry, locking, outbox-pattern]

# Dependency graph
requires:
  - phase: 40-01
    provides: "connector_definitions/connections/connection_logs schema and connectors.types.ts TypeScript contracts"
provides:
  - "connectors.dto.ts: CreateConnectionSchema/ToggleConnectionSchema Zod request validation"
  - "connectorsRepository: tenant-scoped catalog reads, connection CRUD, claim-with-lock for health-check batches and refresh-race single-row claim, connection_logs read/write"
affects: [40-03, 40-04, 41-outlook-migration, 42-gmail-connector]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Single db.query() atomic conditional UPDATE (no separate SELECT) for single-row claim races, since db is a raw pg.Pool with no cross-call transaction"
    - "WITH ... FOR UPDATE SKIP LOCKED CTE + UPDATE in one statement for multi-row batch claims, mirroring event_outbox's claimDueEvents"

key-files:
  created:
    - apps/api/src/domains/connectors/dto/connectors.dto.ts
    - apps/api/src/domains/connectors/connectors.repository.ts
  modified: []

key-decisions:
  - "listCatalogForTenant uses row_to_json(c) AS connection_json instead of the plan's literal cd.*, c.* shape, to avoid ambiguous duplicate-column collisions (both connector_definitions and connections have id/created_at/updated_at) — row_to_json(c) yields SQL NULL on an unmatched LEFT JOIN row (composite NULL), which maps cleanly to connection: null in JS"

patterns-established:
  - "Tenant-scoped repository methods always take (tenantId, id, ...) and include tenant_id in the WHERE clause; the two catalog-read methods are the only intentional exception, matching connector_definitions having no tenant_id column"

requirements-completed: [CONN-01, CONN-02, CONN-03, CONN-04]

# Metrics
duration: 12min
completed: 2026-07-28
---

# Phase 40 Plan 02: Connector Registry Data-Access Layer Summary

**Zod DTOs for connection create/toggle plus a tenant-safe connectorsRepository with an outbox-style multi-row FOR UPDATE SKIP LOCKED health-check claim and a single atomic-UPDATE refresh-race claim**

## Performance

- **Duration:** ~12 min
- **Started:** 2026-07-28T15:24:19+02:00 (approx, first task commit)
- **Completed:** 2026-07-28T15:36:30+02:00
- **Tasks:** 3
- **Files modified:** 2 (both created)

## Accomplishments
- `connectors.dto.ts` with `CreateConnectionSchema`/`ToggleConnectionSchema`, neither accepting a `tenant_id`/`company_id` field
- `connectorsRepository` catalog reads (`listDefinitions`, `getDefinition`, `listCatalogForTenant`) and tenant-scoped connection CRUD (`getConnection`, `findConnectionByConnector`, `upsertConnection`, `setEnabled`, `setStatus`, `updateCredentials`, `disconnectConnection`), including the required `enabled = TRUE` reconnect fix in `upsertConnection`
- Claim-with-lock pair: `claimDueConnectionsForHealthCheck` (multi-row `FOR UPDATE SKIP LOCKED`, mirrors `outbox.ts::claimDueEvents` exactly) and `claimConnectionForRefresh` (single atomic conditional `UPDATE`, no separate `SELECT`, immune to `pg.Pool`'s per-call implicit-commit non-atomicity)
- Lock lifecycle (`completeHealthCheck`, `releaseLock`) and `connection_logs` persistence (`insertLog`, `listLogs`, `latestLog`)

## Task Commits

Each task was committed atomically:

1. **Task 1: dto/connectors.dto.ts request schemas** - `85920c0` (feat)
2. **Task 2: connectors.repository.ts — catalog reads + connection CRUD** - `e9dda3e` (feat)
3. **Task 3: connectors.repository.ts — claim-with-lock + connection_logs** - `b4291dc` (feat)

_No TDD tasks in this plan — data-access layer only, no `<behavior>` blocks._

## Files Created/Modified
- `apps/api/src/domains/connectors/dto/connectors.dto.ts` - `CreateConnectionSchema`/`ToggleConnectionSchema` Zod request validation, `CreateConnectionDto`/`ToggleConnectionDto` inferred types
- `apps/api/src/domains/connectors/connectors.repository.ts` - `ConnectorsRepository` class (singleton `connectorsRepository`): catalog reads, connection CRUD, claim-with-lock (batch + single-row), `connection_logs` read/write

## Decisions Made
- `listCatalogForTenant`'s LEFT JOIN uses `row_to_json(c) AS connection_json` rather than the plan's literal `cd.*, c.*` shape. Selecting both tables' columns unqualified would collide on `id`/`created_at`/`updated_at` (both tables have these columns), producing ambiguous/overwritten keys on the raw `pg` row object. `row_to_json(c)` nests the connection as one JSON column, which is `NULL` (not an all-null-fields object) when the LEFT JOIN finds no match — Postgres represents an unmatched joined table as a composite NULL, so `row_to_json(NULL::record)` is SQL NULL, and the JS side maps that directly to `connection: null`. This satisfies the plan's acceptance criteria (LEFT JOIN mapped into `{ definition, connection }` pairs, `connection: null` when no row) without introducing column-collision risk.
- Everything else followed the plan's literal SQL and method shapes as written.

## Deviations from Plan

None beyond the `row_to_json` query-shape adjustment documented above under Decisions Made (a Rule 1 correctness fix to avoid a column-name collision bug the plan's literal `cd.*, c.*` SQL would have introduced — not a behavior change, same acceptance criteria satisfied).

## Issues Encountered

None. `node_modules` and `typescript` were available in this worktree (unlike Plan 40-01's environment). Ran `tsc -p apps/api/tsconfig.json --noEmit --skipLibCheck` after each repository change; the only errors present are the pre-existing, unrelated `Cannot find module 'redis'` errors in `core/db/redis.ts` (same ones documented in 40-01's summary) — zero new errors attributable to `connectors.dto.ts` or `connectors.repository.ts`.

Verified acceptance criteria via grep:
- `tenant_id` occurrence count in the final repository file: 15 (criteria required ≥8 after Task 2, ≥12 after Task 3).
- `claimDueConnectionsForHealthCheck` contains the literal `FOR UPDATE SKIP LOCKED` string and issues exactly one `db.query()` call.
- `claimConnectionForRefresh` contains no `SELECT` or `FOR UPDATE SKIP LOCKED`, is a single `UPDATE ... WHERE id = $1 AND tenant_id = $2 AND (locked_at IS NULL OR locked_at < NOW() - INTERVAL '5 minutes') RETURNING *`, and has an explicit `rows.length === 0` → `null` return path.
- `disconnectConnection`'s `SET` clause does not include `enabled`; `upsertConnection`'s `DO UPDATE SET` clause includes `enabled = TRUE`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

`connectorsRepository` and `connectors.dto.ts` give Plan 40-03's `connectors.service.ts` a complete, tenant-safe, lock-safe data layer — no raw SQL will be needed in the service. The claim-with-lock pair (batch health-check sweep + single-row refresh guard) is ready for both the scheduled worker and the on-demand "test connection" flow. `connection_logs` primitives are ready for the service layer to call on every state-changing operation (CONN-04). No blockers.

---
*Phase: 40-connector-registry-foundation*
*Completed: 2026-07-28*

## Self-Check: PASSED

All created files verified present on disk (`apps/api/src/domains/connectors/dto/connectors.dto.ts`, `apps/api/src/domains/connectors/connectors.repository.ts`, this SUMMARY.md). All 4 commit hashes (`85920c0`, `e9dda3e`, `b4291dc`, `20a1f65`) confirmed present in `git log --oneline --all`.
