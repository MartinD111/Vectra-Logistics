---
id: 261006-iut
status: complete
date: 2026-10-06
---

# Wire Excel Automation Browse Templates to the real Templates tab

## Goal

Make the Excel Automation Tool's Browse Templates action open the existing Templates tab instead of appearing clickable while doing nothing.

## Evidence

- The live button can be focused/clicked but leaves the Excel input screen unchanged.
- The button has no handler in `ExcelAutomationTool.tsx`.
- `WorkspacesPage` already owns tab navigation and renders the Templates tab.

## Scope

- Pass a navigation callback into the Excel Automation Tool and invoke it from Browse Templates.
- Keep the current Start Blank/file upload flow unchanged.
- Do not upload a file, create a workflow, or modify template/program data.

## Tasks

1. Add an `onBrowseTemplates` callback prop to `ExcelAutomationTool` and wire the button to it.
2. Pass the callback from `WorkspacesPage` to switch to the Templates tab.
3. Run Workspaces typecheck and verify the button reaches the real Templates view in the browser.

## Verification

- Workspaces TypeScript check passed; scoped `git diff --check` passed.
- Live browser check: Browse Templates opened the real Templates tab and starter catalog.
- Start Blank was only used to inspect the input screen; no file was selected and no workflow was submitted.

## Done Checks

- Browse Templates reliably opens the existing Templates tab.
- Start Blank and the rest of the Excel Automation flow are unchanged.
- No data is written during verification.
