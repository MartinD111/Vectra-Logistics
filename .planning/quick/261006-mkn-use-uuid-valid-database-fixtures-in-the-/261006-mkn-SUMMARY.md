---
quick_task_id: 261006-mkn
status: complete
completed: 2026-10-06
---

# Quick Task 261006-mkn Summary

The two Control Tower `forceTimeout` tests mocked `db.query`, but the service now uses `withTransaction` through `db.connect`; their mock IDs therefore reached the real validation database's UUID columns. Added test-local transactional clients that model offered-row reads, expiry updates, and rollback, while retaining the cancellation/cascade and 409 assertions.

## Verification

- Isolated `forceTimeout` cases — 2/2 passed.
- Full `control-tower.test.ts` — 7/7 passed.
- `npm run build:api` — passed.

No production code, user data, or staged state was changed. No files were staged or committed.
