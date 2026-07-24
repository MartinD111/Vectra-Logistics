---
phase: 37-backend-plugin-registry-install
plan: 04
subsystem: plugins
tags: [plugin-registry, install, grant-confirmation, transaction-safety]
dependency-graph:
  requires: ["37-01 (dto/migrations)", "37-02 (plugins.repository.ts transactional-client methods)"]
  provides: ["plugins.service.ts::install/upgrade/uninstall/listInstalls/listAvailable/listVersions"]
  affects: ["37-05 (plugins.controller.ts will call this service)", "37-08 (frontend install/upgrade/uninstall flows)"]
tech-stack:
  added: []
  patterns:
    - "Server-side re-derivation of a client-supplied confirmation set (never trust the client list as authoritative)"
    - "Single BEGIN/COMMIT/ROLLBACK transaction with the SAME PoolClient passed as the first argument into every mutating repository call, mirroring actions.service.ts::invoke"
key-files:
  created:
    - apps/api/src/domains/plugins/plugins.service.ts
    - apps/api/src/domains/plugins/plugins.service.test.ts
  modified: []
decisions:
  - "normalizeActionSet()/actionSetsEqual() compare sorted deduped arrays element-by-element, never JSON.stringify on unsorted arrays (RESEARCH.md Pitfall 4)"
  - "upgrade()'s re-confirmation check runs BEFORE the transaction opens when the action set changed, so a rejected re-confirmation makes zero writes rather than a partial grant-only write"
  - "uninstall()'s 404 pre-check (findInstallById) runs before db.connect(), so a missing install never opens a wasted transaction"
metrics:
  duration: "~45 minutes"
  completed: 2026-07-24
---

# Phase 37 Plan 04: plugins.service.ts install/upgrade/uninstall/list Summary

Implemented `plugins.service.ts`, the business-logic orchestration layer for the plugin registry's install/upgrade/uninstall/list flows, following `actions.service.ts`'s capability-check → tenant/user extraction → Zod-parse → repository-orchestration pattern and its exact `BEGIN/COMMIT/ROLLBACK` transactional idiom, with every mutating repository call in a transaction receiving the SAME `PoolClient` as its first argument.

## What Was Built

- `install()`: independently re-derives the target version's true `declared_action_kinds` from the stored `plugin_versions` row and rejects (400) any client-supplied `confirmed_action_kinds` that doesn't structurally match after normalization (sort + dedupe) — the client's list is never trusted as authoritative (Pitfall 4, T-37-10). On a match, `insertInstall` and `replaceInstallGrants` both run against the same `PoolClient` inside one transaction (T-37-13); an `ON CONFLICT` no-op from `insertInstall` (already installed) surfaces as 409 without ever calling `replaceInstallGrants`.
- `upgrade()`: compares the current install's `confirmed_action_kinds` against the target version's `declared_action_kinds` (both normalized). When unchanged, the version updates without touching grants at all. When changed, the caller must supply a `confirmed_action_kinds` that exactly matches the new declared set — checked BEFORE any transaction opens, so a missing/mismatched re-confirmation makes zero writes (not a partial grant-only write), satisfying D-04's "blocked until re-confirmed, zero silent carry-over."
- `uninstall()`: pre-checks the install exists (404 fast-path, no wasted `db.connect()`), then runs `countProgramsUsingPlugin` and `deleteInstall` against the SAME `PoolClient` inside one transaction — genuinely closing the check-then-act race under normal concurrency (T-37-11). A nonzero in-use count rolls back and rejects 409 with the exact count in the message.
- `listInstalls()`: calls `ensureBuiltinInstalls(tenantId)` before reading, self-healing a tenant's builtin plugin installs on first read.
- `listAvailable()`/`listVersions()`: capability-gated on `program.build`, delegate directly to the repository's read methods.

## Deviations from Plan

None — plan executed exactly as written, including the TDD RED/GREEN sequence per task (test commit before feat commit for both Task 1 and Task 2).

## TDD Gate Compliance

Both tasks (`tdd="true"`) followed the RED → GREEN sequence:
- Task 1: `8d5360b` (test, 8 failing tests against a stub service) → `88c7337` (feat, install/upgrade implemented, all 8 pass)
- Task 2: `15badd5` (test, 5 additional failing tests against remaining stub methods) → `1b7a920` (feat, uninstall/list implemented, all 13 pass)

## Verification

- `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` — 13/13 pass, including the same-client reference-equality assertions (install's insertInstall+replaceInstallGrants; upgrade's updateInstallVersion+replaceInstallGrants; uninstall's countProgramsUsingPlugin+deleteInstall all receive the identical mocked `PoolClient`).
- Full `apps/api` suite (268 tests, run via `node --require ts-node/register --test $(find src -name "*.test.ts")` with `NODE_PATH` pointed at the main checkout's `apps/api/node_modules` — this worktree has no local `node_modules`): 251 pass, 17 pre-existing failures, zero of which are in the plugins domain. The 17 failures are: `folders` domain integration tests requiring a live Postgres connection (SASL auth error — no DB available in this environment), `server.cors.test.ts`/`server.health.test.ts`/`authRoutes.ratelimit.test.ts` (require a running server/live DB), and `server.trustproxy*.test.ts` (fail on a pre-existing `Cannot find module 'redis'` TS type-declaration gap specific to this worktree's `node_modules`, unrelated to any code in this plan).
- `tsc --noEmit` shows zero errors attributable to `plugins.service.ts` or `plugins.service.test.ts` (grep for "plugins" against the full tsc output returns nothing); the only tsc errors in the full run are the same pre-existing `redis` type-declaration gap noted above.
- Grep-verified acceptance criteria: `insertInstall(client,` and `countProgramsUsingPlugin(client,` both appear (never the object-literal-first form); `actionSetsEqual` (not `JSON.stringify`) gates every declared/confirmed comparison.

## Known Stubs

None.

## Threat Flags

None — this plan implements exactly the mitigations already declared in its own `<threat_model>` (T-37-10, T-37-11, T-37-12, T-37-13); no new unaccounted-for surface was introduced.

## Self-Check: PASSED

- FOUND: apps/api/src/domains/plugins/plugins.service.ts
- FOUND: apps/api/src/domains/plugins/plugins.service.test.ts
- FOUND commit: 8d5360b
- FOUND commit: 88c7337
- FOUND commit: 15badd5
- FOUND commit: 1b7a920
