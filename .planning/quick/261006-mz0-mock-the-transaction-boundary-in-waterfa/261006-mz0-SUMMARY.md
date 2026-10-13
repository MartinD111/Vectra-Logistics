---
quick_task_id: 261006-mz0
status: complete
completed: 2026-10-06
---

# Quick Task 261006-mz0 Summary

Added a local transaction client to the tender rejection test, returning an offered tender to the lock query and a rejected row to the update. The real transactional `rejectTender` method commits, cancels its timeout through the test stub, and advances to the next carrier.

## Verification

- Isolated rejection/cascade case — passed.
- Full `waterfall.service.test.ts` — 12/12 passed.
- `npm run build:api` — passed.

No production code or user data changed. No files were staged or committed.
