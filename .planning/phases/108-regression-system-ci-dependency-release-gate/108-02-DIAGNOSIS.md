# API baseline diagnosis

2026-10-22. Isolated local vectra_test only. GSD execute-plan 108-02.

| Report from 108-01 | Reproduction / cause | Constrained correction |
|---|---|---|
| concurrentRace timestamp ordering | Passed focused but strict millisecond inequality can fail when timers resume together under load | Explicit A completion gate and logical clock; bounded test; preserves concurrent completion assertions |
| Intake / navigation / shipment history HTTP | Invalid non-UUID subjects; token tenant claims no longer supply current membership | UUID subjects and explicit current DB membership doubles; forged role/company claims retained to demonstrate they cannot change tenant scope |
| Credit parity | Direct dispatch and Records assertions pass; LTL endpoints return intentional 503, not 403 | Preserve active API checks and LTL 503/no-write checks; retain overdue-credit 403 through direct internal services against real DB |
| LTL integration | Four scenarios stop at intentional production route gate | Explicitly named internal controller/Python test harness preserves all four scenarios; independent real production-router 503/no-call assertion; awaited HTTP/Python cleanup |
| Vertical-slice EDI | Tender-reference lookup and load-lock queries absent from old fakes; acceptance now requires a healthy client | Add repository protocol support and real guard execution over test facts; seed healthy acceptance, then over-limit assignment remains blocked |
| Control Tower worker | Promise-only connect fake under real pool.query leaves reference lookup unresolved | Mock query and transaction boundaries consistently; current load-lock/update/outbox seams supplied; all seven checks now exit naturally |
| Phase 94 worker | Same stale pool contracts; fake transactions lack shared load lock, reference and outbox responses; after hook force-exits with zero; one error-path test was skipped | Stateful per-test protocol fixture with modeled load lock and conditional transitions, explicit mock restoration, no live pool/queue, no process.exit. Preserve transaction/rollback/late accept/concurrency/EDI cascade cases; activate former skip. This remains unit protocol evidence, not actual PostgreSQL concurrency proof |
| Auth-rate-limit / installer workers | Separate bounded diagnostic finishes naturally: 28 passed / 0 failed / 0 skipped | No code changes needed. Their presence in the old worker snapshot did not prove a leak; stalled earlier workers obscured completion |

Focused initial six-file repro: 25 tests, 17 passed, 8 failed. Corrected auth/clock group: 12 passed. Corrected real-DB credit plus internal Python group: 14 passed. Vertical slice now passes. Control Tower: 7 passed after fixtures supplied durable-event acknowledgement. Full API gate is being rerun to a natural exit.

No production auth, business service, SQL migration, credit policy or product-scope gate changed. API CI job must provision the Python 3.11 requirements used by the retained internal integration; the independent Python job does not share its installation.

First full rerun also exposed a pre-existing flaky actions repository assertion: `findGrant` constructed its database row and expected row in separate calls to a helper containing `new Date()`. Reuse one row and assert exact return identity, eliminating elapsed-time sensitivity while strengthening the repository return assertion. File added to plan scope.

The first full run finished naturally in 263.6 seconds: 820 tests, 814 passed, 6 failed, 0 skipped. The remaining reports were the timestamp assertion, three Phase 93 fixtures missing the same transaction seams, and two Yard security tests expecting active production routes. Corrected all of them, retained Yard handler token/auth checks in a named internal harness, and asserted production 503/no-write separately. Removed the last remaining forced-success test exit in Phase 93. Its correlation assertions now follow the actual authority: tender row transaction ID and the load's active_tender_id link. Focused results: actions repository 16/16; Phase 93 9/9; Yard 2/2. Ordinary full API rerun remains the final gate.

Final gate passed: ordinary npm test naturally exited status 0 in 244.3 seconds, 820 passed / 0 failed / 0 cancelled / 0 skipped across 113 suites. API build also passed. See `%TEMP%/vectra-108-02-full-api-final.log` and `vectra-108-02-build-final.log` for local raw output.
