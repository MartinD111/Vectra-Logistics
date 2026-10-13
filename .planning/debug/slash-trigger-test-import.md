---
status: resolved
trigger: "The full Workspaces test run fails because component tests cannot resolve the SlashInsertTrigger import."
created: 2026-10-06
updated: 2026-10-06
---

# Debug Session: Slash trigger test import

## Symptoms

- Expected: the Workspaces test suite exercises the mini-program and project-page canvases without import errors.
- Actual: `npm run test:web` reports 152 passing tests and four failures. Three failures stop before assertions because `@/components/common/SlashInsertTrigger` cannot be resolved; the fourth is an unrelated navigation-summary test failure and is out of scope for this session.
- Error: `Cannot find module '@/components/common/SlashInsertTrigger'` from `MiniProgramBuilder.tsx` and `LivePageCanvas.tsx`.
- Timeline: first observed during the full suite on 2026-10-06; prior introduction date is unknown.
- Reproduction: `npm run test:web`; isolate with the test runner's file filters for `MiniProgramBuilder.test.ts` and `LivePageCanvas.test.ts`.

## Current Focus

- hypothesis: resolved — this was an outdated test harness, not a production alias/runtime failure.
- test: targeted component tests and the full Workspaces suite.
- expecting: targeted tests all pass; only independent failures remain.
- next_action: continue with a separately planned navigation-summary test fix.

## Evidence

- timestamp: 2026-10-06 — full Workspaces run: 156 tests, 152 pass, 4 fail. Three errors are missing `@/components/common/SlashInsertTrigger`; affected tests are in `MiniProgramBuilder.test.ts` and `LivePageCanvas.test.ts`.
- timestamp: 2026-10-06 — both production components import `SlashInsertTrigger` using the app's `@/` alias; test harnesses use explicit `Module._load` stubs for other component imports.
- timestamp: 2026-10-06 — import stubs now load both components; rerun reaches assertions (5 targeted tests: 2 pass, 3 fail). Failures query the old `Search blocks…`, “Add block here”, and “Undo canvas change” UI rather than current copy and slash-trigger controls.
- timestamp: 2026-10-06 — targeted Workspaces tests pass 5/5 after aligning test selectors and slash-trigger interactions with current UI.
- timestamp: 2026-10-06 — full Workspaces suite passes 155/156; all canvas failures are gone. The only remaining failure is the independent Navbar navigation-summary test.

## Eliminated

- hypothesis: the Kanban slash option is missing from the app — rejected; the slash picker search and its maintained-board test pass.

## Resolution

- root_cause: Node component-test loaders did not stub the new slash-trigger import, and their selectors still targeted the old picker copy and pre-slash insertion controls.
- fix: added a lightweight slash-trigger stub to both test harnesses and updated assertions to use current picker text, insertion callbacks, and the accessible Undo label. Production code was unchanged.
- verification: `npm run test:web -- MiniProgramBuilder.test.ts LivePageCanvas.test.ts` passes 5/5; full `npm run test:web` passes 155/156, with only the separate navigation-summary test failing.
- files_changed: `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.test.ts`, `apps/workspaces/src/components/projectPage/LivePageCanvas.test.ts`.
