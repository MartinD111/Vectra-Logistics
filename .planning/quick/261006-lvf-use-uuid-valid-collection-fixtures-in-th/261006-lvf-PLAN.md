# Quick Task 261006-lvf: Use UUID-valid collection fixtures in the LTL credit guard test

## Diagnosis

The isolated `enforces credit check and rejects with 403 if credit exceeded` API test fails before the credit assertion: its mocked record points to collection id `coll-loads`, but `assertRecordAssignmentCredit` resolves collection records through PostgreSQL UUID columns. PostgreSQL returns `22P02` (`invalid input syntax for type uuid`) instead of the expected 403.

## Plan

1. Update only the failing test fixture or its repository mock so the credit guard reaches the intended business-rule check without querying an invalid collection ID.
2. Run the single named test with a finite timeout, then the full `ltl.service.test.ts` file.
3. If another independent hang/failure remains, stop and plan it as a separate item.

## Acceptance

- The named test receives HTTP/domain status 403 from the credit guard, not a database UUID error.
- No production code or live application data changes.
- Do not stage or commit; preserve existing user changes and staged state.
