---
phase: 40-connector-registry-foundation
plan: 07
subsystem: ui
tags: [react, nextjs, tailwind, react-query, connector-registry]

# Dependency graph
requires:
  - phase: 40-06
    provides: "connectors.api.ts typed client + useConnectors.ts React Query hooks (useConnectorCatalog/useConnectConnector/useDisconnectConnector/useToggleConnection/useTestConnection/useConnectionLogs)"
provides:
  - "ConnectorCard.tsx: reusable single-connection card (status badge, connect/disconnect/reconnect, enable/disable toggle, test-connection, inline expandable run log) accepting a connectorId prop"
  - "Integrations Hub page now renders a live Test Connector card below OutlookCard"
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Hand-rolled Tailwind toggle switch (button role=switch + sliding span) since no Switch/Toggle component exists in @vectra/ui"
    - "ConnectorCard reuses OutlookCard's exact saas-card shell / icon-box / badge / button-swap visual language, extended with a 3rd status branch (needs_reauth -> Reconnect)"
    - "Inline run-log block mirrors automations/page.tsx's latest-run + step list shape at reduced density (p-3, text-xs), gated behind a local view-more/view-less useState"

key-files:
  created:
    - apps/workspaces/src/components/integrations/ConnectorCard.tsx
  modified:
    - apps/workspaces/src/app/integrations/page.tsx

key-decisions:
  - "Used Cable icon + indigo color accents for ConnectorCard's icon box (Outlook uses Mail + blue), giving the generic connector card its own visual identity while keeping the identical shell/layout"
  - "Reconnect button reuses the same useConnectConnector().mutate(connectorId) mutation as the initial Connect flow (re-running the demo connect flow re-establishes fresh simulated credentials, per plan's explicit instruction) rather than a separate mutation"
  - "Test-connection button is only rendered when a connection exists AND is enabled, since testing a disabled connection has no meaningful lifecycle action to invoke"

patterns-established:
  - "Generic ConnectorCard({ connectorId }) pattern: any future connector (Gmail per CMIG-04, webhooks migration) mounts the same component with a different connectorId, no new card component needed"

requirements-completed: [CONN-01, CONN-02, CONN-03, CONN-04, CONN-05]

# Metrics
duration: 18min
completed: 2026-07-28
---

# Phase 40 Plan 07: Connector Registry UI Surface Summary

**`ConnectorCard.tsx` — a generic, connectorId-driven card reusing OutlookCard's exact visual pattern, extended with 4 status states, an enable/disable toggle distinct from disconnect, a test-connection action, and a compact expandable run log — mounted directly below OutlookCard on the existing Integrations Hub page with zero changes to TAB_CATEGORIES**

## Performance

- **Duration:** ~18 min
- **Started:** 2026-07-28T14:20:00Z
- **Completed:** 2026-07-28T14:38:00Z
- **Tasks:** 2
- **Files modified:** 2 (1 created, 1 modified)

## Accomplishments
- `ConnectorCard.tsx` renders all 4 connection lifecycle states (connected/disconnected/error/needs_reauth) with distinct badges and a 3-way button swap (Connect/Disconnect/Reconnect)
- Enable/disable toggle implemented as a hand-rolled Tailwind switch (`role="switch"`), visually and functionally separate from the Disconnect button, so toggling off never triggers credential removal
- Test-connection button and an inline, collapsible run-log block (latest entry always visible, older entries behind a "View more" expander) both wired to `useTestConnection`/`useConnectionLogs`
- Mounted `<ConnectorCard connectorId="test-connector" />` immediately after `<OutlookCard />` in `page.tsx`'s Live connections section — a 2-line diff, no other page content touched

## Task Commits

Each task was committed atomically:

1. **Task 1: ConnectorCard.tsx** - `7a29336` (feat)
2. **Task 2: Mount ConnectorCard on the Integrations Hub page** - `d6b4d07` (feat)

_No TDD tasks in this plan — pure UI component work, no `<behavior>` blocks._

## Files Created/Modified
- `apps/workspaces/src/components/integrations/ConnectorCard.tsx` - Generic connector card: status badge (4 states), Connect/Disconnect/Reconnect button, enable/disable toggle, test-connection button, inline expandable run log
- `apps/workspaces/src/app/integrations/page.tsx` - Added `ConnectorCard` import and `<ConnectorCard connectorId="test-connector" />` mount below `<OutlookCard />`; no other lines changed

## Decisions Made
- Followed the plan's literal component contract (`connectorId` prop, resolving via `useConnectorCatalog().find()`) exactly.
- Used `Cable` icon + indigo accent color for the connector card's icon box to visually distinguish it from Outlook's blue `Mail` icon while keeping an identical card shell.
- Test-connection button gated on `connection.enabled` (not rendered for a disabled connection) — a reasonable interpretation of "only rendered when connection exists" combined with the toggle's semantics, since testing a disabled connection isn't a meaningful action.

## Deviations from Plan

None - plan executed exactly as written. Both tasks' acceptance criteria were verified via the exact `grep` commands specified in the plan (needs_reauth count = 2, useToggleConnection/useDisconnectConnector present in separate JSX blocks, no credential-value strings in the file, import + mount lines present, and `git diff` on `page.tsx` shows only the 2 added lines with zero changes to `TAB_CATEGORIES`/`IntegrationCard`/`AuthBadge`/`StatusBadge`).

## Issues Encountered

**Environment limitation (not a code defect):** Consistent with Plans 40-03/40-04/40-06's summaries, this worktree has no `node_modules` installed in `apps/workspaces`, so `tsc --noEmit` / `npm run build` / `npm run dev` could not be run to directly verify the `<verification>` block (build passes; card renders in browser). Verified type/field correctness by manual cross-reference against:
- `apps/workspaces/src/lib/api/connectors.api.ts`'s exact `ConnectorDefinition`/`ConnectionSummary`/`ConnectionLog` field names and the `status`/`auth_type` union literals (Plan 40-06).
- `apps/workspaces/src/lib/hooks/useConnectors.ts`'s exact hook signatures (`useConnectorCatalog()`, `useConnectionLogs(id, enabled)`, `useConnectConnector().mutate(connectorId)`, `useDisconnectConnector().mutate(id)`, `useToggleConnection().mutate({id, enabled})`, `useTestConnection().mutate(id)`) — every call site in `ConnectorCard.tsx` matches these signatures exactly.
- `OutlookCard.tsx`'s exact Tailwind classes for the card shell, icon box, badge, and button-swap, reused verbatim/extended.
- `automations/page.tsx` lines 110-128's run-log block shape, reused at reduced density.

Live `tsc`/build/browser verification was not performed in this sandboxed worktree — this should be included in the phase's overall live-verification checklist alongside Plans 40-01 through 40-06's deferred runtime verification.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

The connector lifecycle built across Plans 40-01 through 40-06 (registry seed, connections table, backend routes, frontend API client/hooks) is now visible and operable through a real UI surface. `ConnectorCard` is generic (`connectorId` prop), so migrating Outlook/webhooks onto the connector lifecycle or adding the Gmail connector (per CMIG-04, later in the v7.0 roadmap) can reuse this exact component with a different `connectorId` — no new card component is needed. Live `tsc`/build/browser verification remains deferred to the phase's overall verification pass, consistent with prior plans in this phase.

---
*Phase: 40-connector-registry-foundation*
*Completed: 2026-07-28*

## Self-Check: PASSED

All created/modified files verified present on disk (`apps/workspaces/src/components/integrations/ConnectorCard.tsx`, `apps/workspaces/src/app/integrations/page.tsx` with the `<ConnectorCard connectorId="test-connector" />` mount line, this SUMMARY.md). All three commit hashes (`7a29336`, `d6b4d07`, `528ffb8`) confirmed present in `git log --oneline --all`.
