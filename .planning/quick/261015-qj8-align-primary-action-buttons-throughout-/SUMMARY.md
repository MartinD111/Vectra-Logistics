# Quick Task Summary: Align Workspaces primary actions

Added Workspaces-scoped styling so legacy green-filled action buttons and links use the active Vx workspace accent (dispatcher blue, spedition purple, or delivery orange). This covers existing primary-color and emerald-filled action markup across the app, including default `saas-button` controls without explicit background variants.

Explicit secondary/danger/disabled background variants remain as authored, as do semantic green success/status indicators and non-action accents. Shared Tailwind palette and other apps were not changed.

## Files changed

- `apps/workspaces/src/app/globals.css`

## Verification

- Confirmed `body.workspace-app` and `AppShell`'s `data-ws` scope make the token styling available and workspace-specific.
- Refreshed the Workspaces app in the browser.
- `git diff --check` passed. Automated tests/build were not run.
