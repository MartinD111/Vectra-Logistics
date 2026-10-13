---
status: awaiting_human_verify
trigger: "Continue — approved Notion-style implementation"
created: 2026-10-04
updated: 2026-10-04
---

# Mini program duplicated editor / preview

## Symptoms
- Expected: a single continuous document with inline insertion and contextual settings, reversible edits and accessible structural controls.
- Actual: separate left block list/settings and framed right interactive preview duplicate each block and create window-in-window editing.
- Reproduction: open any v2 program editor; compare ordered block list with right preview.
- Timeline: original layout. User explicitly approved replacing it.

## Current Focus
hypothesis: duplicated interaction surfaces and modal-like card framing make simple block editing unnecessarily indirect.
test: bounded single-canvas replacement with history/dependency/insertion regressions, typecheck/lint/build and subsequent browser checks.
expecting: one rendered instance of each block, inline searchable insertion at exact boundary, visible keyboard/touch controls, compatible saved format.
next_action: user reviews actual authenticated program flow; real provider/save-reopen, full project-page adoption and inline AI operation review remain. Integrated root production build and automated checks passed.
reasoning_checkpoint:
  hypothesis: duplicated lists/previews and automatic settings create indirect editing, while separate AI undo prevents coherent reversible configuration changes.
  confirming_evidence:
    - Builder maps config.blocks twice around one RuntimeProvider and automatically renders selected settings in a separate card.
    - BuilderView stores beforeAi separately from config; structural changes have no history.
  falsification_test: actual component callback tests count one BlockView per row and exercise insertion/settings; pure command/history tests check dependency moves, reference undo, grouping and snapshot-save behavior.
  fix_rationale: one row sequence and one configuration history unify structure, metadata and AI edits without changing persisted schema/runtime APIs.
  blind_spots: root completed synthetic browser focus/structural/360,768,1440 layout checks; authenticated DB save-reopen, dark mode and full a11y audit remain. Embedded renderers retain existing functional styling and AI modal is transitional.

## Ownership
- Debugger owns MiniProgramBuilder.tsx, MiniProgramBuilderView.tsx, new editor history/command helpers and tests only.
- UI contract: .planning/workstreams/workspace-notion-ai-rework/phases/03-unified-notion-style-canvas/03-UI-SPEC.md, independently approved.
- Preserve source JSON fields/IDs, runtime freshness protections, existing save semantics and other dirty user changes.
- No commits, new dependencies, deployments, shared STATE/CRM roadmap writes or global style rewrite.

## Resolution
root_cause: duplicated builder/list and separate live-preview surface.
fix: one document with labeled metadata, one runtime provider/renderer instance per known block, searchable inline insertion at all boundaries, explicit inline settings, accessible structural targets/44px controls, dependency-safe arrows and disclosed source repair. One 100-entry config history groups single-field edits for 400 ms/blur and includes metadata/AI/structure. Session-keyed view guards async saves and preserves newer dirty snapshots with retry.
files_changed: apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx, MiniProgramBuilderView.tsx, MiniProgramBuilder.test.ts; apps/workspaces/src/lib/miniProgram/editorCommands.ts, editorCommands.test.ts
verification: node scripts/test-web.mjs MiniProgramBuilder.test editorCommands.test passes 5/5. Canonical npm run typecheck:web passes; scoped Next lint passes with no warnings and scoped git diff --check passes. Parent separately reports live browser single sequence/sample table-copy/settings/slash/focus, 360px/768px overflow checks, undo/redo/removal/source move rejection, failed save+retry. Successful backend persistence/save-reopen not certified. This is a mini-program vertical slice, NOT completion of project-page adoption, full Phase3, or inline AI diff workflow.

## Evidence
- timestamp: 2026-10-04
  finding: source-stable notification sent after lint/typecheck; parent browser review requested section instead of nested main and config identity fastpaths, both implemented before final regression run.
- timestamp: 2026-10-04
  finding: helper tests verify 400ms/blur history grouping,100 cap,redo clearing, dependency rejection, source removal+undo links, AI/metadata shared stack and unchanged IDs/custom fields.
- timestamp: 2026-10-04
  finding: actual component callback harness verifies one provider/debounce200,one BlockView per known row, selection not auto-settings, dedicated slash/no-results/exact middle insertion, snapshot-save dirty state,undo/redo,native undo untouched,retry and changed-token stale save rejection. Browser focus/layout evidence is parent-owned rather than inferred from harness.
- timestamp: 2026-10-04
  finding: no runtime/lazy/navigation/shared state/CRM changes, no libraries, commits or deployment. Transitional AI modal and embedded renderer styles retained.
- timestamp: 2026-10-04
  finding: root integrated 67/67 frontend tests,11/11 targeted API tests, all frontend typechecks, API build, workspace lint and production build passed. Updated existing settings copy from obsolete preview references to input-block sample instructions. Synthetic browser route removed; dev service and browser tab closed.
- timestamp: 2026-10-04
  finding: final review corrected last-block deletion focus to run after the new empty-document insertion target commits, instead of focusing a soon-to-unmount control. Targeted builder/history/runtime6/6 rechecked after patch. Reorder currently focuses the structural row target, not its initiating arrow; accessible but a remaining contract-polish difference. The last-block focus patch has not had a separate live browser replay.
