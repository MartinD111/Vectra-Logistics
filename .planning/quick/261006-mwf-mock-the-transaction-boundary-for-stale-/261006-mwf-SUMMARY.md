---
quick_task_id: 261006-mwf
status: complete
completed: 2026-10-06
---

# Quick Task 261006-mwf Summary

Added a local transaction client for stale acceptance. It returns an expired row to the lock query, allowing the real service to throw its documented 409 and roll back before any tender update or acceptance side effect.

## Verification

- Isolated stale-acceptance case — passed.
- Full `waterfall.service.test.ts` — 10 passed, 2 separate cases remain (D-07 spot withdrawal and tender rejection).

No production code or user data changed. No files were staged or committed.
