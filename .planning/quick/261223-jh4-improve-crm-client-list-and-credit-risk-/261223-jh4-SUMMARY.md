# 261223-jh4 | CRM client list, evidence and full page

2026-12-23 | Global 107 UX-01/02 bounded implementation. Local worktree only.

## Implementation

- One responsive list gives each client a single named review button. Cards and desktop rows present the same information. Search, risk and email filters have labels, result counts, distinct empty/error states and a reset that returns focus to search.
- The previous display mapped unavailable data to a red blocked badge. Four distinct states now show an icon, label and the server reason without an extra tooltip tab stop. The existing credit policy and assignment API are unchanged. Currency retains cents. Unavailable data does not produce an available-credit estimate. Blocked clients see the difference between the limit and balance without suggesting it can be used.
- Shared credit, email and load evidence keeps the drawer, mobile sheet and canonical detail page consistent. Tabs reset per client. The full page opens in a separate tab and the encoded workspace route is preserved. English matches the existing CRM.
- The shared overlay respects roving tab order, disabled controls and hidden or inert descendants. The drawer close control retains its accessible label without a clipped tooltip.

## Validation

- 347 passed, zero failed or skipped via node scripts/test-web.mjs components/crm/ packages/ui/src/vx/ QuickAssign DispatchToday. Includes rendered list and risk status tests with the real shared UI.
- Workspaces and packages/ui TypeScript --noEmit --incremental false passed. ESLint --max-warnings 0 passed for the six CRM source/test files.
- From the root with @playwright/test on NODE_PATH, run node .planning/quick/261223-jh4-improve-crm-client-list-and-credit-risk-/verify-crm-browser.mjs. Chromium passed 10/10 at 360, 390, 768, 1280 and 1440 in light and dark. Uses actual React views, shared controls, compiled Tailwind, tokens and local Geist fonts. Checked risk sort/labels, cents, filters, retry, keyboard tabs, Escape, focus return, touch targets, scrolled close control, long values, overflow and the new tab with opener isolation and back link. Measurements wait for the sheet animation to settle.
- Re-ran the prior Quick Assign browser fixture to cover shared overlay changes. All five widths passed.
- Browser queries and Next routing were controlled. No authenticated operator, live email, real-device or screen-reader acceptance, production writes, deployment or full phase closure. Git refused .git/index.lock creation. No commit was created. Prior changes were preserved.

Next independent candidate: global 107 keyboard and mobile review of the project-page AI proposal flow. Keep the 97.11-09 actual-process and 104 operator gates intact.
