# Quick Task 261006-mkn: Use UUID-valid fixtures in Control Tower expiry tests

## Diagnosis

The first reproducible full-suite failure is the Control Tower `forceTimeout` test: the service now uses `withTransaction` and `db.connect`, but the test only mocks `db.query`. Its fake tender IDs (starting with `tender-`) therefore reach the real PostgreSQL UUID predicate and produce `22P02` before the expected transition or 409. This is an incomplete test database boundary, not a production defect.

## Plan

1. Run only the two `forceTimeout` Control Tower cases with finite timeouts and inspect their database mocks and fixture IDs.
2. Mock the transactional `db.connect` client locally in each case so SELECT/UPDATE/ROLLBACK/COMMIT behavior is modeled without reaching PostgreSQL; preserve assertions for expiry, cancellation, cascade, and stale-state 409.
3. Restore all test doubles in `finally`/test cleanup and do not alter production logic.
4. Rerun both named cases and the full `control-tower.test.ts` file; typecheck if needed.

## Acceptance

- Both Control Tower `forceTimeout` cases pass with their behavior assertions intact.
- The entire Control Tower test file passes.
- The staged migration rename and unrelated Waterfall failures remain untouched.
- Do not stage or commit; preserve existing user changes and staged state.
