# Quick Task 261006-mty: Mock the transaction boundary in successful Waterfall acceptance

## Diagnosis

The next Waterfall failure is the successful `acceptTender` case. The service correctly uses `withTransaction`/`db.connect`, but the test only mocked `db.query`, so its fake tender ID reached the real UUID column. After adding the transaction client, acceptance also invoked the real spot-market cleanup repository and the test timed out; spot withdrawal is a separately covered D-07 behavior and should be isolated in this case.

## Plan

1. Run only the successful `acceptTender` test with a finite timeout and inspect its acceptance, packet, and spot-market assertions.
2. Add a local transaction client that returns the offered tender on the lock query and the accepted tender on UPDATE; preserve BEGIN/COMMIT and returned tender assertions.
3. Keep timeout cancellation mocked and isolate only best-effort external side effects that this case does not own, while retaining an assertion that acceptance requests packet transmission if appropriate.
4. Rerun the named case and full Waterfall test file; typecheck if needed. Leave stale-state acceptance and rejection tests for their own plans.

## Acceptance

- Successful `acceptTender` is verified through its real transactional code path with the tender persisted as accepted.
- Existing packet/notification semantics remain represented without real external infrastructure.
- No production logic or unrelated tests are changed; no files are staged or committed.
