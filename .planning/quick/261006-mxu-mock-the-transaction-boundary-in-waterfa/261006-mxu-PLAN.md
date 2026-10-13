# Quick Task 261006-mxu: Mock the transaction boundary in the D-07 acceptance case

## Diagnosis

The D-07 test verifies accepting a tender withdraws active spot postings, but it mocks only `db.query`. The acceptance service now locks and updates the tender through `withTransaction`/`db.connect`, so the fake ID reaches PostgreSQL before the D-07 spot assertion runs.

## Plan

1. Run only `automatically withdraws active spot market postings upon tender acceptance` with a finite timeout.
2. Add a test-local transaction client returning the offered tender for SELECT and the accepted tender for UPDATE.
3. Preserve the spot-withdrawal assertion and verify the acceptance transaction commits; keep packet/timeout side effects isolated as already defined by the test setup.
4. Rerun the named case and full Waterfall test file; leave tender rejection for a separate plan.

## Acceptance

- D-07 spot withdrawal is still asserted and the tender is actually accepted through the transactional service path.
- No production logic or unrelated cases are changed.
- Do not stage or commit; preserve existing user changes and staged state.
