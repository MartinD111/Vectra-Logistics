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
| `npm test` | NOT GREEN: seven failure reports, then four remaining workers did not exit; stopped only this task's runner/process descendants. No aggregate passing count or completed full-suite result claimed |
| Python host 3.14.4 / pytest 9.0.3 | 55 tests + 25 subtests PASS; host dependencies newer than requirements, so insufficient as CI evidence alone |
| Clean Python 3.11 / pinned dev requirements | First failed collection because httpx was absent. After dev-only compatible pin: 55 PASS, 7 TestClient deprecation warnings, in disposable `python:3.11-slim` with service sources mounted read-only |
| `npm ci --dry-run --ignore-scripts` | PASS: current npm lock/manifests accepted; not a full clean install |
| Workflow configuration | Parsed with js-yaml; push/PR/manual triggers and four job definitions (frontend job has three matrix entries); read-only permissions, immutable action SHAs verified against official v6.0.0 tags, bounded jobs, no continue-on-error |

## API follow-up (108-02)

The API source/runner and these tests were unchanged by 108-01. Failure reports in `%TEMP%/vectra-108-api-tests.log`:

1. `core/testUtils/concurrentRace.test.ts` — bStartedAt / deliberately slower transaction assertion (wall-clock timing assumption).
2. `domains/billing/invoicing.credit-policy.integration.test.ts` — direct dispatch / Records / LTL overdue-credit parity.
3. `domains/fleet/vertical-slice-e2e.test.ts` — Phase 72 suite.
4. `domains/intake/intake.test.ts` — authenticated upload boundaries (fixture uses non-UUID token ID; current membership lookup is authoritative).
5. `domains/ltl/ltl.e2e.test.ts` — LTL integration suite.
6. Shipment-history authenticated/company-scoped route test.
7. `domains/projects/navigation-summary.test.ts` — authenticated summary route.

At stop, remaining worker paths were `domains/tendering/control-tower.test.ts`, `domains/tendering/tendering-phase94.test.ts`, `routes/authRoutes.ratelimit.test.ts`, `scripts/install.test.ts`. Do not infer those assertions failed; inspect their handles/timers/pools and teardown. CI's API job remains blocking/red until baseline repair. No unsupported provider/UAT acceptance is inferred.

Raw local logs: `%TEMP%/vectra-108-web.log`, `vectra-108-typecheck.log`, `vectra-108-api-build.log`, `vectra-108-build-{workspaces,marketplace,cmr}.log`, `vectra-108-lint-fixed.log`, `vectra-108-api-setup.log`, `vectra-108-api-tests.log`, `vectra-108-python-clean-fixed.log`. These are local diagnostics, not uploaded artifacts.

Full Phase 108 remains open: authenticated browser E2E, real-DB concurrency/tenant coverage reconciliation, migration fresh+upgrade, dependency remediation, performance and hosted CI evidence. 97.10/97.8 human acceptance remains pending.
