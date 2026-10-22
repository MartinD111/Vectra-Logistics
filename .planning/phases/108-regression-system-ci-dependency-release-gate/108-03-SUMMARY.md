---
phase: 108-regression-system-ci-dependency-release-gate
plan: 03
status: complete
completed: 2026-10-22
requirements: [QA-01, QA-02]
---

# 108-03 — Isolated migration release contracts

Implemented `npm run test:migrations` and an independent CI job. Four real PostgreSQL 15 scenarios exercise the compiled deployment CLI: empty install, base-only bootstrap, reconstructed legacy upgrade with failure/retry and data preservation, and two concurrently waiting deployment runners. All 64 eligible migrations are recorded exactly once, both 081 files are included, and the development admin seed is excluded. Schema and ledger timestamps stay unchanged on rerun.

The upgrade fixture retains the historical 021 tender ledger while applying renamed 087. Two tenants' client credit balances, pages/configurations, current/retired connector values and tender/EDI correlations survive. Injecting a failure in 088's ledger write rolls back its real DDL and ledger row, preserves the earlier 087 commit, then succeeds on normal retry. Workspace defaults/module backfill and later customized settings are covered. Full schema dumps converge across all installation paths.

## Reproduced defect and deviation

The first two test runs were red: every migration CLI invocation replayed extensions.sql, recreating integration_credentials after migration 034 had retired it. The ledger did not change, masking the drift behind a no-pending message. Plan scope was amended with reproduction before source edits. The runner now checks the ledger before replaying that bootstrap and skips it after 034. Fresh and base-only installs still receive required extensions. No historical SQL was rewritten, no schema was removed, and no existing data was deleted. Tables already recreated by older runner versions remain intact.

## Verification

- Final `npm run test:migrations`, with deliberately unusable inherited DATABASE_URL: **4 passed, 0 failed/cancelled/skipped; natural exit 0**, 38.9 seconds for the database checks. API build in the command passed.
- `node scripts/test-api.mjs install.test.ts outlook.repository.test.ts connectors`: **60 passed, 0 failed/cancelled/skipped; natural exit 0**, nine files.
- Syntax check, historical fixture byte comparison, CI YAML parse/independent job check and staged diff check: PASS.
- All harness runs, including red reproductions, removed their owned containers. No remaining containers have the migration-run label.
- Final local migration log: `%TEMP%/vectra-108-03-migrations-final.log`. Not an uploaded/hosted artifact.

Code commit: `89df8cc`. Planning/reproduction commits: `310461d`, `2c9e3ea`.

## Evidence limits / next work

This is a reconstructed pre-087 compatibility fixture, not a real production dump or backup restore test. Existing full API 820/820 and frontend/Python evidence from 108-01/02 is retained; unrelated suites were not rerun for this bounded migration runner change. Hosted CI is unobserved. Phase 108 and QA-01/QA-02 remain open; SAFE-06 is not closed. Recommended next automated slice: dependency reachability triage and bounded remediation, with browser/tenant/business-concurrency reconciliation, broader upgrade/restore and performance still outstanding. 97.10/97.8 human acceptance remains pending.
