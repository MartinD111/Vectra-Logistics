---
phase: 3
slug: unified-notion-style-canvas
status: approved
reviewed_at: 2026-10-04T14:58:35Z
shadcn_initialized: false
preset: none
created: 2026-10-04
workstream: workspace-notion-ai-rework
---

# Phase 3 — UI Design Contract

> One continuous document for mini-program editing and execution. This is a design contract, not evidence that Phase 3 has been implemented or verified.

## Sources and Scope

Locked decisions come from this workstream's `PROJECT.md`, `ROADMAP.md`, `REQUIREMENTS.md`, `STATE.md`, and the user's rejection of the “window in window” pattern. No Phase 3 CONTEXT or RESEARCH artifact exists. Defaults below preserve the existing Inter, Tailwind green/slate and lucide system.

The immediate vertical slice is the v2 mini-program editor: one ordered block canvas, inline insertion and settings, keyboard/touch structural actions, configuration undo/redo, and existing save/publish behavior. It removes the duplicated list and separately framed live preview. It must not silently turn the document into a non-interactive mockup: inputs, data previews and explicit output actions remain usable in the same block rows.

Full project-page canvas adoption, shared rich-text command semantics, contextual mobile sheet, navigation cleanup and inline AI patch review remain separately planned work. Keeping a legacy AI modal temporarily is a transitional limitation, not completion of AI-01 or the full no-nested-window milestone. Do not make Phase 3 success claims from this slice alone.

## Design System

| Property | Value |
|----------|-------|
| Tool | none — manual existing Tailwind components |
| Preset | not applicable |
| Component library | Existing React 18 components and native controls; no new component library |
| Icon library | Existing lucide-react; decorative icons are hidden from assistive technology |
| Font | Existing Inter from `src/app/layout.tsx`; existing monospace fallback for code only |

No `components.json` was found in the workspace app. The shadcn initialization gate is resolved by the explicit implementation constraint to retain the existing libraries; no installation, preset, external registry or additional dependency is authorized by this contract.

Reuse `BlockView`, `BlockSettings`, the current block/plugin registries and a single `RuntimeProvider`. Do not wrap the canvas or every row in `saas-card`: its hover shadow and `transition-all` recreate floating windows and unnecessary paint work. Native file/textarea/select/button semantics take priority over custom role emulation.

## Spacing Scale

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon/label gap and compact toolbar gap |
| sm | 8px | Block heading gap and insertion line spacing |
| md | 16px | Row content padding, mobile page gutter and settings field gap |
| lg | 24px | Desktop document gutter and gap between functional sections |
| xl | 32px | Title-to-document spacing |
| 2xl | 48px | Empty state padding and separation of major sections |
| 3xl | 64px | Maximum top/bottom breathing room on large screens |

Exceptions: 44px minimum touch-target dimensions; 32px minimum desktop icon-button dimensions. Both are multiples of four. Use a 16px icon inside these targets, not a 16px hit area. Non-layout decoration may use a 1px border and 2px focus ring. Do not reserve a large blank preview pane.

## Typography

Exactly four text sizes and two weights apply to new canvas chrome. Existing embedded renderers are not globally restyled in this slice.

| Role | Size | Weight | Line Height |
|------|------|--------|-------------|
| Body | 16px | 400 | 1.5 |
| Label / status / toolbar | 14px | 400 or 600 | 1.5 |
| Block heading | 20px | 600 | 1.2 |
| Document title | 28px | 600 | 1.2 |

No uppercase micro-labels, 9–11px origin badges, black-weight title, or extra preview title in the new chrome. Metadata and long block titles wrap; overflow ellipsis is reserved for bounded toolbar items with a full accessible name. Form labels are persistent labels, not placeholders alone.

## Color

| Role | Light | Dark | Usage |
|------|-------|------|-------|
| Dominant (60%) | `#ffffff` | `#0f172a` (`dark.bg`) | Continuous document surface |
| Secondary (30%) | `#f8fafc` | `#1e293b` (`dark.card`) | Quiet settings inset, toolbar hover and surrounding shell |
| Accent (10% maximum) | `#15803d` (`primary.700`) | `#4ade80` (`primary.400`) | Active selection marker, focus ring, inline insertion affordance and primary save action |
| Destructive | `#b91c1c` | `#f87171` | Remove action and error copy; never routine block labels |

Use `primary.600` as the filled Save draft button background with white text; use darker `primary.700` for small green text on white. Body text is slate-900 / slate-100; secondary text is slate-600 / slate-300. Borders are slate-200 / existing `dark.border`. Selection has a narrow accent border plus an explicit selected state, not a solid green card.

Accent reserved for: selected-block marker, visible keyboard focus, hovered/focused insertion control, Save draft and a selected palette option. Other buttons are neutral by default. Status and error messages include text or icons so color alone never carries meaning. Retain existing green tokens; do not add an AI gradient or different palette to this slice. The 60/30/10 split is a visual balance target, not a mandate to fill 10% of the page green.

## Layout Contract

1. Keep the existing application shell. Inside it, render a single `main` document region, centered up to 1152px wide. Use 16px gutters below 768px and 24px above. No fixed 380px builder rail or builder/preview column pair.
2. Render title and subtitle as directly editable labeled fields in one document header. Do not repeat the same title in a second metadata card. Header actions may wrap to a second row; do not cause viewport-level horizontal scrolling.
3. Render one ordered block sequence. Each row contains a compact kind/title header, selected-row structural actions, its actual interactive content or process summary, and on-demand configuration directly below that row. Input blocks show their real input; output blocks show their real result/actions; process blocks show a plain-language summary and their inline editor when requested.
4. Default block wrappers are transparent, with no shadow and no rounded outer “window”. A table/file dropzone may keep a functional border. Nested settings are a quiet inset with a separator, not an independently framed preview card.
5. Selection alone does not open settings. `Edit block` opens the selected row's inline configuration; selecting a different block closes the old editor and preserves committed draft values. Exactly one row's configuration is open at a time. Closing settings does not discard edits.
6. Insertion controls exist before the first block, between blocks and after the last. On pointer devices they may be visually subdued but remain visible when focused; the final `Add block` is always visible. On coarse-pointer devices, controls and the selected-row toolbar are persistently visible. No action requires hover.
7. Below 768px all block content is one column. Toolbar actions wrap; settings fields stack if their two-column content would become cramped. Tables/code may scroll horizontally within their own labeled region, never the whole page. No six-column minimum.

An advanced inspector may be added later only on explicit `Advanced settings`. It is closed initially and must not substitute for ordinary inline editing. At mobile width it is a modal sheet with focus containment, a visible Close button, Escape support and focus restoration. Do not introduce a sheet in the initial slice if inline settings cover the same task.

## Component and Interaction Inventory

| Component | Required behavior |
|-----------|-------------------|
| Document header | Title/subtitle fields, save status, Undo, Redo, Save draft, secondary Publish, clearly labeled Open saved version |
| Block row | Stable persisted ID, identifiable heading, focusable structural selection target and accessible selected indication |
| Inline insertion | `Add block here` button; opens a searchable palette anchored to that exact insertion position |
| Block palette | Search input, Input/Process/Output/Layout/Plugins groups, descriptions, empty search feedback; no arbitrary HTML execution |
| Block toolbar | Edit block / Close settings, Move up, Move down, Remove block; disabled first/last movement boundaries |
| Inline configuration | Existing kind-specific settings, persistent form labels and source references limited to valid earlier blocks |
| Runtime feedback | Row-local loading/error/status; no full-canvas spinner or reset on each character |
| History controls | Explicit buttons plus guarded keyboard shortcuts; both configuration and structural changes are reversible |

### Insertion, Selection and Focus

- Clicking `+` or entering `/` in the dedicated insertion prompt opens the same palette. Do not intercept slash in a textarea, code/HTML field, pasted data, file path or composition session. Slash is an insertion command, not a global text hijack.
- Palette search keeps focus in the search field. ArrowDown/ArrowUp move an active option; Enter inserts it; Escape closes without mutation. Use a combobox/listbox relationship if implementing active-descendant navigation; otherwise use a labeled search field followed by ordinary focusable buttons. Do not mix incomplete menu/listbox roles.
- New blocks receive fresh IDs from existing factories and appear at the selected insertion boundary, not always at the end. Focus the new block's first meaningful editable field, or its row-selection target if it has no editable field. Empty layouts do not steal focus to a unrelated control.
- Focusing a row's structural target selects the row. ArrowUp/ArrowDown there select adjacent rows. Tab follows the native order into its tools/content. Enter there opens settings; Escape closes settings and restores focus to that row target. Enter inside a textarea keeps its native newline; Arrow keys in native controls keep native behavior.
- Backspace/Delete removes a selected block only from its structural target, never from descendant inputs/editable content. An insertion prompt's Backspace when already empty focuses the preceding row; it does not delete it immediately. Deletion focuses the next row, then the previous row, then the empty-state insertion button.
- Move up/down are the complete touch and keyboard alternative to drag. A drag handle, if retained, is supplementary, never the only reorder path. Moving retains selection and restores focus to the moved row's initiating control.
- Moving/removing a block must not silently produce a forward or dangling data-source reference. Reject a move that invalidates explicit dependencies with actionable feedback, or require a clearly disclosed repair. Removing a source clears dependent explicit references using the existing compatible behavior and announces the effect; Undo restores both source and references.

### Undo / Redo

- One document history owns add, update, remove, reorder, metadata edits and applied AI drafts; no separate “Undo AI changes” stack. Store history only in editor memory, not in persisted configuration or a new server schema.
- Undo and Redo buttons have accessible names and disabled states. Structural-target shortcuts are Ctrl/Cmd+Z for Undo and Ctrl/Cmd+Shift+Z for Redo, with Ctrl+Y accepted on Windows. Do not intercept ordinary native text-input undo unless a deliberate text transaction integration exists; canvas buttons remain available while typing.
- A new edit after Undo clears the redo branch. Selection, palette state, runtime results and saving indicators are not undo entries. Group contiguous edits to the same field into one transaction after 400ms idle or field blur; structural operations are immediate separate transactions. Keep at most 100 completed transactions per mounted document.
- History resets when program or user/company identity changes. Undo/Redo changes the draft, not the saved snapshot: after undoing saved content to different content, status becomes Unsaved changes. An in-flight save cannot relabel a newer undo/redo state Saved.

## Copywriting Contract

Use English labels in the existing English workspace UI; do not introduce partial Slovenian localization. These labels are defaults consistent with existing save semantics.

| Element | Copy |
|---------|------|
| Primary CTA | Save draft |
| Secondary publication CTA | Publish |
| External saved run | Open saved version — accessible description: Opens the last saved version in a new tab |
| Inline insertion | Add block / Add block here |
| Palette prompt | Search blocks… |
| Insertion hint | Type / to add a block |
| Empty state heading | Start your mini program |
| Empty state body | Add an input, a processing step, or an output. Edit and try each block here. |
| Empty search | No blocks match your search. Try another name. |
| Input waiting | Add sample data to see results. |
| Settings toggle | Edit block / Close settings |
| Processing waiting | Updating results… |
| Result limit | Showing {visible} of {total} rows |
| Save state | Unsaved changes / Saving… / Saved |
| Save error | Changes could not be saved. Your draft is still here. Try again. |
| Save retry action | Retry save |
| Evaluation error | Results could not be updated. Check this block's settings and try again. |
| Lazy-renderer error | This block could not be loaded. Retry loading. |
| Invalid reorder | This move would place a block before its data source. Move its source first. |
| Remove feedback | Block removed. Undo to restore it. |
| Source removal feedback | Source block removed. Dependent blocks now use their previous input. Undo to restore the source and links. |
| Undo / redo feedback | Change undone. / Change restored. |
| AI unavailable, later integration | AI is not available in this workspace. Ask an administrator to enable it. |

Destructive confirmation: ordinary single-block removal is immediate and reversible via Undo; do not add a blocking modal for every deletion. Remove uses a neutral icon until hover/focus, a specific accessible name such as `Remove Table block`, and announces removal. Bulk replacement/removal, publication status changes or future persisted-record deletion require their own explicit confirmation design; this slice adds none. Undo cannot restore deleted server records, so do not reuse its promise for record-delete actions.

## Loading, Persistence, Freshness and Errors

- Preserve the 200ms runtime edit debounce. Content/selection updates are immediate; runtime computation follows after the pause. Display-only changes should not trigger pipeline work. Cancel/ignore obsolete asynchronous evaluations on new input, unmount and session change.
- While updating, retain the last successful rows for read-only viewing and mark the relevant region `aria-busy` with Updating results… . Do not display old rows as current. Copy, export, document generation and any mutation consume only a fresh result and are disabled until it is ready; include a visible explanation, not only lower opacity.
- A hard evaluation error removes or clearly invalidates stale actionable output. Surface the problem beside the affected row where known; a document-level summary may point to it. Errors do not erase the editable block configuration or uploaded sample state.
- Lazy renderers reserve a small bounded region with `Loading block…`, then expose Retry loading on failure. Never block title editing or unrelated blocks for a failed chunk.
- Saving is explicit for mini programs in this slice; do not imply autosave. A successful request marks only its submitted snapshot saved. Edits made during Saving remain dirty. Failure preserves the draft and exposes Retry save. Keep current navigation-loss warnings; do not claim hard browser-exit persistence is guaranteed.
- Header status uses a polite live region and is not re-announced for every keystroke. New errors use `role="alert"` once; no continuous alerts from unchanged errors. Runtime labels are separate from save labels.
- Program/user/company identity changes reset draft-specific UI, history, request sequence and previous-result state. Async replies from the old identity cannot update the newly opened document.

## Compatibility and Safety

Keep the existing `MiniProgramConfig` format, registry kinds, block IDs, plugin manifests and `dataSource` semantics. Selection, history, expanded settings and insertion positions are ephemeral editor state. Opening and saving a legacy v2 document must preserve supported fields not edited by the user. Do not rewrite unknown/unsupported blocks into a different kind; show an identifiable unavailable-block state and retain stored data until explicitly removed.

No new AI provider/model picker, credentials UI or frontend credit-risk enforcement. Built-in code execution and legacy runner security are separate concerns; visual redesign is not evidence that code is sandboxed. Runtime sample files remain runtime inputs, not auto-persisted secrets in config. Sanitize rich text at existing trust boundaries.

## Verification Contract and Remaining Work

Before declaring this vertical slice delivered:

1. Verify a saved v2 fixture with input, transform, output and plugin blocks opens and retains IDs/fields after edit-save-reopen.
2. Add at beginning/middle/end through both visible buttons and slash insertion; verify focus, filtered/no-results palette, Escape and no slash interception in editable content.
3. Keyboard-only and touch workflows can select, edit, move, remove, undo and redo. Verify boundaries, dependency safety, redo-branch clearing and native text-input undo.
4. Enter sample data, edit settings rapidly and verify no stale export/copy while updating, no flickering whole canvas, readable error feedback and latest-result publication only.
5. Save while editing, then undo/redo while the response is pending. Verify status remains Unsaved changes for a different current draft; failed save preserves content and Retry works.
6. Check light/dark layouts at 360px, 768px and 1440px. Confirm no viewport horizontal overflow, no hover-only essential tools and visible focus for every toolbar/palette action. If a modal sheet is added, verify focus containment, Escape and return focus.
7. Run relevant interaction/history regression tests, workspace typecheck, lint and production build. Capture actual browser evidence before claiming visual/a11y validation; static checks alone are insufficient.

Remaining full Phase 3 work: apply the command/selection/insertion contract to project-page blocks; direct rich-text Enter/Backspace/caret-boundary behavior; any advanced inspector/sheet integration; comprehensive existing-page layout compatibility; shared keyboard/touch and history coverage across both document types. Remaining Phase 4 work: inline AI tasks, cancellable requests/timeouts, semantic operation diff, per-change acceptance/rejection and integrated undo. Remaining Phase 5 work: shell/navigation consolidation and full cross-device/accessibility audit.

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| Existing local mini-program registry | Existing built-in blocks and currently installed company plugins | Codebase inspected 2026-10-04; reuse only, no new external package or registry source introduced |
| shadcn official | none | Not applicable — not initialized; existing-library constraint retained |
| Third-party UI registry | none | Not applicable — none requested or fetched |

Existing company plugins are not certified by this UI document; keep the existing runtime/validation trust model. Do not install third-party blocks to implement this contract.

## Checker Sign-Off

- [x] Dimension 1 Copywriting: FLAG — consider Publish program for a standalone action label; existing Publish semantics are clear in context
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved by independent checker for the explicitly bounded mini-program vertical slice, 2026-10-04. Full Phase 3 completion still requires the declared remaining project-page and inspector/sheet work.
