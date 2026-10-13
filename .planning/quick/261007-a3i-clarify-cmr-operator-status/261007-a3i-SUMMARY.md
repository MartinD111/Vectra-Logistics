---
id: 261007-a3i
status: complete
date: 2026-10-07
---

# Clarify the CMR operator status

## Result

- Replaced the vague “Ni uporabnika” state with a CMR-specific status and a “Nastavi” action that opens the existing Settings tab.
- Identifies configured names as CMR operators, keeping that local document role distinct from the signed-in Vectra account.
- Clarified the CMR operator settings and empty state in Slovenian.
- No operator, CMR document, or history record was created.

## Verification

- `CmrOperatorStatus.test.ts` — 3 passed, including setup-action routing to Settings and separate configured-operator naming.
- `npm run typecheck:web` — passed for Workspaces, Marketplace, and CMR.
- After restarting only the local CMR development container, browser verification confirmed the new status label and that its action opens Settings. No operator or document was created.

## Files changed for this fix

- `apps/cmr/src/components/cmr/CmrWorkspace.tsx`
- `apps/cmr/src/components/cmr/CmrOperatorStatus.tsx`
- `apps/cmr/src/components/cmr/CmrOperatorStatus.test.ts`
