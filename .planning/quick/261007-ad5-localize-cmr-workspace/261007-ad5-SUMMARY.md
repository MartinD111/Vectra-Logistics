---
id: 261007-ad5
status: complete
date: 2026-10-07
---

# Make the CMR workspace interface consistently Slovenian

## Result

- Translated onboarding, workspace navigation, cargo choices, route and custom-template controls, settings, history, and helper copy into Slovenian.
- Localized the built-in EU template's sample consignee text in the card only; the template's stored value and application behavior remain unchanged.
- Set the app document language to Slovenian while preserving English on the official CMR preview and preserving exact Excel headers and stored enum values.
- Browser-checked onboarding and the Production, Templates, Settings, and History views. The CMR operator fields remained blank; no document, operator, upload, or history data was created or changed.

## Verification

- Focused CMR regression tests — 4 passed.
- `npm run typecheck:web` — passed for Workspaces, Marketplace, and CMR.
- Browser inspection confirmed Slovenian app chrome and template summaries; formal CMR preview labels remain English as intended.
- Restarted only the local CMR development container to load the mounted source.

## Files changed for this fix

- `apps/cmr/src/app/layout.tsx`
- `apps/cmr/src/components/cmr/CmrOnboarding.tsx`
- `apps/cmr/src/components/cmr/CmrWorkspace.tsx`
