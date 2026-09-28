# Phase 82: Control Tower Dashboard - Context

**Gathered:** 2026-09-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Provide dispatchers with a real-time (Socket.io) Control Tower dashboard inside the dispatch workspace, featuring a visual funnel of autonomous tendering operations (Matched -> Offered -> Booked, plus Review Queue / Exhausted), live countdown timers, plain-language audit logs, and operational manual intervention controls (force timeout, withdraw, extend timeout, inline margin approval). (MONITOR-01)

</domain>

<decisions>
## Implementation Decisions

### Navigation & Placement
- **D-01:** Dedicated tab in `/dispatch`. Add a "Control Tower" tab alongside Loads, Shipments, and Fleet Map, preserving the unified operational dispatching workflow without requiring separate page routes or app switching.

### Visual Funnel Presentation & Real-time Live Updates
- **D-02:** Multi-column Kanban Funnel with dedicated stage columns:
  1. `Pending Margin Review` (loads below margin threshold requiring approval)
  2. `Waterfall Queued` (loads approved and queued for autonomous offering)
  3. `Active Offer` (currently tendered load with animated countdown timer and carrier rank)
  4. `Booked / Accepted` (carrier accepted tender, packet sent)
  5. `Exhausted / Manual` (all ranked carriers exhausted or rejected; needs dispatcher intervention)
  - Paired with top KPI summary cards (Active Tenders, Auto-Tender Win Rate, Avg Acceptance Time, Margin Flagged).
  - Wired to real-time Socket.io events (`company:${companyId}` room: `tendering:offered`, `tendering:expired`, `tendering:accepted`, `tendering:rejected`, `tendering:exhausted`, `tendering:review_required`).

### Dispatcher Manual Intervention Controls
- **D-03:** Full operational intervention suite accessible on Kanban cards and inspection drawer:
  1. "Force Timeout & Advance to Next Carrier" — immediately marks active tender expired and triggers next waterfall cascade.
  2. "Withdraw/Cancel Tender" — cancels active offer and moves load to manual handling.
  3. "Extend Timeout (+15m / +30m)" — extends remaining time on active offer.
  4. "Inline Margin Approve & Start Waterfall" — one-click approval for low-margin loads in the review queue to immediately kick off autonomous tendering.

### Audit Trail & Activity Timeline
- **D-04:** Slide-over Tender Detail Drawer opened by clicking any load card in the funnel. Displays:
  - Full chronological plain-language event timeline (e.g., "Ranked #1 carrier FastTrans offered load at 14:02. 30-min window started.", "Carrier rejected offer at 14:15. Waterfall cascaded to #2 carrier BlueLogistics.").
  - Carrier ranking score breakdown (on-time delivery, acceptance rate, starvation protection).
  - Rate Con / BOL packet compilation and transmission status (EDI / Microsoft Graph API email).
  - Contextual manual action buttons.

### the agent's Discretion
- Selection of color scheme and badges matching Vectra's existing design language (Tailwind CSS dark/light theme).
- Local state caching and optimistic UI updates upon manual intervention.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Architecture & Requirements
- `.planning/PROJECT.md` — Project context and rules
- `.planning/REQUIREMENTS.md` — Requirement MONITOR-01
- `.planning/ROADMAP.md` — Phase 82 goals and success criteria

### Milestone Precedents
- `.planning/phases/80-margin-rules-dispatch-packets/80-CONTEXT.md` — Margin approval rules, review queue, and dispatch packet transmission
- `.planning/phases/81-waterfall-tendering-state-machine/81-CONTEXT.md` — Waterfall tendering state machine, BullMQ delayed timeout jobs, and load_tenders table

### Codebase Integration Points
- `apps/workspaces/src/app/(routes)/dispatch/page.tsx` — Main dispatch page container and tab navigation
- `apps/api/src/domains/tendering/waterfall.service.ts` — Waterfall tendering service and state transition logic
- `apps/api/src/domains/tendering/margin.service.ts` — Margin evaluation and review queue service
- `apps/api/src/domains/tendering/tendering.routes.ts` — Tendering API endpoints
- `packages/data/src/socket/useSocket.ts` — Realtime Socket.io hook (`useSocket`, `useSocketEvent`, `useSocketRoom`)

</canonical_refs>

<code_context>
## Existing Code Insights

### Established Patterns
- Client-side data fetching via TanStack React Query (`useQuery`, `useMutation`).
- Reusable drawer components in `apps/workspaces/src/components/dispatch/` (e.g. `ConsolidationHubDrawer.tsx`, `DispatchAutomationsDrawer.tsx`).
- Realtime socket room subscriptions: `useSocketRoom('company:' + companyId)` with `useSocketEvent`.
- API endpoints in `apps/api/src/domains/tendering/`:
  - `GET /api/v1/tendering/loads/review-queue`
  - `POST /api/v1/tendering/loads/:loadId/margin-approve`
  - `POST /api/v1/tendering/loads/:loadId/waterfall-start`
  - `GET /api/v1/tendering/loads/:loadId/tenders`
  - `POST /api/v1/tendering/tenders/:tenderId/accept`
  - `POST /api/v1/tendering/tenders/:tenderId/reject`

</code_context>

<specifics>
## Specific Ideas

- Live countdown timers should update every second in the browser UI without making API calls, synchronized to the `expires_at` timestamp.
- Funnel columns should display load counts and total freight value/margin percentage.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed strictly within the phase scope.

</deferred>

---

*Phase: 82-control-tower-dashboard*
*Context gathered: 2026-09-28*
