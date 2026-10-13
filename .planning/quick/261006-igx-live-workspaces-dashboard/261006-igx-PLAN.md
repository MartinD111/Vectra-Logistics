---
id: 261006-igx
status: complete
date: 2026-10-06
---

# Replace fake Workspaces dashboard content with real navigation and fleet data

## Goal

Make the Workspaces dashboard useful and truthful by replacing invented pinned/recent tools and fleet metrics with working navigation and a live summary of saved vehicles.

## Evidence

- The live dashboard shows fixed tool names and relative dates, while its “pin” controls only update local component state and the cards do not navigate.
- The Fleet Overview reports static values (24 trucks, 86% load factor, 12 trailers) unrelated to the authenticated workspace.
- “Active Workflows”, “View All”, “Create New Tool”, and suggested-template cards are visually actionable but have no handlers.
- The authenticated Fleet API now provides the saved vehicle inventory and the Workspaces page already owns tab navigation state.

## Scope

- Replace mock quick-access/recent/template content with clear, functional shortcuts to the existing Templates, Excel Automation Tool, My Fleet, and Automations destinations.
- Replace made-up fleet metrics with a loading/error-aware summary derived from `fleetApi.listVehicles()`.
- Clearly state that recent activity is not tracked here rather than inventing recency.
- Do not alter the underlying automation/template features or add new persistence/backend behavior.

## Tasks

1. Pass existing Workspaces tab navigation into the dashboard and wire each shortcut to a real tab or route.
2. Load tenant vehicle data with the shared Fleet API and show actual vehicle count/capacity plus loading/error states.
3. Add a focused test for fleet summary derivation, then run it, Fleet API tests, and the Workspaces typecheck.
4. Verify the dashboard live and click shortcuts that only navigate; do not trigger writes.

## Verification

- Dashboard summary tests — 2 passed for fixture aggregation and empty-fleet zero values.
- Fleet API tests — 4 passed; Workspaces TypeScript check passed.
- Live browser check showed the real zero-vehicle summary and honest “recent activity not tracked” state.
- Excel Automation, Templates, and My Fleet shortcuts opened their existing tabs; keyboard activation of Automations opened the real `/automations` route.
- Scoped `git diff --check` passed. No writes were made.

## Done Checks

- Every primary dashboard control has a real destination.
- Fleet figures are derived from authenticated vehicle records or shown as loading/error—not hard-coded.
- Unsupported recent-activity behavior is explicitly described without sample entries.
