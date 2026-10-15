# Replace green CMR actions with Vx accents

## Goal
Align visible CMR Manager actions and selected controls with the Vx workspace UI while retaining green for semantic success/status feedback.

## Scope
- Update primary CTA buttons and active/selected action states in `apps/cmr/src/components/cmr/CmrWorkspace.tsx` to use Vx accent tokens (solid accent for primary actions and soft accent for selected controls).
- Replace direct emerald styling on action buttons (CMR generate and add-field) with Vx accent; render the history PDF download control as neutral secondary, not success-green.
- Apply the same primary-action treatment to onboarding and operator-save actions in `CmrOnboarding.tsx` and `CmrOperatorSetupForm.tsx`.
- Keep emerald success/status feedback untouched; do not modify shared Tailwind `primary` colors or semantic color indicators.

## Acceptance
- CMR primary buttons and selected tab/step controls render Vx blue by default, with readable light/dark text and visible focus.
- No green-styled primary/action buttons remain in these three CMR components; success/status greens remain green.
- Existing layout, labels, and actions are unchanged.
