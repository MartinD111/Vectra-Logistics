---
id: 261006-nla
status: complete
date: 2026-10-07
---

# Make the CRM add-client dialog compact and clearly labeled

## Result

- Added compact visible labels for all five CRM client fields while preserving the existing two-column layout, defaults, validation, and create payload.
- Named the dialog and its close button for assistive technology.
- Confirmed the form opens in the browser with every label visible and left it unsubmitted; no client data was created.
- Added a render regression test asserting field labels, dialog semantics, and no create mutation during rendering.

## Verification

- `npm run test:web -- AddClientModal.test.ts` — 1 passed.
- `npm run test:web` — 158 passed.
- `npx tsc --noEmit --incremental false -p apps/workspaces/tsconfig.json` — passed.

## Files changed for this fix

- `apps/workspaces/src/components/projectPage/AddClientModal.tsx`
- `apps/workspaces/src/components/projectPage/AddClientModal.test.ts`
