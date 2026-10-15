# Quick Task Summary: Replace green CMR primary actions

Updated the CMR Manager's primary actions and selected controls to use the Vx accent token (dispatcher blue by default). This covers the main CMR generation and save actions, navigation/step selection, onboarding, operator setup, and template actions. The PDF download action is now neutral.

Semantic green feedback remains green, including successful save/status messaging and operator status. Shared primary palette tokens were not changed.

## Files changed

- `apps/cmr/src/components/cmr/CmrWorkspace.tsx`
- `apps/cmr/src/components/cmr/CmrOnboarding.tsx`
- `apps/cmr/src/components/cmr/CmrOperatorSetupForm.tsx`

## Verification

- Confirmed CMR imports the Vx token stylesheet and Tailwind preset exposes the accent classes.
- Reviewed the source diff for unintended changes; no behavior or labels changed.
- Automated tests/build were not run.
