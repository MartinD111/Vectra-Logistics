---
id: 261007-c1m
status: complete
date: 2026-10-07
---

# Make empty mini-program players actionable

## Outcome

- Added a reusable, compact-aware empty state to the mini-program player with an explanation and a direct **Edit program** link.
- Passed the correct builder URL from both the standalone run route and the project-embedded player.
- Added rendering tests for the standalone and compact states.
- No program or page content was created or modified during verification.

## Verification

- Focused empty-state tests passed (2/2).
- `npm run test:web` passed (160/160).
- `npm run typecheck:web` passed across Workspaces, Marketplace, and CMR.
- Browser verified the saved empty program `zded`: the empty message and **Edit program** action were visible, with the action targeting its builder.
- No current project page contains a Mini Program embed, so the embedded state was verified with the compact rendering test rather than by creating test content.
