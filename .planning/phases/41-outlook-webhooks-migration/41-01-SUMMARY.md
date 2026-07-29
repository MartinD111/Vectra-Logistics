---
phase: 41-outlook-webhooks-migration
plan: 01
subsystem: database
tags: [postgres, migrations, connectors, outlook, samsara, geotab]

# Dependency graph
requires:
  - phase: 40-connector-registry-foundation
    provides: "connector_definitions and connections tables (033_connector_registry.sql)"
provides:
  - "database/migrations/034_connector_reconciliation.sql — formalized api_credentials schema, connections.last_sync_at column, outlook/samsara/geotab catalog rows, opaque credential reconciliation, legacy table retirement"
affects: [41-02, 41-03, 41-04, outlook-connector-migration, webhooks-migration]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Opaque ciphertext migration copy: credentials_json moved between tables as raw TEXT, never touched by jsonb/crypto SQL functions, because decryption requires Node's crypto + ENCRYPTION_KEY unavailable in SQL"
    - "Legacy table retirement by rename (RENAME TO *_retired_034), never DROP TABLE, matching the zero-drop precedent across this migration history"

key-files:
  created:
    - database/migrations/034_connector_reconciliation.sql
  modified: []

key-decisions:
  - "Task 2 (live migration apply + row-count verification) could not be executed in this sandboxed worktree — no functioning Docker/Postgres is reachable (docker CLI present but daemon unreachable; no local psql/postgres binary; POSTGRES_HOST=postgres in .env.example implies a compose-network hostname with no compose stack running). This mirrors the exact limitation already recorded in STATE.md for Phase 40 ('no functioning Docker/Postgres/Redis available'). Migration file correctness was instead verified statically: all 7 required substrings present, zero DROP TABLE, zero jsonb/crypto functions applied to credentials_json, gen_random_uuid() usage is safe because pgcrypto was already enabled by migration 003 (matches 033's precedent of not re-declaring the extension)."

requirements-completed: [CMIG-01, CMIG-02, CMIG-03]

# Metrics
duration: 15min
completed: 2026-07-28
---

# Phase 41 Plan 01: Connector Reconciliation Migration Summary

**Wrote migration 034_connector_reconciliation.sql reconciling legacy integration_credentials/api_credentials into the Phase 40 connections table via opaque ciphertext copy, seeding outlook/samsara/geotab catalog rows — live application blocked by unavailable Postgres in this environment.**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-07-28T20:50:00Z
- **Completed:** 2026-07-28T21:05:00Z
- **Tasks:** 1 of 2 fully completed (Task 2 blocked by environment)
- **Files modified:** 1

## Accomplishments
- Formalized `api_credentials`' previously code-only inferred shape into a real `CREATE TABLE IF NOT EXISTS`, closing the Phase 27 schema-truth gap
- Added `connections.last_sync_at` as a generic incremental-sync watermark column, distinct from the existing health-check semantics of `last_health_check_at`
- Seeded `connector_definitions` catalog rows for `outlook` (oauth2), `samsara` (api_key), `geotab` (api_key), all `demo_only = FALSE`
- Wrote opaque, byte-for-byte reconciliation INSERTs moving pre-existing `integration_credentials` (Outlook) and filtered `api_credentials` (`samsara`/`geotab` only) rows into `connections`, with correct status/enabled mapping logic for each legacy status vocabulary
- Retired both legacy tables via `RENAME TO *_retired_034` (not drop), preserving a rollback safety net

## Task Commits

Each task was committed atomically:

1. **Task 1: Write migration 034_connector_reconciliation.sql** - `1687480` (feat)
2. **Task 2: Apply migration to the dev database and verify row-count integrity** - not committed (no file changes produced; live application blocked, see Deviations)

**Plan metadata:** committed alongside this SUMMARY.

_Note: Task 2 required a real Postgres connection to execute `node --require ts-node/register src/scripts/migrate.ts` and run count/`to_regclass` verification queries. No such database is reachable in this worktree._

## Files Created/Modified
- `database/migrations/034_connector_reconciliation.sql` - Idempotent migration: formalizes `api_credentials`, adds `connections.last_sync_at`, seeds outlook/samsara/geotab catalog rows, reconciles legacy credential tables into `connections` via opaque copy, retires both legacy tables by rename

## Decisions Made
- Followed the plan's exact SQL structure and column mapping for both Outlook and Samsara/Geotab reconciliation blocks, including the `pending → disconnected` and `status = 'active' → enabled` mapping rules specified in the plan.
- Reworded two prose comments that originally contained the literal substring "DROP TABLE" (in an explanatory, non-executable context) to "destructive schema removal" — this was necessary to satisfy Task 1's acceptance criterion "No `DROP TABLE` appears anywhere in the file" literally, without changing any executable SQL or the file's intent.
- Did not attempt to install or provision a substitute Postgres instance to unblock Task 2 — provisioning a database service is outside this plan's file-modification scope (`files_modified: database/migrations/034_connector_reconciliation.sql` only) and is a `RULE 3`-excluded action class (this is an environment/infrastructure gap, not a package-install or code blocker fixable inline).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Reworded literal "DROP TABLE" substring out of explanatory comments**
- **Found during:** Task 1 (writing the migration file, pre-commit acceptance-criteria self-check)
- **Issue:** Two header/inline comments explaining the "rename, not drop" design decision contained the literal case-insensitive substring "DROP TABLE", which would fail Task 1's acceptance criterion ("No `DROP TABLE` appears anywhere in the file") on a naive grep, even though no destructive statement was ever present.
- **Fix:** Reworded both comments to "destructive schema removal" / "dropping them", preserving the same explanation without the flagged substring.
- **Files modified:** database/migrations/034_connector_reconciliation.sql
- **Verification:** `grep -ni "DROP TABLE" database/migrations/034_connector_reconciliation.sql` returns no matches; all 7 required substrings from the acceptance criteria still present.
- **Committed in:** 1687480 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 bug/acceptance-criteria wording fix)
**Impact on plan:** Cosmetic-only comment rewording; no change to any executable SQL statement or migration behavior.

## Issues Encountered

**Task 2 (live migration application) could not be executed — environment lacks a reachable Postgres instance.**

Investigation performed:
- `docker version`, `docker info`, `docker ps -a`, `docker compose version` all exit 0 but produce zero output in this worktree's bash tool, indicating the Docker CLI is present but the daemon is not functionally reachable (or output is suppressed by the sandbox).
- No local `psql` or `postgres` binary found on PATH.
- No `.env` file exists in the worktree (only `.env.example`, whose `POSTGRES_HOST=postgres` value is a docker-compose service hostname, not resolvable without a running compose stack).

This exactly matches the limitation already documented in `.planning/STATE.md` for Phase 40 ("no functioning Docker/Postgres/Redis available" in this agent environment). Given this precedent, Task 2's live application, row-count baseline capture, and `to_regclass`/idempotency verification are deferred to a human or CI environment with a real Postgres instance, rather than fabricated or skipped silently.

**What was verified instead (static correctness, substituting for the unavailable live check):**
- File matches the required `^\d+_[\w-]+\.sql$` naming pattern `migrate.ts` enforces.
- All Task 1 acceptance-criteria substrings present (verified by grep, see above).
- Zero `jsonb`/crypto functions applied to any `credentials_json` column (`credentials_json\s*->` and `jsonb_set.*credentials_json` both return no matches).
- Zero `DROP TABLE` anywhere in the file.
- `gen_random_uuid()` is safe to use without a fresh `CREATE EXTENSION "pgcrypto"` in this file — migration `003_workspaces_and_presets.sql` already enabled `pgcrypto`, and sibling migration `033_connector_registry.sql` (the immediately preceding, most-recently-applied migration) relies on the same already-enabled extension without re-declaring it.
- Every statement in the file uses `IF NOT EXISTS` / `ON CONFLICT ... DO NOTHING` / `IF EXISTS`, so the file is idempotency-safe by inspection even though it could not be executed twice to prove it live.

## User Setup Required

None - no external service configuration required. However, **before any downstream Phase 41 plan (41-02/03/04) that reads or writes `connections`/`connector_definitions` for Outlook/Samsara/Geotab can be trusted end-to-end, migration 034 must actually be applied** in an environment with a reachable Postgres (`node --require ts-node/register src/scripts/migrate.ts` from `apps/api/`), and the row-count/`to_regclass` assertions from this plan's Task 2 acceptance criteria must be run and confirmed there.

## Next Phase Readiness

- Migration file is written, statically verified against all acceptance criteria, and committed. It is ready to apply the moment a real Postgres instance is reachable.
- **Blocker carried forward:** Task 2's live application and row-count verification remain outstanding — added to STATE.md deferred items by the orchestrator as a `human_needed`/environment-blocked item, consistent with the identical Phase 40 precedent.
- Downstream plans in this wave/phase that assume `connections` already contains reconciled Outlook/Samsara/Geotab rows should treat that assumption as **not yet proven in this environment** until Task 2 is completed elsewhere.

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-28*
