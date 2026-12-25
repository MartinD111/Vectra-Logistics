# Workspace MVP 110A

Approved implementation, 2026-12-24. Baseline e0e554b with existing uncommitted CRM, dispatch, shared overlay, icon and planning changes. Preserve them. Global GSD context, no worktree switching. Only the coordinator stages scoped paths and owns planning files.

## Parallel delivery

1. A owns the project page route, loading and retry states, save/recovery, page tests. Verify navigation, rejected loads, late responses and durable edits.
2. B owns the project overview, mini program creation with project and workspace scope, embedding and player navigation. Reuse scoped AI intent and explicit review.
3. C owns automations and workflows. Verify manual snapshot execution, retry, pause, failure handling and ownership against isolated data.
4. Coordinator owns end-to-end integration, isolated test infrastructure, AI availability, export verification, backup/restore and regression gates. Recheck all handoffs together before acceptance.

## Acceptance

Authenticated project, AI page review and manual edit, save and reopen, AI-authored project program, two XLSX files matched by VIN, three vehicles on two wagons totalling 3700 kg, exported results, manual workflow history and safe recovery. No cross-identity data exposure. Run focused and broad tests, typechecks and isolated build. Distinguish controlled tests from configured provider and operator acceptance. Keep 110B, the 97.11-09 real-process checkpoint and public release separate.
