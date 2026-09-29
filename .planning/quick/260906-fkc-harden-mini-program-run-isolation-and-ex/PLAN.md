---
status: planned
date: 2026-09-06
workflow: gsd-quick
---

# Mini program isolation and execution correctness

The production audit identified cross-project run writes, an invalid generated program identifier, browser-thread code execution, silently ignored transform failures and broken output materialization. This bounded slice repairs these concrete faults.

1. Scope program-run creation, lookup, updates and metric references to the authorized project and company. Validate metric input and verify rejection without writes; cover repository predicates and services with regression tests.
2. Run v2 custom code and plugins sequentially in cancellable workers served with restrictive CSP. Fail visibly on errors, prevent stale async output, collect actual inputs, execute approved steps once, and persist successful runs only after execution. Persist generated blueprints to obtain real program IDs. Correct export and collection output contracts.
3. Run affected backend tests, frontend evaluator/worker tests and TypeScript checks. Record evidence and outstanding audit findings in SUMMARY and AUDIT. Root coordinates global state updates and commits; no branch switching or shared-state edits in this subtask.

Acceptance: foreign run/program references return 404; same-project usage works; approval executes rather than skips a step; transform exceptions fail visibly; code executes only in worker for mini programs; cancelled or superseded output cannot be exported; result export and record creation use existing APIs.
