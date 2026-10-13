---
quick_task_id: 261006-lvf
status: complete
completed: 2026-10-06
---

# Quick Task 261006-lvf Summary

The credit-guard test's fixture used a fake collection ID that PostgreSQL rejected as a UUID before the intended credit check ran. Added a test-local `findCollection` mock that resolves the fixture collection and restored it in `finally`. Production code and user data were unchanged.

## Verification

- Isolated named test `enforces credit check and rejects with 403 if credit exceeded` — passed.
- Full `ltl.service.test.ts` under a 10-second per-test safety timeout — 12 passed; two separate successful mutation-path tests timed out and are not part of this fix.

No files were staged or committed; existing user changes were preserved.
