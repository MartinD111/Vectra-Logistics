# Quick Task 261006-msf: Mock the transaction boundary for stale timeout handling

## Diagnosis

The remaining `handleTimeout` case expects `null` for an already-resolved tender but only mocks `db.query`. `handleTimeout` uses `withTransaction`/`db.connect`, so the fake tender ID reaches the real database instead of the intended empty locked-row result.

## Plan

1. Run only `returns null if tender was already answered or non-offered` with a finite timeout.
2. Give the test a local transaction client that returns no rows for the lock query; verify the transaction commits its read-only null result and no timeout cascade is invoked.
3. Preserve the real `handleTimeout` service behavior and keep acceptance/rejection cases out of scope.
4. Rerun the named case and the full Waterfall test file, reporting other failures separately.

## Acceptance

- The stale/non-offered tender path returns `null`, commits the no-op transaction, and does not cascade.
- No production logic or unrelated tests are changed.
- Do not stage or commit; preserve existing user changes and staged state.
