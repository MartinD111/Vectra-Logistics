# Phase 82: Control Tower Dashboard - Discussion Log

**Date:** 2026-09-28
**Phase:** 82 - Control Tower Dashboard

## Areas Discussed

### Dashboard Placement & Navigation

| Option | Description | Selected |
|--------|-------------|----------|
| Dedicated tab in /dispatch | Add a "Control Tower" tab alongside Loads, Shipments, and Fleet Map for unified operational dispatching | ✓ |
| Dedicated page at /dispatch/control-tower | Full-width dedicated screen linked from sidebar and dispatch toolbar | |
| Slide-over Drawer from /dispatch | Sliding control tower drawer (similar to ConsolidationHubDrawer and DispatchAutomationsDrawer) | |

**User's choice:** Dedicated tab in /dispatch: Add a "Control Tower" tab alongside Loads, Shipments, and Fleet Map for unified operational dispatching.
**Notes:** Keeps dispatchers in their primary workflow hub without context switching.

---

### Visual Funnel Presentation & Real-time Live Updates

| Option | Description | Selected |
|--------|-------------|----------|
| Multi-column Kanban Funnel | Columns for Pending Review, Waterfall Queued, Active Offer (with live countdown timer), Booked, and Exhausted/Manual, paired with top summary metrics | ✓ |
| Horizontal Chevron Funnel with Active Table | Stage-by-stage chevron bar at the top showing stage counts, with a filterable live table and countdown progress bars below | |
| Split Funnel & Live Feed | Visual funnel conversion chart on the left, live real-time tender cards with animated countdown timers on the right | |

**User's choice:** Multi-column Kanban Funnel: Columns for Pending Review, Waterfall Queued, Active Offer (with live countdown timer), Booked, and Exhausted/Manual, paired with top summary metrics.
**Notes:** Provides an intuitive at-a-glance status of every autonomous load stage, complete with real-time Socket.io state synchronization.

---

### Dispatcher Manual Intervention Controls

| Option | Description | Selected |
|--------|-------------|----------|
| Full Operational Suite | "Force Timeout & Advance to Next Carrier", "Withdraw/Cancel Tender", "Extend Timeout (+15m/+30m)", and "Inline Margin Approve & Start Waterfall" | ✓ |
| Quick Actions Only | "Force Timeout / Skip Carrier" and "Approve Margin & Start" only, keeping controls minimal and fast | |
| Carrier Override Focus | Ability to manually select and assign/tender any specific carrier from the ranked list, overriding the automated waterfall order | |

**User's choice:** Full Operational Suite: "Force Timeout & Advance to Next Carrier", "Withdraw/Cancel Tender", "Extend Timeout (+15m/+30m)", and "Inline Margin Approve & Start Waterfall".
**Notes:** Gives dispatchers full command over unexpected exceptions and time-sensitive cargo without leaving the board.

---

### Audit Trail & Activity Timeline

| Option | Description | Selected |
|--------|-------------|----------|
| Slide-over Tender Detail Drawer | Clicking any card opens a slide-over panel displaying the full chronological plain-language event timeline, carrier rank scores, EDI/email packet status, and manual action buttons | ✓ |
| Embedded Right-Hand Inspection Panel | Clicking a card splits the Kanban view to show the plain-language audit timeline and carrier details alongside the board | |
| Inline Expandable History | Each Kanban card expands inline to reveal its chronological audit trail directly on the board | |

**User's choice:** Slide-over Tender Detail Drawer: Clicking any card opens a slide-over panel displaying the full chronological plain-language event timeline, carrier rank scores, EDI/email packet status, and manual action buttons.
**Notes:** Clean layout that keeps the board uncluttered while allowing deep dive into any load's tendering lifecycle.

---

## the agent's Discretion

- Visual styling tokens (Tailwind CSS colors, dark/light theme badges).
- Optimistic frontend state management during manual intervention triggers.

## Deferred Ideas

None — discussion was strictly focused on Phase 82 requirements.
