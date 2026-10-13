---
id: 261006-k2b
status: complete
completed: 2026-10-06
---

# Block unverified telematics from Mini Programs

Mini Program telematics sources now clear stale input and refuse to feed generated demo snapshots into downstream blocks. Historical fuel/idle, safety, and DTC modes no longer call synthetic endpoints and are marked unavailable in the builder. The source view distinguishes loading, demo, unsupported history, empty, live records, and errors; transient fetch errors offer retry.

Verification passed: 5 focused source tests, 6 Fleet AI tests, Workspaces TypeScript check, and scoped `git diff --check`. The two saved Mini Programs visible in the browser were empty; neither was changed or run, so source behavior was verified with focused tests rather than by adding a test block to user data. No operational records or APIs were changed, and nothing was staged or committed.
