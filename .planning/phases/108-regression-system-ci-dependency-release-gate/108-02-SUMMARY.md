---
phase: 108-regression-system-ci-dependency-release-gate
plan: 02
status: complete
completed: 2026-10-22
requirements: [QA-01, QA-02]
---

# 108-02 — API regression baseline repair

The normal API command now finishes naturally: **820 tests passed, zero failed/cancelled/skipped, 113 suites, 244.3 seconds**. API build passes. No human or external-provider test was required.

## Changes

- Updated HTTP fixtures to provide current membership for UUID subjects, preserving anonymous/tenantless rejection and forged JWT tenant/role negative checks.
- Replaced timer ordering and separately timestamped expected rows with explicit gates/logical time and exact returned-row identity.
- Added missing tender-reference/load-lock/transaction/credit/outbox seams to old test doubles. Phase 94 now uses isolated stateful repository protocol fixtures and restores mocks, preserving the original rollback/late-response/race/cancellation/cascade behaviors.
- Removed both forced-success process.exit hooks (Phase 93 and 94). Enabled the previously skipped EDI cancellation-error case. Installer and rate-limit diagnostics already exited normally; those files required no edits.
- Kept production LTL and Yard closed with 503/no-effect assertions. Retained existing internal controller/Python and gate-token security tests through explicit internal harnesses. Real-DB active API credit 403/no-write checks and internal LTL service overdue guards remain exercised. No deferred module activation or runtime changes.
- API CI now installs Python 3.11 requirements in its own job for the retained internal Python integration. Updated local instructions; hosted CI remains unobserved.

## Evidence

- Focused auth/clock: 12 passed. Real-DB credit + internal LTL/Python: 14 passed. Actions repository: 16 passed. Control Tower: 7 passed. Phase 93: 9 passed. Yard: 2 passed. Phase 94's 10 scenarios all pass in the final full run.
- First full run naturally exited with 814 passed / 6 failed / 0 skipped; its additional stale/timing fixtures were corrected and individually retested before the final 820/820 run.
- `npm run build:api`, CI YAML parse/review and git diff checks pass. No API test process.exit, it.skip or test.skip remains.
- Raw final local evidence: `%TEMP%/vectra-108-02-full-api-final.log`, `vectra-108-02-build-final.log`. Negative-path tests intentionally emit injected failure logs; the authoritative final test summary is green.
- Frontend and standalone Python evidence remains the prior 108-01 baseline; those unchanged surfaces were not rerun.

## Commits

- `dd11de7` — diagnosis and scoped execution plan.
- `9c60507` — current membership fixtures and deterministic assertions.
- `b1ea278` — internal regression harnesses, production scope-gate checks and API CI Python setup.
- `cd9c124` — transaction doubles and natural test exits.

## Boundaries and next work

All source changes are tests, CI and documentation. Production auth/credit/business logic, product-scope gates and SQL migrations are unchanged. Protocol-model tests do not substitute for PostgreSQL concurrency proof. Existing real-DB safety suites pass in the full run, while wider coverage reconciliation remains open.

108-02 is complete; **Phase 108 remains open**. Next recommended automated slice: isolated migration fresh+upgrade checks, planned before execution. Hosted CI, browser/tenant E2E, broader concurrency coverage, dependency remediation and performance still need evidence. QA-01/QA-02 remain partial; SAFE-06 open. 97.10/97.8 and earlier human/provider UAT remain pending. Existing root/97.8 user changes are preserved and excluded from commits except narrow new tracking edits.
