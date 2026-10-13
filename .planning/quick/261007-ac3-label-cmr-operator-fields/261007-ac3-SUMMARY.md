---
id: 261007-ac3
status: complete
date: 2026-10-07
---

# Label the CMR operator setup fields

## Result

- Added visible Slovenian labels and explicit input IDs for operator name and initials.
- Kept the compact single-row layout and existing operator creation behavior; the Add control is explicitly a button.
- Browser accessibility inspection confirmed both fields are named. They were left empty and Add was not clicked.

## Verification

- `CmrOperatorSetupForm.test.ts` — 1 passed; rendering does not invoke the add action.
- `npx tsc --noEmit --incremental false -p apps/cmr/tsconfig.json` — passed.
- Restarted only the local CMR development container to load the mounted source; browser confirmed the labels in Settings. No operator or document was created.

## Files changed for this fix

- `apps/cmr/src/components/cmr/CmrOperatorSetupForm.tsx`
- `apps/cmr/src/components/cmr/CmrOperatorSetupForm.test.ts`
- `apps/cmr/src/components/cmr/CmrWorkspace.tsx`
