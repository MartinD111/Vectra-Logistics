---
phase: 3
slug: unified-notion-style-canvas-project-pages
status: approved
reviewed_at: 2026-10-05
shadcn_initialized: false
preset: none
created: 2026-10-05
workstream: workspace-notion-ai-rework
---

# Phase 3 — Project Page UI Design Contract

## Sources, Evidence and Bounded Slice

This supplements, and does not replace, approved `03-UI-SPEC.md` for mini programs. Locked sources: active workstream STATE, ROADMAP, REQUIREMENTS and the user's acceptance of project-page Notion renovation. Shared STATE remains a stale planning snapshot; this document does not claim phase completion.

Code evidence: `LivePageCanvas.tsx` already renders registry editors in place, but uses `grid-cols-6` with inline `gridColumn`, off-canvas hover-only tools, an absolute settings window with a fixed click-blocking backdrop, and a portaled plus insertion window. `SlashMenu.tsx` supplies a caret slash palette and a separate plus search popup. Project page route owns a serialized `SaveQueue` for header/config changes, session identity remounts, best-effort navigation flush and dirty-exit warnings. `PageConfig` stores ordered blocks with IDs and full/half/third spans; nested columns/toggles and widgets have their own renderers.

Immediate slice: top-level project-page canvas chrome, responsive saved-span display, inline plus insertion/settings, discoverable block selection and keyboard/touch structural actions, with compatible config history and unchanged autosave safeguards. Keep rich-text editing and existing caret slash behavior; do not replace every widget with a second preview or edit-mode window.

Not included: redesigning all domain widgets/dialogs, cover/icon picker UX, client-page creation, deeper nested block editor commands, rich-text caret split/merge semantics, project-page AI copilot or global navigation. Existing embedded mini-program functionality remains unchanged. Any incomplete history/accessibility behavior in those excluded surfaces must be reported, not hidden behind a full Phase 3 completion claim.

## Design System

| Property | Value |
|----------|-------|
| Tool | none — existing manual Tailwind system |
| Preset | not applicable |
| Component library | Existing React 18/native controls, existing dnd-kit only where retained |
| Icon library | Existing lucide-react, decorative icons hidden from assistive technology |
| Font | Existing Inter; existing monospace only inside code widgets |

No new shadcn/library/registry. Initialization gate is resolved by the locked existing-library constraint. Reuse `pageBlockRegistry`, `PageBlockSettings`, `EditableRichText`, current block factories and route-owned persistence. Do not apply the global `saas-card` hover-shadow/transition-all wrapper to canvas rows or inline settings.

## Spacing Scale

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon gaps |
| sm | 8px | Tool gaps and insertion spacing |
| md | 16px | Mobile gutters, inline panels and grid gaps |
| lg | 24px | Desktop gutters and section spacing |
| xl | 32px | Header-to-canvas separation |
| 2xl | 48px | Empty state breathing room |
| 3xl | 64px | Maximum page vertical padding |

Exception: 44px minimum action hit targets for touch and keyboard discoverability; a justified multiple of four, not a new spacing token. Borders and 2px focus rings are decoration. Remove the unconditional route `pl-10` hover-gutter reservation once tools move in flow; no negative-left essential controls.

## Typography

| Role | Size | Weight | Line Height |
|------|------|--------|-------------|
| Body / inline search | 16px | 400 | 1.5 |
| Labels / tools / status | 14px | 400 or 600 | 1.5 |
| Section / block chrome heading | 20px | 600 | 1.2 |
| Document title reference | 28px | 600 | 1.2 |

Exactly four sizes/two weights for new chrome; this does not force a global rewrite of existing cover icons or embedded headings. No 10px width buttons, uppercase micro-labels or truncated essential descriptions in the new insertion/settings flow.

## Color

| Role | Light | Dark | Usage |
|------|-------|------|-------|
| Dominant (60%) | #ffffff | #0f172a | Continuous page document |
| Secondary (30%) | #f8fafc | #1e293b | Quiet in-flow settings/insertion backgrounds |
| Accent (10% maximum) | #15803d | #4ade80 | Selected-block marker, focus and active insertion/width option |
| Destructive | #b91c1c | #f87171 | Remove/error feedback only |

Accent reserved for selection marker, visible focus ring, active insertion option, selected width and Retry save. Ordinary tool buttons remain neutral. Body text is slate-900/slate-100; secondary copy slate-600/slate-300; borders slate-200/existing dark.border. Green and red always have text/semantic state, not color-only meanings. Existing domain charts and cover gradients are outside this chrome color budget.

## Layout and Compatibility Contract

1. The page header plus editable document is the visual anchor. No canvas-wide framed card, duplicated preview, permanent inspector rail or edit/view toggle. Default rows are transparent and shadowless; functional table/map/upload boundaries may remain.
2. Preserve persisted block order, IDs, spans, nested children, unknown supported fields and PageConfig version. Do not flatten saved columns, force every saved span to full, or rewrite layout merely on opening the page.
3. At widths below 768px top-level blocks display full-width in one column regardless of saved span, without persisting that visual adaptation. At 768px and above preserve full/half/third relationships with a responsive grid or equivalent layout. Scope CSS grid-column rules by breakpoint rather than allowing current inline span declarations to override the mobile rule. `min-width:0` and bounded internal horizontal scroll prevent whole-page overflow.
4. Settings open only through explicit Edit block, not mere selection. Exactly one top-level row has an in-flow settings region at a time, below its content. Use a separator and quiet background, not an absolute 288px window, click-blocking backdrop or dialog. Width choices and existing kind settings appear here with persistent labels. Closing commits no special Save action; edits already go through onChange/autosave.
5. Offer in-flow insertion before the first top-level block, after each block and at the document end. The palette expands at the requested array position, full available width, without a fixed backdrop or detached mini window. Collapsed affordances must not consume full grid rows between half/third blocks; only an invoked palette spans a full row. Preserve saved span values/order.
6. Keep the caret-anchored slash palette as a lightweight transient command menu: it is not a preview/settings window. Do not expand this slice into rewriting mention handling or every nested palette. Both slash/plus paths must retain the existing content-cleanup and conversion behavior.
7. Selected/focus-within block tools are visible in the flow; tools remain visible on coarse-pointer devices. Selection has a narrow border and accessible name. Every essential action is keyboard/touch reachable; no hover-only delete/settings/width controls or toolbars overlapping editable text.
8. Show ordinary block content directly via registry editors. Unsupported/missing registry blocks receive an identifiable message while stored configuration is retained; do not silently delete their data.

## Interaction, Focus and History

- Plus opens a labeled Search blocks input, groups existing supported items and descriptions, and focuses search. Use native option buttons with Tab/Enter and Escape, or complete combobox/listbox semantics with active-descendant arrow navigation; no incomplete menu roles. Closing restores focus to the originating insertion control. New blocks focus their meaningful editor, otherwise the row selection control. Empty state includes both writing and an always-visible Add block path.
- Existing rich-text slash at block start/after whitespace retains its keyboard selection, sanitization and cleanHtml behavior. Guard IME composition, and do not intercept slash in code, URLs or unrelated inputs. On empty-text conversion preserve the host ID if practical; insertion creates a fresh ID. No global slash shortcut stealing text input.
- Row structural selection controls offer ArrowUp/ArrowDown adjacent-row focus and Enter to open settings. Escape inside settings closes and returns focus to Edit block. Native text/textarea/select key behavior remains untouched. Delete/Backspace remove only from the structural target, never descendant contentEditable or input fields.
- Explicit Move block up/down buttons provide the complete reorder alternative; disabled boundaries are visible. Retained drag is handle-only and supplementary, so text selection is not hijacked. Drag overlay uses a lightweight title/placeholder, not a second live widget capable of duplicate requests or effects.
- Removal focuses next row, otherwise previous row, otherwise empty insertion control. Reorder retains the initiating block focus. One polite status region announces structural results; no per-keystroke announcements or unexpected response-driven focus jumps.
- Provide configuration Undo/Redo for top-level add/remove/move/span/settings edits in memory, with one atomic structural action per transaction and grouped field edits. New edit after Undo clears Redo; reset on page/project/user/company identity change. Undo/Redo feeds the same autosave path and must not revive an older Saved indicator. Native text-input undo remains native unless deliberately integrated; disclose that limitation. Header metadata and external widget mutations are not promised reversible by this bounded config history.
- If history is deferred by implementation, removal instead requires an inline Remove block / Keep block confirmation before committing, and the delivered slice must explicitly be reported as lacking full CANVAS-04. Never advertise Undo to restore removal unless that path exists and is tested.

## Copywriting Contract

Existing English UI language is retained.

| Element | Copy |
|---------|------|
| Primary creation CTA | Add block |
| Positional CTA | Add block here |
| Palette label / heading | Search blocks / Choose a block |
| Empty heading | Start your page |
| Empty body | Start writing, type / for commands, or add a block below. |
| Empty search | No blocks match your search. Try another name. |
| Settings action | Edit block / Close settings |
| Width label / options | Block width / Full width / Half width / Third width |
| Mobile width help | Blocks fill the screen on small displays. Your saved width is unchanged. |
| Reorder actions | Move {block name} block up / Move {block name} block down |
| Removal action | Remove {block name} block |
| Reversible removal feedback | Block removed. Undo to restore it. |
| Inline fallback confirmation | Remove this block from the page? / Remove block / Keep block |
| Unavailable block | This block is unavailable. Its saved configuration is retained. |
| Saved-state labels | Unsaved changes / Saving… / Saved |
| Save error | Changes could not be saved. Your draft is still here. Retry saving. |
| Save retry CTA | Retry save |
| Lazy-load error | This block could not be loaded. Retry loading. |

Destructive confirmation: single-block removal is immediate only with working configuration Undo; otherwise the inline fallback confirmation is required. Removing a block removes page configuration, not underlying clients/loads/records. Existing page deletion or widget domain mutations retain their existing separate workflows and are not represented as reversible by canvas Undo.

## Persistence, Errors and Performance

Preserve route-owned serialized SaveQueue, failed dirty patch retention, retry, revision/savedRevision feedback, user/company/page identity scoping, ordered navigation flush and guarded late mutation callbacks. Do not create a second save path or bypass merge of header_settings. Block updates are immediate local edits; save status becomes Saved only after the matching successful server acknowledgement. Error feedback is non-blocking, role=alert on new failures, and Retry save has a 44px target.

Keep autosave for pages, unlike mini-program manual Save draft. Do not add misleading Save draft buttons to this surface. Maintain dirty browser-exit warning and best-effort flush; never claim guaranteed hard-exit persistence or store sensitive drafts in localStorage without a separate design.

Do not re-mount every editor on selection/settings changes or overwrite focused uncontrolled rich text from rerenders. Preserve DOMPurify trust boundaries, nested/mention context and lazy widget loading. Settings/insertion transition only opacity/color when helpful; honor reduced motion. Existing heavy widget performance/backend enforcement is not changed or certified by this chrome renovation.

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| Existing local page registry | Existing content/widget factories used by current canvas and settings | Source inspected 2026-10-05; local reuse only, no new third-party components fetched |
| shadcn official | none | Not applicable — existing manual design system locked |
| Third-party UI registry | none | Not applicable — none requested or installed |

This does not certify existing embedded widget security or authorize AI-generated plugin installation.

## Verification and Remaining Work

Test existing mixed full/half/third fixtures with nested columns/toggle children; resize 360px/768px/1440px, save/reopen and confirm no layout/schema rewriting. Test plus insertion beginning/middle/end, slash conversion/content retention, empty page and focus after the last removal. Keyboard/touch tests cover selection, settings close/Escape, reorder boundaries, native text selection and history or truthful removal confirmation. Exercise rapid text plus header edits, failed retry, pending save during undo/navigation and identity change; verify no false Saved state or stale overwrite. Check dark/light focus/overflow and lazy widget errors. Run targeted tests/typecheck/lint/build; browser evidence is required before claiming visual/a11y verification.

Remaining: deeper nested editing/history, complete rich-text split/merge/caret navigation, header icon/cover accessibility, domain dialogs, optional advanced inspector/mobile sheet, project-page AI and global navigation/a11y polish. The approved mini-program UI-SPEC is unchanged.

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: FLAG — collapsed insertion must preserve adjacent saved spans; addressed above and verified with same-Y browser measurements
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** independent gsd-ui-checker APPROVED on 2026-10-05; Visuals FLAG addressed by the collapsed-affordance rule above. Approval covers this bounded contract, not implemented/browser verification.
