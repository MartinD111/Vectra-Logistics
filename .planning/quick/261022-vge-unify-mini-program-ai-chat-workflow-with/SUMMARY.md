---
status: complete
completed: 2026-10-22
---

# Unified Mini Program AI workflow

Replaced independent phase tabs and the keyword matcher with one conversation and a single owned, abortable workflow. The assistant interprets the latest request using recent dialogue and the original brief. Plan-only requests stay in discussion; an explicit build or natural approval progresses through planning, generation, validation and review without extra phase buttons.

The UI now shows activity immediately, with an animated progress message, current step, Stop controls, retained conversation on failure/cancellation, and one contextual next action. Plans, long briefs and detailed diffs are collapsible. A ready result puts Use this draft / Discard / Request changes before the composer. Partial scope is labeled with a requirements count and expandable limitations.

Discussion, planning and generation use the same capability contract. Generation receives exact supported transform shapes/enums, validates all operations against the captured configuration, and performs one bounded repair of invalid output. Provider failures are not retried as validation problems. Review/apply, selection restrictions, revision conflicts, cancellation and unmount protection remain enforced. No automatic application, save or publish was added.

Context packing retains the original brief and latest authored requirements rather than repeated assistant summaries. Recent assistant turns remain available for interpreting answers and natural approvals. Long/escaped inputs, attachments, existing configurations and repair requests stay within API limits. The proposal output allowance now uses the existing backend's 8,192-token maximum.

## Validation

- 50/50 focused tests passed: workflow orchestration, real evaluator execution on fixture rows, bounded repair, cancellation/late replies, retry ownership, context budgets, revision protection and legacy page copilot regression checks.
- Final Workspaces production build and TypeScript validation passed.
- Real workspace AI: Excel/CSV manifest request produced 5 valid operations; Use this draft created 4 blocks with the requested trim/case/filter/table/export settings. Undo returned the temporary tab to the original saved program.
- Real workspace AI: the more complex Toyota/DVH request produced 6 valid operations and explicitly disclosed unsupported lookup/CRUD/TXT/formatted-export/history features as a partial implementation.
- Browser checks also exercised discussion-only planning followed by natural Slovenian approval into 5 valid changes, and Request changes reopening the same conversation composer.
- The original user tab was observed empty before refresh, then refreshed to the new build. Provider checks used a separate temporary tab. No program was saved or published during these checks.

## Scope and remaining work

This repairs the assistant workflow and supported declarative generation. It does not implement the missing runtime capabilities required for the complete Toyota/DVH application (cross-dataset lookup, custom conditional rules, TXT splitting, styled/formula Excel output and persistent domain history). No wider phase UAT or human checkpoint is waived.

Changes remain uncommitted because the worktree already contains interdependent in-progress edits from previous tasks in the same files; unrelated work was preserved.
