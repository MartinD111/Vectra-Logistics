# Quick Task 261006-mwf: Mock the transaction boundary for stale Waterfall acceptance

## Diagnosis

The next Waterfall failure is the 409 case for accepting a tender that is no longer offered. The service checks the row inside `withTransaction`/`db.connect`, while the test only mocks `db.query`; consequently the fake ID reaches the real UUID column before the expected `AppError` is raised.

## Plan

1. Run only `throws 409 conflict when tender is not in offered status` with a finite timeout.
2. Provide a local transaction client that returns an expired tender for the lock query and records rollback; verify no UPDATE or acceptance side effects occur.
3. Preserve the real service 409 check and the exact user-facing error assertion.
4. Rerun the named case and full Waterfall file, reporting the remaining cases separately.

## Acceptance

- A stale row triggers the expected 409 `AppError`, transaction rollback, and no UPDATE.
- No production logic or unrelated tests are changed.
- Do not stage or commit; preserve existing user changes and staged state.
