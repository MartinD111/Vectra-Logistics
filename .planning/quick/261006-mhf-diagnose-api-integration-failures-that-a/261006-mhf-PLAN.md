# Quick Task 261006-mhf: Diagnose API failures reported only by the full test run

## Diagnosis

The Workspaces suite passes 156/156; the LTL service suite passes 14/14; and the vertical-slice suite passes 1/1. The isolated LTL E2E file also passes 4/4, although an earlier full API run reported failures in both E2E files and stalled before completion. This item checks whether those reports persist under the official full API test command after the fixture fixes.

## Plan

1. Run the official full API test command against the dedicated local validation database, preserving its configured test concurrency.
2. If it completes, record the exact pass/fail totals. If a failure remains, isolate the earliest failing file/case and make a separate plan before changing it.
3. Do not weaken tests or modify production behavior based only on failures that cannot be reproduced.
4. Keep the Workspaces test result (156/156) and repository typecheck result as separate verification evidence.

## Acceptance

- The full API suite completes with a clear result, or the first reproducible remaining failure is identified with a separate plan before any fix.
- Tests continue to use the dedicated local `vectra_test` database.
- Do not stage or commit; preserve existing user changes and staged state.
