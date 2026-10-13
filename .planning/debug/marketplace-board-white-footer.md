---
status: resolved
trigger: "User reported an odd Marketplace UI; screenshot shows a large white band beneath the dark Freight Board."
created: 2026-10-10
updated: 2026-10-10T07:29:32Z
---

# Marketplace Freight Board leaves a white band below its content

## Symptoms

- Expected: The dark Freight Board surface continues from below the navigation bar to the viewport bottom.
- Actual: At a 909px viewport height, the dark board ends around y=616 and the global light body background fills the rest.
- Reproduction: Open `http://localhost:3000/board` while signed out and with no loads.

## Current Focus

- hypothesis: The board wrapper's `min-h-full` percentage does not resolve to the viewport through the `min-h-screen` / `flex-1` parent chain. The wrapper ends at content height, exposing the shared slate-50 body background.
- test: Set the board wrapper minimum height to `calc(100dvh - 4rem)`, matching the shared `h-16` navbar, then inspect the live page in the browser.
- expecting: The dark board reaches the viewport bottom without changing its content or creating a large light gap.
- next_action: Complete.
- reasoning_checkpoint: The viewport-height rule removed the visible light band after restarting Marketplace; the loaded empty state remains intact.

## Evidence

- timestamp: 2026-10-10T07:27:22Z
  observation: User screenshot shows the dark Freight Board ending substantially above the viewport bottom, leaving a blank light area.
- timestamp: 2026-10-10T07:27:22Z
  observation: `apps/marketplace/src/app/board/page.tsx` uses `min-h-full` on the dark board root; the shared Navbar uses `h-16`.
- timestamp: 2026-10-10T07:27:22Z
  observation: Read-only source review points to an unresolved percentage minimum height; no existing active debug session covers this distinct visual issue.
- timestamp: 2026-10-10T07:29:32Z
  observation: After replacing the wrapper minimum height with `calc(100dvh - 4rem)` and restarting Marketplace, the browser showed the Freight Board empty state with the dark surface filling the viewport to the bottom.

## Resolution

- root_cause: The board's `min-h-full` did not fill the available viewport through the layout's percentage-height/flex chain, exposing the shared light body background below the content.
- fix: Use `min-h-[calc(100dvh-4rem)]` on the board root to fill the viewport below the shared `h-16` navigation bar.
- verification: Restarted only the Marketplace container and inspected the rendered `/board` page. The empty state and controls remained visible, and the white band was gone.
- files_changed: `apps/marketplace/src/app/board/page.tsx`.
