# Validation evidence — 2026-10-08

Scope: current working tree, root GSD quick task `261008-bpf`. Application changes were not made in this audit. Build writes only generated outputs; API tests used runner-validated isolated local `vectra_test`, not the application's production/development business database.

| Check | Result | Scope and limitation |
|---|---|---|
| API TypeScript | PASS, exit 0 | `node node_modules/typescript/bin/tsc --noEmit --incremental false -p apps/api/tsconfig.json` |
| Three frontend TypeScript projects | PASS, exit 0 | `npm run typecheck:web` |
| API suite | 742 tests: 741 passed, 0 failed, 1 skipped; 113 suites | `npm test`, 107 test files, isolated DB; duration 435.3 s. Suite contains mock/static and real DB tests; not a complete provider/browser/concurrency certification. |
| Workspaces suite | 161 passed, 0 failed/skipped | `npm run test:web`, 60 files; duration 237.6 s |
| CMR + Marketplace existing tests | 6 passed, 0 failed | Three test files not discovered by the normal web runner; executed with its TS compiler configuration explicitly. |
| Python matching engine | 45 passed | Subagent `python -m pytest -q -p no:cacheprovider`, host Python 3.14.4; Docker runtime 3.11 was not exercised. |
| Matching invalid-input probe | Failure reproduced | Missing capacity leg accepted 50,000 kg /100 pallets /300m³ at zero detour; see IO-11 in integration audit. Probe only in memory. |
| Workspaces lint | PASS exit 0 with warnings | Hooks/dependencies, textbox aria-expanded, img performance; warnings retained in log. |
| Monorepo production build | PASS exit 0 | `npm run build`: API plus CMR/Marketplace/Workspaces; all Next compiled successfully. Does not verify clean Docker config/public URLs/provider deployment. |
| Dependency audit | FAIL exit 1, 32 vulnerability entries | 2 critical, 22 high, 8 moderate. Includes dev/transitive dependencies; not 32 independent exploitable production incidents. Reachability and remediation must be evaluated. |
| Current browser/visual smoke | NOT RUN | No open app/session; local localhost:3001 refused connection. Prior 2026-10-07 route smoke is historical render-only evidence. |
| GSD routing | PASS after reconciliation | Before clear, init.plan-phase94.1 returned local WS paths and phase_found:false. After workstream.set --clear it returns root paths, phase_found:true and the new safety context; milestone-op resolves v15.0. SDK named switching was source-confirmed to mirror WS STATE over root. |
| Real vendor integrations, fresh Docker deployment, old ledger upgrade, restore/rollback | NOT RUN | Remain production gates, not silently treated as passed. |

Raw artifacts: `../quick/261008-bpf-deep-platform-production-readiness-audit/npm-audit.json`, `production-build.log`, `workspaces-lint.log`. The npm report contains advisory links and tool-proposed fixes; proposed versions are not a guarantee all linked vulnerabilities are resolved. Do not run forced automatic upgrades blindly. `xlsx` is reported high with no npm fixAvailable, requiring a deliberate compatible upstream/remediation decision while preserving the project's Excel pattern.

Known skipped source test: `apps/api/src/domains/tendering/tendering-phase94.test.ts:310`, EDI cancellation-error handling. Original phase 94 UAT remains 6 pending; missing final verification is separate from the green API totals. `connectors.repository.gmail-sweep.integration.test.ts` can skip if DB unavailable; current suite reported one overall skip.

Build report First Load JS: Workspaces project 503kB, project page 505kB, client detail 501kB, dispatch 210kB. These are compiler size summaries, not measured Core Web Vitals or browser rendering latency.

An initial manual CMR/Marketplace test invocation omitted JSX/CommonJS runner options and failed before testing application behavior; rerun with correct configuration passed all six. This invocation mistake is not classified as an application defect.
