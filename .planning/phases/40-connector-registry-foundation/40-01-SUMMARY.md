---
phase: 40-connector-registry-foundation
plan: 01
subsystem: database
tags: [postgresql, typescript, encryption, connector-registry, secretbox]

# Dependency graph
requires:
  - phase: 35-action-capability-foundation
    provides: "ACTION_KINDS fixed vocabulary already reserving 'action.connector.invoke'; capability grant model precedent"
  - phase: 37-backend-plugin-registry-install
    provides: "granted_action_kinds per-install grant array precedent (plugin_installs)"
provides:
  - "connector_definitions catalog table + permanent seeded Test Connector row"
  - "connections per-tenant table with encrypted credentials, claim-with-lock health-check columns, granted_action_kinds"
  - "connection_logs run/attempt log table reusing workflow_runs shape"
  - "connectors.types.ts TypeScript contracts matching schema 1:1"
  - "EncryptedEnvelope key_id/key_version reservation (Pitfall 8), additive to existing encryptSecret/decryptSecret callers"
affects: [40-02, 40-03, 40-04, 41-outlook-migration, 42-gmail-connector]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "connector_definitions (catalog) + connections (per-tenant instance) + connection_logs (run/attempt log) three-table shape for any future connector-style integration"
    - "claim-with-lock scheduling columns (next_health_check_at/locked_at/locked_by) mirroring event_outbox, with a partial index scoped to enabled connections"
    - "key_id/key_version reserved as optional/additive envelope fields ahead of any real key-rotation implementation"

key-files:
  created:
    - database/migrations/033_connector_registry.sql
    - apps/api/src/domains/connectors/connectors.types.ts
  modified:
    - apps/api/src/core/crypto/secretBox.ts

key-decisions:
  - "key_id/key_version live inside the credentials_json JSON envelope, not as separate SQL columns — no new migration column needed for Pitfall 8"
  - "connections uniqueness is (tenant_id, connector_id) — one connection per connector per tenant, not a free-form multi-instance model"
  - "connections_health_due_idx is a partial index WHERE enabled = true, so a disabled connection's health check is structurally excluded from the claim query rather than filtered in application code"

patterns-established:
  - "Three-table connector shape (definitions/connections/logs) that Plan 40-02 (repository/claim-lock queries) and Plan 40-03 (service/controller) build directly on top of"

requirements-completed: [CONN-01, CONN-06]

# Metrics
duration: 6min
completed: 2026-07-28
---

# Phase 40 Plan 01: Connector Registry Foundation Summary

**Generic connector_definitions/connections/connection_logs schema, matching connectors.types.ts TypeScript contracts, and secretBox's EncryptedEnvelope extended with optional key_id/key_version fields**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-07-28T15:02:00+02:00 (approx, first task commit 15:03:25)
- **Completed:** 2026-07-28T15:05:23+02:00
- **Tasks:** 3
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments
- Idempotent migration `033_connector_registry.sql` creating `connector_definitions`, `connections`, `connection_logs` with claim-with-lock health-check columns and a permanent seeded Test Connector row (D-01/D-02)
- `connectors.types.ts` exporting all 10 required type/interface contracts, field names matching the migration's columns 1:1
- `EncryptedEnvelope` extended with optional `key_id`/`key_version` (Pitfall 8), `encryptSecret` given optional defaulted params, zero breakage to `outlook.repository.ts`'s existing call site

## Task Commits

Each task was committed atomically:

1. **Task 1: Migration — connector_definitions, connections, connection_logs** - `78a6ef1` (feat)
2. **Task 2: connectors.types.ts contracts** - `856494c` (feat)
3. **Task 3: Reserve key_id/key_version on EncryptedEnvelope** - `d3663ca` (feat)

_No TDD tasks in this plan — schema/types/utility-extension work only._

## Files Created/Modified
- `database/migrations/033_connector_registry.sql` - connector_definitions catalog, connections per-tenant table (claim-lock health-check columns, granted_action_kinds), connection_logs run/attempt table, seeded Test Connector row
- `apps/api/src/domains/connectors/connectors.types.ts` - ConnectorDefinitionRow, ConnectionRow, ConnectionCredentials, ConnectionLogRow, ConnectorCatalogEntry, ConnectionDetail, plus 4 string-literal union types
- `apps/api/src/core/crypto/secretBox.ts` - EncryptedEnvelope gains optional key_id/key_version; encryptSecret accepts optional keyId/keyVersion params with defaults

## Decisions Made
- Followed CONTEXT.md's Claude's Discretion note literally: `key_id`/`key_version` live inside the `credentials_json` JSON envelope's shape (via `secretBox.ts`), not as a new SQL column — no migration change needed beyond the envelope itself.
- `connections_tenant_connector_uniq UNIQUE (tenant_id, connector_id)` chosen as the exact uniqueness shape specified in the plan (one connection per connector per tenant).
- `connections_health_due_idx` scoped `WHERE enabled = true` so a disabled connection is structurally excluded from the health-check claim query (supports D-09's "toggle off pauses background health check" requirement at the index level, ready for Plan 40-02's claim query).

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

**Environment limitation (not a code defect):** This worktree has no `node_modules` installed anywhere in the repo (checked worktree root and `apps/api`), so a full `apps/api` build (`tsc -p tsconfig.json`) fails only on a pre-existing, unrelated error (`Cannot find module 'redis'` in `core/db/redis.ts`) that has nothing to do with this plan's files. Verified this plan's changes are type-correct by:
- Compiling `connectors.types.ts` in isolation with `tsc --noEmit --strict` (no imports, no errors).
- Running `tsc --noEmit -p tsconfig.json --skipLibCheck` against the whole `apps/api` project and confirming the only errors are the pre-existing `redis` module-resolution errors, filtered out — zero new errors attributable to `connectors.types.ts` or `secretBox.ts`.
- `grep`-verifying every acceptance criterion literally (table counts, CHECK constraints, exported symbol names, unchanged call site in `outlook.repository.ts`).

Live `psql`/migration-runner apply of `033_connector_registry.sql` against a real Postgres instance was not performed in this execution (no `psql` binary and no running DB in this sandboxed worktree) — the SQL was manually reviewed against the exact table/index/constraint conventions of `030_actions.sql`, `031_plugins.sql`, and `026_event_outbox.sql`, and every statement uses `IF NOT EXISTS`/`ON CONFLICT DO NOTHING` for idempotency. This should be included in the phase's live-verification checklist alongside the other Phase 40 plans' worker/service integration.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Schema and type contracts are locked for all downstream Phase 40 plans (repository/claim-lock queries, service/OAuth2 demo flow, controller/routes, worker, UI). `connections.granted_action_kinds` and `connector_definitions.declared_action_kinds` are ready for CONN-06's `action.connector.invoke` handler wiring. No blockers.

---
*Phase: 40-connector-registry-foundation*
*Completed: 2026-07-28*

## Self-Check: PASSED

All created files verified present on disk (`database/migrations/033_connector_registry.sql`, `apps/api/src/domains/connectors/connectors.types.ts`, `apps/api/src/core/crypto/secretBox.ts`, this SUMMARY.md). All 4 commit hashes (`78a6ef1`, `856494c`, `d3663ca`, `8af975d`) confirmed present in `git log --oneline --all`.
