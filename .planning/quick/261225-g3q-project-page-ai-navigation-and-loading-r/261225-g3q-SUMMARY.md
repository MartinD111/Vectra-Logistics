# Project page AI navigation and ordered review

Project pages now require matching page and project IDs before editor handoff, including after a pending save drains. Back stays available during loading. Retry retains keyboard focus and avoids duplicate requests.

Reproduced a second heading update showing the initial title instead of the intermediate title. Preview and acceptance now replay the same ordered batch. Changing selection recalculates the checked rows, marks excluded rows as references and blocks missing prerequisites. Select all restores the full preview without applying it. One Undo reverses the accepted batch.

## Verification

- 115 passing tests via node scripts/test-web.mjs projectPage/ miniProgram/aiPatch miniProgram/AiGeneratePanel miniProgram/aiWorkflow pageSession useAi
- Workspaces TypeScript noEmit and scoped ESLint passed.
- Chromium at 360, 390, 768, 1280 and 1440 widths in both themes passed across verify-navigation.mjs, 261223-jo4 verify-page-ai-browser.mjs and 261224-nn1 verify-save-browser.mjs. Screenshot updates for the older fixtures require --screenshots.
- Synthetic data and completion responses. Navigation uses a canvas probe. No live model, deployment or database changes. Authenticated operator acceptance remains open. Next verify AI acceptance through save, reload and recovery in a pilot workspace.

Preserved prior schema edits and unrelated local work. No changes to global phase gates.
