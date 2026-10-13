---
status: resolved
trigger: "Audit and improve deeply nested project-page blocks without flattening, losing nested IDs/fields, or reintroducing modal editing."
created: 2026-10-05
updated: 2026-10-05
---

# Nested Project-Page Blocks

## Symptoms

- The completed canvas renovation deliberately covers top-level blocks only.
- Nested columns, toggle children, insertion, deletion, focus handling, ordering, mobile layout, keyboard navigation, and rich-text commands require a compatibility audit.
- Existing persisted nested children, IDs, unknown fields, and parent-child relationships must survive unchanged.

## Current Focus

hypothesis: "Top-level canvas commands may not preserve or safely address nested children, leaving legacy interaction patterns and potential loss of nested configuration."
test: "Inspect nested renderers and transforms; add focused pure/component regressions before any compatible narrow correction."
expecting: "Nested children retain exact stored fields and identity while direct inline operations remain constrained to valid parent-child relationships."
next_action: "Bounded nested interaction repair complete; rich-text composition and header behavior remain separate sessions."

## Evidence

- Registry nested render closures previously forwarded the top-level slash callback unchanged, so a nested rich-text slash command could address a top-level index.
- Nested lists used a fixed, portaled insert menu with a full viewport backdrop and hover-only sub-44px controls.

## Eliminated

## Resolution

root_cause:
  "Nested registry renderers inherited a top-level slash callback, allowing nested slash commands to act on top-level indices. The nested palette was portaled behind a viewport backdrop and its controls were hover-only and undersized."
fix:
  "Added a sibling-list-only slash command helper and wired a nested callback through the registry. Replaced the nested fixed palette with the existing in-flow palette, added 44px keyboard/touch controls, focus restoration and explicit inline removal confirmation, and made columns stack below md."
verification:
  "node scripts/test-web.mjs canvasCommands.test LivePageCanvas.test EditableRichText.test (11/11 pass); npm run typecheck:web (pass); scoped workspace lint (pass)."
files_changed:
  "NestedBlockList.tsx, ToggleBlock.tsx, ColumnsBlock.tsx, registry.tsx, canvasCommands.ts, canvasCommands.test.ts."
limitations:
  "Nested structural edits are explicitly not covered by the top-level canvas history; confirmation copy states this. Real authenticated save/reopen and browser/screen-reader verification remain unverified."
