# Quick Task: Use Vx accents for Workspaces primary actions

## Goal
Replace legacy green-filled primary actions in `apps/workspaces` with the Vx workspace-aware button treatment, so primary actions follow dispatcher, spedition, or delivery accents while secondary actions remain quiet.

## Scope
- Update actual primary action buttons and submit/action links that currently use the legacy green `primary-*` scale or explicit emerald/green fills in Workspaces TSX.
- Use `VxButton variant="primary"` for standalone main actions where practical. Where replacing the component would disturb existing structure/forms, use `bg-vx-accent text-vx-accent-fg` with suitable hover, disabled, and focus styling.
- Where a card/dialog has multiple filled actions, keep only its main action primary; make adjacent actions secondary/ghost. Preserve destructive actions as danger.
- Keep success, status, risk, progress, semantic feedback, and non-action visual accents unchanged. Do not edit the shared Tailwind `primary` palette.
- Confirm each matching occurrence before changing; broad color searches also return indicators, badges, and decorative elements.

## Acceptance
- Main filled Workspaces actions no longer use legacy green `primary-*` or explicit emerald/green fills.
- Main actions follow the active `data-ws` Vx accent with readable text, hover/disabled, and keyboard-focus states.
- Semantic green feedback and destructive-action colors retain their intended meaning.
- No changes to shared config or unrelated apps.

## Verification
Inspect the affected Workspaces controls in the available browser. Do not add or run automated tests unless requested.
