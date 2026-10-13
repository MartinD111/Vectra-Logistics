---
phase: 4
slug: inline-ai-copilot
status: approved
shadcn_initialized: false
preset: none
created: 2026-10-04
workstream: workspace-notion-ai-rework
---

# Phase 4 — UI Design Contract

## Sources and Scope

Locked decisions: active workstream PROJECT/REQUIREMENTS/ROADMAP, approved Phase 3 UI-SPEC, and user preference for a continuous Notion-style canvas without nested windows. Code inspected: current MiniProgramBuilder, MiniProgramBuilderView, AiGeneratePanel and useAi. No new libraries, model/provider picker, data-format migration or automatic saving.

Bounded slice: replace the mini-program whole-config AI modal with an inline task prompt and staged operation review. Support insert/update/move/remove and optional metadata operations, selected-block context, selected/all acceptance, rejection, deep validation, stale-draft conflict checks, shared ConfigHistory undo, actual request cancellation and timeout. This is not evidence of full Phase 3 completion: project pages, advanced inspector/mobile sheet and comprehensive cross-device polish remain outstanding. Phase 4 project-page integration also remains separate.

## Design System

| Property | Value |
|----------|-------|
| Tool | none — manual existing Tailwind design system |
| Preset | not applicable |
| Component library | Existing React 18 components and native labeled controls |
| Icon library | Existing lucide-react; decorative icons use aria-hidden |
| Font | Existing Inter; existing monospace fallback only for editable operation JSON |

Retain approved Phase 3 tokens. No shadcn initialization: the gate is resolved by the explicit existing-library constraint. Replace the fixed overlay/backdrop in AiGeneratePanel; no dialog role, focus trap, floating chat window, separate executable preview or gradient AI theme. Reuse the existing completion seam and configuration history.

## Spacing Scale

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon and status gaps |
| sm | 8px | Action gaps and operation-list spacing |
| md | 16px | Inline panel padding, mobile gutters and field gaps |
| lg | 24px | Prompt-to-review separation and desktop gutters |
| xl | 32px | Canvas section separation |
| 2xl | 48px | Empty state spacing |
| 3xl | 64px | Maximum document breathing room inherited from Phase 3 |

Exception: 44px minimum action-button/touch dimensions, including Close and per-operation controls; justified for touch usability and a multiple of four. Borders/focus rings are decoration, not layout spacing. No card-shadow transitions or transition-all.

## Typography

| Role | Size | Weight | Line Height |
|------|------|--------|-------------|
| Body and prompt | 16px | 400 | 1.5 |
| Label, summary and status | 14px | 400 or 600 | 1.5 |
| Copilot section heading | 20px | 600 | 1.2 |
| Document title, inherited | 28px | 600 | 1.2 |

Exactly four sizes and two weights. Operation JSON uses 14px monospace with 1.5 line height. No tiny badges, truncated essential instructions or raw model HTML rendered as content.

## Color

| Role | Light | Dark | Usage |
|------|-------|------|-------|
| Dominant (60%) | #ffffff | #0f172a | Main continuous canvas |
| Secondary (30%) | #f8fafc | #1e293b | Quiet inline copilot inset and neutral review rows |
| Accent (10% maximum) | #15803d | #4ade80 | Focus ring, selected task indicator and apply action |
| Destructive | #b91c1c | #f87171 | Explicit removal markers and blocking validation errors |

Accent reserved for: selected task, keyboard focus and Apply selected changes / Apply all changes. Use existing primary.600 filled buttons with white text only where inherited action styling requires it. Neutral Generate proposal and Close copilot controls do not compete with the main document. No second decorative accent. Operation labels and before/after text convey changes independently of color. Secondary text uses slate-600/slate-300.

## Layout and Review Contract

- The document remains the primary visual anchor. `Ask AI` expands a labeled inline region adjacent to the document header, within the same content width and natural scroll flow. Selected-block tools may invoke the same region with explicit context; no nested modal or second canvas.
- The region orders: heading/Close, task buttons, context description, labeled prompt, privacy notice, request action/status, then staged review. At 360px it is one column with wrapped buttons; at 768px and 1440px it remains one readable column. No viewport horizontal overflow; JSON editors scroll only within their region.
- Tasks are purpose-based: Create program and Change program; show Change selected block when there is a valid selected block. Explain program/block is shown only if implemented as a read-only explanation flow. Never advertise unsupported Optimize/Explain functionality or expose a provider/model picker.
- At request start freeze the selected-block identity and base draft revision. Display `Context: Entire program` or `Context: {block name}`. Later selection changes do not silently change an in-flight request's target.
- Stage typed operations, not a replacement program. Each operation row has a persistent selection checkbox, action/type, target name, insertion/move destination, plain-text before/after summary and Edit proposal toggle. Updates show the changed fields; removes show the affected block and dependency implications. Metadata changes show old/new title or subtitle.
- Edit proposal reveals a labeled textarea for that operation's JSON representation. It is untrusted data, never eval/Function, executable block rendering, HTML rendering or a plugin preview. Revalidate edits before marking them eligible for application. Invalid edits retain their text with a specific error and cannot be accepted.
- Checkboxes select a batch. Offer Apply selected changes, Apply all changes, Reject selected changes and Reject all changes. Individual acceptance is a batch of one; a per-row button is optional, not required if checkbox selection is clear. Rejecting a proposal never edits the live draft.
- Validate the chosen batch atomically against the current live draft: valid known operation shape, nested block fields, unique IDs, existing targets, insertion/move bounds and backward-only valid data-source references. If a selected subset depends on an unselected insert, refuse application with actionable feedback rather than silently adding it. No partial mutation on error.
- Successful application is one ConfigHistory transaction, marks the draft dirty and is reversible with the existing Undo/Redo controls. It does not save or publish. For partially applied proposals, invalidate the remainder and explain how to regenerate against the new draft; never reapply remaining operations against an obsolete base by guesswork.
- Any draft edit after the captured base, including undo/redo, makes that proposal stale even when a later value happens to look identical. Disable apply and offer Generate new proposal. Selection-only changes do not create conflicts. No implicit rebase or automatic overwriting of concurrent edits.

## Focus, Semantics and Feedback

- Ask AI has aria-expanded and aria-controls. Opening focuses the prompt. Inline content is a labeled section, not a dialog; native Tab can move freely back into the canvas. Closing restores focus to the initiating control, falling back to Ask AI if the source block no longer exists.
- All buttons have visible action-specific labels or accessible names, 44px targets and visible focus rings. Task choices are native buttons with aria-pressed. Checkboxes have unique labels identifying the action and target. Textarea labels persist above fields.
- Escape in the copilot closes it and aborts active generation, except during IME composition. A visible Cancel generation button aborts without closing, preserving the user's prompt. Do not hijack Escape or text shortcuts in unrelated canvas controls. Plain Enter in the prompt adds a newline; only an explicit button submits.
- Announce generation, ready state, application and rejection counts through one polite status region, not per token/keystroke. New errors use role=alert. Do not steal focus when a response arrives. Applied changes retain stable canvas selection if the selected block survives; otherwise restore a valid nearby row target.
- Keep the document's Saved/Unsaved changes/Saving status separate from AI Generating/Proposal ready status. Proposal edits alone do not mark the document dirty. Apply changes does. Manual Save draft remains the only persistence action.

## Copywriting Contract

Use existing English UI language; no partial localization.

| Element | Copy |
|---------|------|
| Inline opener / closer | Ask AI / Close copilot |
| Section heading | AI copilot |
| Purpose buttons | Create program / Change program / Change selected block |
| Optional read-only purpose | Explain program / Explain selected block |
| Prompt label | Describe the result you want |
| Prompt placeholder | For example, add an Excel input, keep VIN and weight columns, and add an export button. |
| Privacy notice | Your prompt and program configuration are sent to your workspace AI. Uploaded files and sample rows are not included automatically. |
| Primary request CTA | Generate proposal |
| Busy state / abort action | Generating proposal… / Cancel generation |
| Empty review heading | No proposal yet |
| Empty review body | Describe a change above, then generate a proposal to review before applying it. |
| Review heading | Review proposed changes |
| Review assurance | These suggestions have not been applied. Apply the changes you want, then save your draft. |
| Operation editing | Edit proposal / Close proposal editor |
| Apply actions | Apply selected changes / Apply all changes |
| Reject actions | Reject selected changes / Reject all changes |
| Applied feedback | Applied {count} changes to your draft. Undo can restore the previous draft. |
| Rejected feedback | Rejected {count} proposed changes. Your draft is unchanged. |
| Partial-apply remainder | Your draft has changed. Generate a new proposal for any remaining changes. |
| Stale conflict | Your draft changed after this request. Generate a new proposal before applying changes. |
| Invalid selected batch | These changes cannot be applied together. Select their required source changes or edit the proposal. |
| Invalid response | AI returned an invalid proposal. Your draft is unchanged. Adjust your request and try again. |
| Network failure | AI could not be reached. Your draft is unchanged. Check your connection and try again. |
| Timeout | AI took too long to respond. Your draft is unchanged. Try again with a shorter request. |
| Cancellation | Generation cancelled. Your draft is unchanged. |
| Capability loading | Checking AI availability… |
| Capability failure | AI availability could not be checked. Retry checking availability. |
| Capability missing | AI is not available in this workspace. Ask an administrator to enable it. |
| Local provider unreachable | Your workspace AI could not be reached. Check that the local service is running, then try again. |
| Regenerate action | Generate new proposal |

Destructive confirmation: a remove operation is staged, explicitly labeled Remove {block name} with the old block summary, and applied only by the user's apply action; this review is the confirmation, not a new modal. Undo restores the configuration. Reject all only discards staged suggestions, never live blocks. No server-record deletion or whole-program Replace action is added. Do not promise that configuration Undo reverses external effects of running a program.

## Cancellation, Capability and Data Safety

- Use a real AbortController through cloud and local request paths, plus a 60-second timeout default. Abort on Cancel generation, close, unmount, session/program identity change and superseding request. Clear timeout listeners when the request settles. Maintain request identity guards even where an upstream provider cannot cancel work after receipt.
- Closing/cancelling/superseding invalidates the request before its callbacks can publish a result, error or busy-state change. Late replies never change the draft or current proposal. A cancelled cloud request may still consume provider resources; do not claim guaranteed zero charges.
- Loading capability is not the same as unavailable capability. Distinguish loading, lookup error, configured cloud, configured local and unavailable. A local endpoint can be configured but unreachable; show an honest request error instead of declaring cloud-key absence. Non-admin users get guidance, not a settings link promising permission they do not have.
- Send only the prompt and explicitly disclosed program configuration/selected-block definition needed for this task. Do not automatically attach runtime files, pasted sample rows, customer datasets, records, variable values or execution results. Warn that user-authored configuration can itself contain sensitive content; never claim complete privacy from omitting uploads.
- Deeply validate the response and all edited operations before review/application. Unknown operations, malformed nested values and unsupported kinds cause an honest non-mutating error. Preserve supported configuration fields untouched by an update; never replace their schema by inference.
- Proposal summaries/explanations render as escaped plain text. JSON/code is inert until explicitly accepted into the live draft. This review is not certification that accepted custom code is safe; runtime sandboxing remains a separate security responsibility.
- No credentials or provider administration in this UI, no new persisted patch/history format, no SQL migration and no frontend credit-risk enforcement.

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| Existing local mini-program registry | Existing registered kinds referenced by validated operations | Inspected existing builder and completion seam 2026-10-04; reuse only, no external components introduced |
| shadcn official | none | Not applicable — manual existing design system retained |
| Third-party UI registry | none | Not applicable — none requested, fetched or installed |

No new AI-generated plugin installation is part of this slice. Existing company-plugin trust is not certified by this contract.

## Verification and Remaining Work

Verify keyboard-only and touch open/prompt/review/edit/select/apply/reject/close flows at 360px, 768px and 1440px in light/dark themes. Confirm no dialog/focus trap and no nested preview window. Test real request abort and timeout on both cloud/local paths; close/unmount/supersede/session change must ignore delayed successes and failures. Test malformed operation edits, dependency-invalid subsets, stale draft edits including undo/redo, and all-or-nothing application. Confirm one Undo reverses an accepted batch, save races remain truthful, and requests do not include runtime data. Run targeted tests, typecheck, lint and production build; capture browser evidence before claiming visual/a11y or real-provider validation.

Remaining: full project-page copilot/canvas adoption, advanced inspector/mobile sheet if needed, rich-text caret commands, navigation cleanup and complete cross-device/accessibility audit. No requirement or phase is marked complete by writing this contract.

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** independently verified by gsd-ui-checker, 2026-10-04; bounded mini-program slice only.
