# Inline AI Copilot — Bounded Implementation Handoff

Verified2026-10-05. This is a mini-program vertical slice, not completion of full Phase3/4 or CRM milestones. Explicit workstream paths were used because SDK phase initialization resolves legacy CRM directories incorrectly. UI-SPEC independently approved; AI-SPEC validated. GSD debug session: `.planning/debug/inline-ai-copilot.md`.

## Delivered

- `AiGeneratePanel.tsx`: inline purpose selection/prompt, frozen request context, human-readable per-operation review, inert advanced JSON edit, selected/all apply/reject, capability/error/timeout/cancel states and keyboard focus. No modal, model picker, hidden execution or automatic save.
- `aiPatch.ts`: strict bounded envelope/fields, supported declarative kinds, prototype/depth/size guards, IDs, atomic final dependency graph, explicit source repair, selected-target restriction, no-op refusal and readable summaries. New code/plugins/nested code steps refused; unchanged existing fields preserved.
- Builder/View: section under title, selected-row AI opener, repeated explicit intents cancel/remount, shared history transaction and monotonic revision including Undo/Redo. Manual persistence unchanged.
- Shared/workspace transport and `useAi`: actual signal propagation,60-second bounded lifetime, pre-cancel/listener cleanup, auth/tenant/token guard, lifecycle abort, honest public capability states and old401 isolation.

## Evidence

`npm run test:web`:100 passed.23 pure patch cases,4 copilot lifecycle/review tests,1 extra host history/revision/intent case and5 transport/lifetime/session tests augment existing coverage. `node scripts/test-web.mjs aiPatch.test AiGeneratePanel.test MiniProgramBuilder.test requestLifetime.test completionHook.test transport.test` is the actual focused command.

Targeted API suite11 passed: intake, AI public-config route, project parent checks and navigation summary. API build, three-frontend typecheck, scoped lint and diff-check passed. Workspace production build passed, existing `/automations/builder` deopt warning only. Builder first-load184kB vs original480kB; saved runner156kB. No Core Web Vitals or live latency claim.

Browser used actual presentational copilot, builder, history and validator with synthetic replies—no real provider/key, auth bypass or business-record writes. Verified no draft mutation at Generate; partial/all acceptance and Undo; stale remainder including edit+Undo; malformed edit retention and independent valid selected batch; selected context; rejection; delayed cancellation; lookup loading/error/retry; Escape restoring opener focus. Light/dark,360/768/1440 widths inspected with no document horizontal overflow; action targets≥44px and no dialog/focus trap. Source was refined from raw JSON summaries to plain field/transform descriptions. Final helper no-op/semantic-summary additions covered by unit tests/build; not separately replayed with real provider.

Temporary fixture route removed and absent from build, owned development processes stopped, browser tab closed and viewport reset. No install, commit or deployment.

## Remaining

Full project-page Notion canvas and copilot adoption; plugin-authoring modal; advanced inspector/mobile-sheet polish and rich-text commands; practitioner/screen-reader audit; live-provider task quality and save/reopen verification. Large configurations refuse above disclosed12k context budget even in selected mode; selected-only context minimization is later work. Backend/provider cancellation propagation, existing custom-code/plugin sandboxing and regexp/large-row main-thread performance require separate review. No financial accuracy or runtime safety certification; backend403 credit enforcement unchanged.
