---
id: 261024-fh9
status: complete
completed: 2026-10-24
---

# AI-only authoring and Toyota reference analysis

Mini Program creation/configuration now goes through AI. Removed the slash palette, plugin authoring entry, manual metadata/settings, block reorder/delete actions and their structural shortcuts. The working preview retains runtime input/form/output controls and keyboard-accessible selection; selecting a block sets the AI scope, and Enter or the contextual AI button focuses feedback. Operation JSON editing is absent from the Mini Program workflow; the shared project-page copilot retains its existing behavior.

The AI conversation no longer remounts on each opener action. Conversation, attachments and unsent feedback survive target changes and hide/reopen. An explicit intent version still aborts obsolete work, clears a captured proposal/plan and focuses the composer when requested. Passive selection does not steal runtime-input focus. The planner receives the selected target's ID/name, and generation/application retain the existing selected-target and revision guards. The visible scope is shown above the conversation. Save/publish and shared Undo/Redo remain explicit host operations.

`261024-fh9-TOYOTA-REFERENCE.md` maps the actual supplied HTML, including VIN join, grouped totals, T1 rules, sequence split, damage fields, five workbook variants, email text and draft/final history. It defines five generic capability slices and a synthetic numerical acceptance fixture. This is a static reference analysis and implementation proposal; the runtime capabilities are not implemented by this quick task. The reference does not implement TXT exports. Root product priorities and the 97.8 context record the user's new AI-only authoring decision.

## Verification

- 61/61 focused web tests passed across 7 files. Includes no manual authoring controls/shortcuts, AI apply/undo and stale-revision safety, selected target changes during generation and after review, retained conversation/CSV attachment/unsent feedback, unchanged page copilot, malformed planning JSON recovery and bounded generation repair.
- `npx tsc --noEmit --incremental false -p apps/workspaces/tsconfig.json` passed.
- `npm run build:workspaces` passed, including type validation and static generation.
- Scoped lint passed with three existing hook warnings (`auth.user`, and the review scroll effect dependency/expression); no new lint error.
- `git diff --check` passed. Existing CRLF notices are Git normalization notices.
- No authenticated browser/provider UAT was performed for this change; no server was listening on local port 3001 during verification. No program was saved, published or sent through a real AI provider by this task.

## Continuity

Source remains uncommitted alongside the pre-existing interdependent Mini Program changes, including workflow/attachment code and AI patches. An isolated complete source commit would need to include earlier work in the same modules; unrelated existing changes were preserved. Planning files created by this task can be committed independently. No Phase 97.8/97.10/108 acceptance or production release gate is closed.

Next functional task: write an executable plan for named two-input datasets and declarative key-based lookup, extending the existing block/validation/evaluator/AI contracts together. Then verify prompt → proposal → explicit acceptance → real evaluation → WAG export on the synthetic fixture before claiming that slice works. Remaining group/rules/layout/workbook/history slices are documented, not implemented.
