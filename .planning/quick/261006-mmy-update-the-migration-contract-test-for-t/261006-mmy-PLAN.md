# Quick Task 261006-mmy: Update the migration contract test for the renumbered migration

## Diagnosis

The full API suite's migration contract test expects `021_tendering_edi_correlation.sql`, but the user's staged rename moves the same migration content to `087_tendering_edi_correlation.sql`. The implementation file is user-owned staged work and must remain untouched; only the stale test expectation is in scope.

## Plan

1. Inspect the migration contract test and confirm the renamed `087` migration exists with the expected tendering schema contract.
2. Update only the test's expected migration path/name to `087_tendering_edi_correlation.sql` while preserving its SQL content assertions.
3. Run the named migration test and the complete `tendering-phase93.test.ts` file.
4. Do not stage, unstage, or edit the migration file; preserve the user's staged rename.

## Acceptance

- The migration contract test passes against the renamed file and retains its schema/content checks.
- The full phase-93 test file passes, or any separate failure is planned independently.
- The migration rename remains staged exactly as the user left it; no commits are created.
