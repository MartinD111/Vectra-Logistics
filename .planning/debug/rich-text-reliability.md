---
status: investigating
trigger: "Audit custom contentEditable rich-text reliability: IME, composition, slash and mention races, selection, sanitization, persistence and accessibility."
created: 2026-10-05
updated: 2026-10-05
---

# Rich-text Editor Reliability

## Symptoms

- `EditableRichText` is a custom uncontrolled contentEditable editor.
- It must not turn normal text, pasted content, code, URLs, selection changes, or IME confirmation into accidental slash commands.
- Sanitization and commit behavior must be consistent across edit, mention insertion, slash conversion, rendering, and persistence.

## Current Focus

hypothesis: "The editor has composition and stale-async protections, but selection/blur and sanitization edge cases may still lose content or leave menus active."
test: "Inspect command detection and commit lifecycle; add targeted regressions before narrow corrections."
expecting: "No command interception during composition or invalid selection, no stale mention response, and sanitized persisted HTML without disrupting normal typing."
next_action: "Gather initial evidence from editor, menus, renderer sanitization and tests."

## Evidence

- timestamp: 2026-10-05
  finding: `EditableRichText` intentionally owns an uncontrolled DOM surface. Its hydration, commit, slash-selection, and read-mode renderer paths all use DOMPurify with the same `data-mention-type` and `data-mention-id` allowlist. Pasted text does not open either command menu because only a typed keydown arms a pending trigger; changing selection or node closes an active menu.
- timestamp: 2026-10-05
  finding: Existing IME handling bypassed menu keydown handling, but did not track composition across input events. An input emitted during composition could consume a previously armed command trigger. Mention fetches had a newer-query sequence guard but closing/unmounting did not explicitly invalidate their pending result.

## Applied bounded fix

- Track `compositionstart`/`compositionend`, clear pending slash/mention triggers during composition, and ignore composing input for command activation while retaining its debounced content commit.
- Invalidate mention result effects on close, query change, and unmount as well as with the existing sequence counter.

## Eliminated

## Resolution

root_cause: "Command activation was not guarded over the whole IME composition lifecycle, and mention result cleanup relied only on a subsequent request."
fix: "Added composition-state and input-event guards; mention effect cleanup now suppresses late results."
verification: "`npm run test:web -- EditableRichText.test.ts` — 1/1 passing; regression proves composing '/' cannot open the slash menu."
files_changed: "apps/workspaces/src/components/projectPage/EditableRichText.tsx; apps/workspaces/src/components/projectPage/EditableRichText.test.ts; .planning/debug/rich-text-reliability.md"
limitations: "No authenticated persistence, real browser IME, or full screen-reader pass was available in this focused session. DOMPurify parity was source-audited, not browser-tested."
