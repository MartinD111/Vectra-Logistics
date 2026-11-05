---
phase: 108
status: partial
---

# Automated validation ledger

Date: 2026-10-22. 108-01 requires no human/provider UAT. Local Node 24.14.0; Windows host. CI Linux execution is unobserved.

| Check | Actual result |
|---|---|
| `npm run test:web` | PASS: 3 runner subprocess regressions; 703 Workspaces/shared UI + 2 Marketplace + 11 CMR = 716 frontend tests, zero failures/skips |
| Default inventory / `--list` | 150 files: 146 Workspaces/shared UI, 1 Marketplace, 3 CMR; substring OR filters and no-match failure covered |
| Runner failure propagation | Temporary strict TS/TSX fixtures prove a Marketplace or CMR assertion failure fails combined command; all other suites still execute; distinct app-config type aliases prove correct tsconfig use |
| `npm run typecheck:web` | PASS for Workspaces, Marketplace, CMR; strict CMR test typing repaired |
| `npm run build:api` | PASS |
| `npm run build:workspaces`, `build:marketplace`, `build:cmr` | All PASS |
| `npm run lint --workspace @vectra/workspaces` | PASS after removing four invalid rule suppression comments; existing image/hook/a11y warnings remain |
| `npm run test:setup` | PASS using existing labeled isolated `vectra_test`; no pending migrations; this was not a fresh-install/upgrade test |
| `npm test` — latest 108-02 | PASS: 820 tests / 113 suites, 820 passed, 0 failed/cancelled/skipped; ordinary command naturally exited with status 0 in 244.3 seconds. Earlier 108-01 baseline failed; see history below |
| Python host 3.14.4 / pytest 9.0.3 | 55 tests + 25 subtests PASS; host dependencies newer than requirements, so insufficient as CI evidence alone |
| Clean Python 3.11 / pinned dev requirements | First failed collection because httpx was absent. After dev-only compatible pin: 55 PASS, 7 TestClient deprecation warnings, in disposable `python:3.11-slim` with service sources mounted read-only |
| `npm ci --dry-run --ignore-scripts` | PASS: current npm lock/manifests accepted; not a full clean install |
| Workflow configuration | Parsed with js-yaml; push/PR/manual triggers and four job definitions (frontend job has three matrix entries); read-only permissions, immutable action SHAs verified against official v6.0.0 tags, bounded jobs, no continue-on-error |

## API baseline history — resolved by 108-02

**Latest:** 108-02 is complete. All original failures and unresolved workers have been addressed or clarified; final full API command and build pass. See `108-02-DIAGNOSIS.md`, `108-02-REVIEW.md` and `108-02-SUMMARY.md`. No production business/auth/credit/scope changes were needed.

The API source/runner and these tests were unchanged by 108-01. Failure reports in `%TEMP%/vectra-108-api-tests.log`:

1. `core/testUtils/concurrentRace.test.ts` — bStartedAt / deliberately slower transaction assertion (wall-clock timing assumption).
2. `domains/billing/invoicing.credit-policy.integration.test.ts` — direct dispatch / Records / LTL overdue-credit parity.
3. `domains/fleet/vertical-slice-e2e.test.ts` — Phase 72 suite.
4. `domains/intake/intake.test.ts` — authenticated upload boundaries (fixture uses non-UUID token ID; current membership lookup is authoritative).
5. `domains/ltl/ltl.e2e.test.ts` — LTL integration suite.
6. Shipment-history authenticated/company-scoped route test.
7. `domains/projects/navigation-summary.test.ts` — authenticated summary route.

At the 108-01 stop, remaining worker paths were `domains/tendering/control-tower.test.ts`, `domains/tendering/tendering-phase94.test.ts`, `routes/authRoutes.ratelimit.test.ts`, `scripts/install.test.ts`. 108-02 confirmed stale transaction fakes stalled the tender suites; the auth-rate-limit and installer files already exited normally in an isolated diagnostic and needed no changes. Both forced-success exits in Phase 93/94 were removed, and the former skipped EDI failure check is enabled. The final suite has zero skips. No unsupported provider/UAT acceptance is inferred.

## 108-02 final verification

- Ordinary `npm test`: 820/820, zero failures/cancellations/skips, natural status 0; `%TEMP%/vectra-108-02-full-api-final.log`.
- `npm run build:api`: PASS; `%TEMP%/vectra-108-02-build-final.log`.
- CI YAML parsed and API job checked for Python 3.11 setup and normal `npm test`; hosted Actions remains unobserved.
- Original focused six-file reproduction: 17 passed / 8 failed. First full rerun exited naturally with 814 passed / 6 failed and revealed additional obsolete/timing-sensitive fixtures. Those were repaired before the final green run.
- Current membership, active API 403 credit blocks, real-DB no-write/outbox checks and internal service credit guards retained. Production LTL/Yard routes explicitly tested as 503/no-effect; internal controller harnesses are not evidence of enabled modules.
- Transaction fixture concurrency remains unit protocol evidence; existing real-DB safety suites passed as part of the full run. This does not complete the broader concurrency/tenant coverage reconciliation requirement.
- No test process.exit, it.skip or test.skip remains in API test sources. Task test runner, worker and local Python engine processes exited; no test process was forced to succeed in the final run.
- Frontend and standalone Python checks from 108-01 were not rerun because this slice changes API tests, CI and documentation only.

Raw local logs: `%TEMP%/vectra-108-web.log`, `vectra-108-typecheck.log`, `vectra-108-api-build.log`, `vectra-108-build-{workspaces,marketplace,cmr}.log`, `vectra-108-lint-fixed.log`, `vectra-108-api-setup.log`, `vectra-108-api-tests.log`, `vectra-108-python-clean-fixed.log`. These are local diagnostics, not uploaded artifacts.

## 108-03 migration verification

- `npm run test:migrations`: API build PASS; 4/4 real PostgreSQL 15 scenarios PASS, no failures/cancellations/skips, natural exit 0. Final database-check duration 38.9 seconds; `%TEMP%/vectra-108-03-migrations-final.log`.
- Command deliberately inherited `postgres://must-not-be-used.invalid/production`; the harness ignored it and used only its newly created loopback container. Unique ownership label/immutable ID checked before removal; no remaining migration-run containers.
- Exact ledger for 64 release SQL files; both 081 entries present; 017 development seed and default admin excluded. Fresh/base-only/legacy-upgraded/concurrently-installed schema dumps match. Reruns preserve schema and ledger timestamps.
- Historical 021 tender file copied from `246b1fb^`, provenance byte-checked, old ledger retained while 087 applies. Two synthetic tenants' complete selected rows, credit balances, page/config data, current/retired connector values and tender/EDI links survive. Workspace backfill and later settings preservation asserted.
- Test-only failure on 088 ledger insert: actual CLI exits 1 with injected error, both 088 tables and ledger roll back, 087 remains committed; normal retry succeeds without reapplying 087. Two real deployment CLIs observed waiting on the advisory lock before release; exact-once application and one no-pending completion.
- First two reproductions: 0/3, schema drift exposed. Root cause was unconditional extensions replay recreating integration_credentials after its 034 retirement. Plan amended before narrow migrate.ts fix; no historical SQL rewrite, schema deletion or removal of existing data. Added base-only case to protect required initial bootstrap.
- Focused installer/connector/API regressions: 60/60 across nine files, no failures/skips/cancellations, natural exit 0. Syntax, CI YAML/independent job and diff checks pass. Hosted CI remains unobserved.
- Fixture is reconstructed, not a production dump or restore. It does not cover every historical release or validate provider connectivity. Full unrelated API/frontend/Python suites were not repeated; prior 108-01/02 evidence retained.

Full Phase 108 remains open: authenticated browser E2E, real-DB business concurrency/tenant coverage reconciliation, broader historical upgrade/restore, dependency remediation, performance and hosted CI evidence. 97.10/97.8 human acceptance remains pending.

## Compatible dependency remediation — 2026-11-05

Independent GSD quick task `261105-qo1`, code commit `afbbc9e`. Root audit: 25 affected package entries (3 critical/18 high/4 moderate) → 7 (1 critical/5 high/1 moderate); propagated findings are not separate demonstrated exploits. Exact JSON, changed versions, source reachability and follow-up are retained in `../../quick/261105-qo1-triage-dependency-reachability-and-repai/`.

- Ordinary `npm test` on ready isolated `vectra_test`: 902/902, 113 suites, zero failures/cancellations/skips, natural status 0 (351 seconds); includes two new resource-boundary tests against actual process RowsSchema.
- `npm run test:web`: Workspaces/shared 755, Marketplace 2, CMR 11, runner 3; zero failures/skips.
- API/three-frontend typecheck and production builds: PASS. Explicit Workspaces lint: PASS with existing warnings. Root `npm ci --dry-run --ignore-scripts --no-audit --no-fund`: PASS (consistency, not clean-room install).
- Real Edge headless DOMPurify 3.4.17 smoke: both product configurations strip executable HTML while preserving formatting and mentions. Disposable browser profile cleaned. Not a product/provider UAT replacement.
- The first API run found the existing validation container stopped and its saved port stale (ECONNREFUSED). Terminated that owned failed runner, ran ordinary test setup (no pending migrations), then reran the full suite successfully. Restored only that labeled validation container to its original stopped state. No operational container/database or deployment changed.

Remaining Next/pinned PostCSS/lint minimatch, reachable browser SheetJS imports and conditional uuid buffer issue are documented individually. SAFE-06/QA and Phase 108 remain open; next independent slice is coordinated patched framework/lint migration followed by official upstream SheetJS distribution upgrade. 97.11-09 actual acceptance remains pending. Local logs use `%TEMP%/vectra-20261105-*`; passing API evidence is `api-tests-ready.log`, not the initial failed environment run.
