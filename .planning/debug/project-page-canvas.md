---
status: resolved
trigger: "do it"
created: 2026-10-05
updated: 2026-10-05
---

# Project-page Notion canvas

## Symptoms

expected: Continue approved Notion-style renovation on project pages with intuitive inline actions and responsive display, preserving data and autosave.
actual: UI scout found fixed six-column mobile grid, off-canvas hover-only tools, absolute settings with page-blocking backdrop and portaled plus insertion.
errors: No new runtime error reported; earlier sluggishness and window-in-window UX are user-reported.
timeline: Existing UI; mini-program renovation previously delivered locally.
reproduction: Open project page, add/edit a top-level block, use a narrow screen or keyboard.

## Current Focus

hypothesis: Canvas chrome and unconditional grid spans cause usability/overflow defects independently of backend business logic.
next_action: bounded local slice complete; authenticated save/reopen and deeper widget/editor verification remain separate follow-up work.
reasoning_checkpoint:
  hypothesis: "Inline gridColumn forces saved spans on small screens while absolute hover controls and modal chrome make editing inaccessible."
  confirming_evidence:
    - "LivePageCanvas uses unconditional grid-cols-6 with inline SPAN_COLS; settings add a fixed backdrop and 288px absolute panel."
    - "Collapsed controls are negative-left/hover-only; insertion uses a portal and DragOverlay renders PageBlockView a second time."
  falsification_test: "Mixed spans must keep one desktop row without grid interlopers, stack on mobile, and structural edits must undo through the existing onChange without mutation of nested fields."
  fix_rationale: "Change only top-level display/control ownership, preserve registry editors and route SaveQueue, use bounded in-memory config history."
  blind_spots: "Actual browser layout/focus and provider-backed widgets remain separately verified by root; header/native rich-text undo and external records are excluded."

## Constraints

- Contract: .planning/workstreams/workspace-notion-ai-rework/phases/03-unified-notion-style-canvas/03-PROJECT-PAGE-UI-SPEC.md independently approved.
- Preserve dirty user tree, existing IDs/schema/spans/nested fields, page SaveQueue/session guards and backend 403 enforcement.
- No installs, commits, deployment, DB/API business writes. Session commit_docs:false; tdd_mode:false.
- Top-level canvas only. Deeper editors/domain dialogs/header and project-page AI excluded.

## Evidence

- timestamp: 2026-10-05
  checked: Independent UI researcher and checker; checker approved with collapsed insertion grid-row caution incorporated.
- timestamp: 2026-10-05
  checked: Full LivePageCanvas, SlashMenu, page route and registry/editor integration.
  found: Direct source confirms all chrome defects; NestedBlockList shares legacy InsertBlockMenu, so add separate top-level inline palette without changing nested behavior. Route SaveQueue already scopes identity and serialization.
- timestamp: 2026-10-05
  checked: New 7 pure command/history and 2 component contract tests plus existing 4 SaveQueue tests.
  found: All 13 pass: responsive classes, collapsed insertion grid structure, explicit inline settings, inert drag overlay, source immutability/nested preservation, slash host IDs/span/clean HTML, history100/group400/redo branch, removal focus targets, stale departing editor protection and identity keys.
- timestamp: 2026-10-05
  checked: Canonical frontend typecheck, scoped lint including tests, scoped diff check.
  found: npm run typecheck:web passes; scoped lint no warnings/errors; scoped diffcheck passes. Root browser reported desktop half/third same-Y relations/no overflow and heading settings/Escape-focus/Undo/end insertion/removal focus pass.
- timestamp: 2026-10-05
  checked: Root browser narrow-screen feedback.
  found: Generic scroll plus rich-text negative margins produced short-text scrollbar; corrected text shells to padded normal-flow wrapping while functional widgets retain bounded horizontal scroll. Component assertion covers no generic text overflow. Reduced row padding and icon-only44px removal target per root review.

## Resolution

root_cause: Saved inline CSS grid spans override mobile layout; absolute hover-only controls, settings backdrop and portaled insertion detach actions from the document; drag overlay duplicates a live renderer.
fix: Responsive breakpoint span classes without config writes; collapsed insertion in row shells and only invoked full-row palette; native in-flow controls/settings; stable registry editor rendering; lightweight drag label; bounded100-entry/400ms field grouped config history through existing onChange/autosave, identity remount and explicit record consumer key; preserve slash host IDs/span and clean text; route gutter removed and save error/retry made truthful/accessibly sized without SaveQueue changes.
verification: node scripts/test-web.mjs LivePageCanvas canvasCommands saveQueue —13 pass; npm run typecheck:web—pass; npm run lint --workspace @vectra/workspaces -- --file src/components/projectPage/LivePageCanvas.tsx --file src/components/projectPage/LivePageCanvas.test.ts --file src/components/projectPage/SlashMenu.tsx --file src/lib/projectPage/canvasCommands.ts --file src/lib/projectPage/canvasCommands.test.ts—pass; scoped git diff --check—pass. Root owns independent final build/browser integration.
files_changed:
  - apps/workspaces/src/components/projectPage/LivePageCanvas.tsx
  - apps/workspaces/src/components/projectPage/LivePageCanvas.test.ts
  - apps/workspaces/src/components/projectPage/SlashMenu.tsx
  - apps/workspaces/src/lib/projectPage/canvasCommands.ts
  - apps/workspaces/src/lib/projectPage/canvasCommands.test.ts
  - apps/workspaces/src/app/projects/[id]/pages/[pageId]/page.tsx (only gutter + save-error chrome; preexisting SaveQueue untouched)
  - apps/workspaces/src/app/collections/[collectionId]/records/[recordId]/page.tsx (authorized identity JSX key only)
remaining: No full Phase3 claim: deeper nested commands/history, complete rich-text native caret/composition semantics, header metadata undo/icon/cover, external records/widgets, project-page AI, production widget performance and comprehensive accessibility remain excluded. Native input undo remains native and is disclosed; config Undo does not reverse backend domain effects. Real API save/reopen under authenticated production data not claimed. No installs, commits, deployment or DB/business writes.

## Root Final Verification

- Added persistent settings labels/accessibility names and 44px controls with regression coverage across nine kinds. Preserved all edit handlers and block IDs/spans.
- Found and fixed empty-page slash menu disappearing after the 500ms typing commit materialised/unmounted the phantom editor. Typing commit defers while slash/mention commands are active, resumes on close and still flushes on blur/unmount. IME key confirmation is not intercepted. Hook regression verifies deferral, resumed commit, unmount flush and IME Enter; real browser reproduced the original disappearance and verified successful delayed slash selection after the fix.
- Final full frontend suite:111/111 pass, including 11 new tests. Scoped lint for all eleven source/test files: no warnings/errors. Production Workspaces build passes; project-page first-load JS502kB, mini-program184kB. These bundle sizes are not live performance measurements. Existing automations/builder client-render deopt warning remains.
- Final canonical typecheck:web passes for Workspaces, Marketplace and CMR after the production build.
- Browser synthetic fixture used actual LivePageCanvas without API saving/auth bypass. Verified heading field edit/Escape return focus/Undo exact; end insertion/search focus/new divider selection; removal next-row and last-row-to-empty focus; ArrowDown selection and Enter explicit settings; middle insertion empty search/Escape return focus; light/dark screenshots; delayed empty-page slash selection to heading; no settings dialog/backdrop.
- Responsive DOM evidence:360 viewport client/scroll345/345, all four top-level regions313px;768 viewport753/753, half regions344.49/344.51px at the same Y;1440 viewport1425/1425, halves568px at same Y and third373.33px. Saved half/third spans retained. No short-text horizontal overflow after padded text-shell correction; canvas action buttons at least44px.
- Temporary synthetic review route removed before production build; owned tab closed, viewport reset, owned development processes stopped. No synthetic page/config shipped or business data changed.
- Full authenticated route integration, real provider-backed widgets and hard-exit persistence were not tested; existing SaveQueue regression cases cover serialization/latest edits/retry/identity, not guaranteed delivery on hard exit.
