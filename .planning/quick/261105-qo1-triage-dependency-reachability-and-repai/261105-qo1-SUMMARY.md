---
status: complete
completed: 2026-11-05
requirements: [SAFE-06, QA-01, QA-02]
code_commit: afbbc9e
---

# Compatible dependency fixes and reachability triage

Continued the documented independent Phase 108 slice while 97.11-09 awaits
actual-process examples and source selection. Root audit improved from **25
affected package entries (3 critical, 18 high, 4 moderate) to 7 (1 critical,
5 high, 1 moderate)**. These counts include propagated package findings, not
independent application exploits. SAFE-06 and Phase 108 remain open.

Updated 25 installed version paths within existing majors and removed three
obsolete Multer transitive paths. Raised direct floors for Axios, Multer, Zod
and DOMPurify. Reviewed the lockfile diff, registry origins, integrity values,
workspace manifest agreement and the removed dependency chain. No operational
business logic, schema or historical migration changed.

Added two real process-schema tests: oversized inputs reject before validating
individual row fields; valid boundary-size inputs and invalid scalar contents
remain correctly handled. A disposable Edge headless smoke exercises real
DOMPurify with the two product configurations, checking stripped executable
markup, no script execution and retained formatting/mention attributes.

## Validation

| Check | Final result |
|---|---|
| `npm ci --dry-run --ignore-scripts --no-audit --no-fund` | PASS; root manifest/lock agreement. This is an installation-consistency dry run, not a fresh clean-room install. |
| `npm run typecheck` | PASS: API build and all three frontend typechecks. |
| `npm run build:api` after adding regression tests | PASS. |
| `npm run test:web` | PASS: Workspaces/shared 755, Marketplace 2, CMR 11; runner checks 3; zero failures/skips. |
| `npm test` with ready isolated database | PASS: 902 tests, 113 suites; zero failures/cancellations/skips; natural exit 0 in 351 seconds. Includes both new security tests. |
| `npm run build --workspace @vectra/{workspaces,marketplace,cmr}` | All three PASS, run sequentially. |
| Workspaces lint | PASS with existing hook/image warnings. Build-time lint remains skipped by existing Next config; explicit lint ran separately. |
| `node .planning/quick/261105-qo1-triage-dependency-reachability-and-repai/verify-html-sanitizer.mjs` | PASS with real Edge and DOMPurify 3.4.17. Representative sanitizer smoke, not full product browser UAT. |
| Audit/version-diff/registry-integrity/`git diff --check` review | PASS within bounded scope; seven findings explicitly retained. |

The first full API attempt used stale `.env.test.local` while the existing
validation container was stopped; DB-dependent tests failed with ECONNREFUSED.
That owned runner tree was terminated without masking its failure. Ordinary
`npm run test:setup` restarted the labeled validation container, refreshed its
local port and found no pending migrations. The complete ordinary suite was
then rerun successfully. The pre-existing validation container was restored to
its original stopped state afterward; operational containers were unchanged.

The first sanitizer harness draft omitted an HTML body; correcting that harness
made the real-browser check pass. It did not require a product-source change.
Disposable browser profiles/files were removed after each attempt.

## Retained evidence and continuation

- [Reachability and follow-up](DEPENDENCY-TRIAGE.md), exact before/after audit JSON,
  and `dependency-changes.json` live beside this summary.
- Local logs: `%TEMP%/vectra-20261105-{dependency-update,ci-dry,typecheck,web-tests,api-tests-ready,security-regression,lint,test-setup,api-build-final}.log`
  and `vectra-20261105-build-{workspaces,marketplace,cmr}.log`. Initial failed
  environment run is retained as `vectra-20261105-api-tests.log`.
- Code commit: `afbbc9e`. Pre-existing icons and unrelated planning edits/untracked
  files were preserved and excluded from these commits.
- Next independent slice: coordinated patched Next/lint migration and review of
  Next's pinned PostCSS, then authoritative upstream SheetJS upgrade preserving
  the existing Excel API. UUID's buffer-specific finding is not reached by the
  current v4-only caller; do not force an ESM major into the CommonJS API.
- 97.11-09 remains at the actual-process acceptance checkpoint. No real mailbox
  was selected/activated, no provider acceptance waived and no containers deployed.
