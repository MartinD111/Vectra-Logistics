# Phase 86: Control Tower UI Extension - Context

**Gathered:** 2026-09-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Extend the Control Tower UI to fully support spot market operations and live rate visibility (SPOT-04). Adds a dedicated "Spot Market" Kanban lane to the 6-stage autonomous tendering funnel (`ControlTowerFunnel.tsx`), enhances `TenderCard.tsx` with live spot rate intelligence badges, 3-tier semaphores, active freight exchange chips (Timocom, Transporeon), and direct card actions (withdraw, adjust price, restart waterfall). Introduces `SpotExchangePostingsCard.tsx` inside `TenderDetailDrawer.tsx` to surface external exchange posting IDs, real-time posting statuses, and on-demand manual spot publishing controls. Integrates spot events into the Control Tower realtime pipeline and top-level KPI metrics.

</domain>

<decisions>
## Implementation Decisions

### Spot Market Kanban Lane & Funnel Layout
- **D-01 (Lane Order & Progression):** Position the "Spot Market" lane between active carrier hunting and terminal states: `Pending Review` → `Waterfall Queued` → `Active Offer` → `Spot Market` → `Booked / Accepted` → `Exhausted / Manual`.
- **D-02 (Board Viewport & Responsiveness):** Adopt a 6-column grid with horizontal scroll wrapper (`min-w-[1500px]`, column `min-w-[240px]`) so cards remain dense, clean, and uncompressed on desktop and laptop screens.
- **D-03 (KPI Header Metric):** Add a 5th KPI card in `ControlTowerMetrics.tsx` ("Active Spot Postings") displaying total active loads on spot exchanges, accompanied by connected exchange badges (Timocom / Transporeon).
- **D-04 (Lane Qualification):** Classify loads into the `spot_market` stage if `tender_status === 'spot_market'` OR if they have active non-withdrawn postings in `spot_market_postings`. Update backend `waterfall.service.ts` `getControlTowerFunnel` to include this stage.

### TenderCard Spot Rate Badges & Overlays
- **D-05 (Card Placement & Overlays):** Render a dedicated Spot Banner on cards in the Spot Market lane, and a compact semaphore indicator pill across cards in other lanes where corridor rate intelligence is resolved.
- **D-06 (3-Tier Semaphore Pill):** Display color-coded badge with icon and market benchmark: Emerald 'Favorable' / Amber 'Neutral' / Rose 'Unfavorable' with market €/km rate from Phase 84.
- **D-07 (Exchange Provider Chips):** Render micro-chips for active exchanges (`TIMOCOM`, `TRANSPOREON`) with a live pulsing green indicator dot for published offers.
- **D-08 (Financial Metrics Display):** Show both `Posted Rate: €X` and `Market Avg: €Y` on the card body, alongside the calculated margin percentage pill.

### In-Card Quick Actions in Spot Lane
- **D-09 (Direct Withdrawal Action):** Add a "Withdraw from Spot" button directly on the card with confirmation state, calling `withdrawLoadFromSpot` and returning the load to manual review.
- **D-10 (Price Adjustment CTA):** Add "Manage / Adjust Price" quick action that opens `TenderDetailDrawer` auto-scrolling to the spot pricing section.
- **D-11 (Waterfall Pivot Action):** Provide "Restart Waterfall" action directly on spot cards (withdraws external offers and restarts internal carrier cascade).
- **D-12 (Card Body Interaction):** Clicking anywhere on the card body opens `TenderDetailDrawer` with the Spot Postings section auto-scrolled and focused.

### TenderDetailDrawer Spot Postings & Manual Dispatch
- **D-13 (Exchange Postings Component):** Create `SpotExchangePostingsCard.tsx` inside the drawer, detailing each connected exchange row (Timocom, Transporeon), external posting ID, status badge, posted rate, and error messages.
- **D-14 (Manual Publishing Form):** Include expandable modal/inline form in the drawer allowing dispatchers to manually publish any eligible load (provider selection checkboxes, customized or benchmark-derived rate, optional dispatcher notes).
- **D-15 (Blended Audit Timeline):** Blend spot publishing and withdrawal events into the autonomous tendering audit trail with distinct globe/exchange iconography and color badges.
- **D-16 (Drawer Architecture & Hierarchy):** Stack sections logically: Financial Summary → `RateIntelligenceCard` (corridor intelligence) → `SpotExchangePostingsCard` (live postings & manual dispatch) → Operational Overrides → Audit Trail.

### The Agent's Discretion
- Visual styling to adhere strictly to Tailwind dark/light theme tokens and frosted glass aesthetics established in Phase 65 and Phase 84.
- Maintain simulated badge tags when running against `mock` environment credentials.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Architecture & Requirements
- `.planning/PROJECT.md` — Project context, active milestone v13.0, and architectural boundaries.
- `.planning/REQUIREMENTS.md` — Requirement SPOT-04 definition and milestone scope.
- `.planning/ROADMAP.md` — Milestone v13.0 roadmap and Phase 86 boundaries.
- `.planning/phases/84-live-rate-intelligence/84-CONTEXT.md` — Rate intelligence benchmarks, margin comparison, and operational status semaphores.
- `.planning/phases/85-auto-publishing-workflow/85-CONTEXT.md` — Auto-publishing workflow, schema, endpoints, and WebSocket events.

### Frontend Components & Pages
- `apps/workspaces/src/components/dispatch/control-tower/ControlTowerFunnel.tsx` — 5-column funnel board to expand to 6 columns.
- `apps/workspaces/src/components/dispatch/control-tower/ControlTowerView.tsx` — Control Tower page layout and drawer controller.
- `apps/workspaces/src/components/dispatch/control-tower/ControlTowerMetrics.tsx` — Top KPI bar to enhance with spot metrics.
- `apps/workspaces/src/components/dispatch/control-tower/TenderCard.tsx` — Load cards to enhance with spot badges and quick actions.
- `apps/workspaces/src/components/dispatch/control-tower/TenderDetailDrawer.tsx` — Slide-over drawer to integrate spot postings and publishing actions.
- `apps/workspaces/src/components/dispatch/control-tower/RateIntelligenceCard.tsx` — Live rate benchmark widget.

### Frontend API Clients & Hooks
- `apps/workspaces/src/lib/api/tendering.api.ts` — Control Tower API types (`ControlTowerFunnelData`, `TenderStageLoad`) to extend with `spot_market` stage.
- `apps/workspaces/src/lib/api/spot-market.api.ts` — Spot market API client methods (`publishLoadToSpot`, `withdrawLoadFromSpot`, `getLoadSpotPostings`).
- `apps/workspaces/src/lib/hooks/useControlTower.ts` — React Query hooks and WebSocket listeners (`tendering:spot_published`, `tendering:spot_withdrawn`).
- `apps/workspaces/src/lib/hooks/useSpotMarket.ts` — Spot market hooks to extend with postings query and publish mutations.

### Backend Services & Routes
- `apps/api/src/domains/tendering/waterfall.service.ts` — `getControlTowerFunnel` method to classify `spot_market` loads.
- `apps/api/src/domains/spot-market/spot-publishing.service.ts` — Spot publishing and withdrawal execution engine.
- `apps/api/src/domains/spot-market/spot-market.routes.ts` — Spot market endpoints.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `RateIntelligenceCard.tsx` — Live rate intelligence widget already built and integrated into `TenderDetailDrawer`.
- `useLoadRateIntelligence` in `useSpotMarket.ts` — Cached query hook for load rate benchmarks.
- `spotMarketApi.getLoadSpotPostings`, `publishLoadToSpot`, `withdrawLoadFromSpot` in `spot-market.api.ts` — Pre-wired REST client functions.
- `useSocketEvent` from `@vectra/data` — Realtime socket listener used in `useControlTower.ts`.

### Established Patterns
- Funnel columns in `ControlTowerFunnel.tsx` use color-coded borders, title icons, and card counters.
- Cards in `TenderCard.tsx` feature quick action button groups with loading states and event stopPropagation.
- Drawer in `TenderDetailDrawer.tsx` uses full audit timeline with bullet dots and plain-language descriptions.

### Integration Points
- Backend `waterfall.service.ts:getControlTowerFunnel` needs `stages.spot_market` populated from loads where `p.tender_status === 'spot_market'` or active postings exist.
- Frontend `tendering.api.ts` needs `ControlTowerFunnelData.stages.spot_market: TenderStageLoad[]`.
- `useControlTower.ts` needs socket event handlers for `tendering:spot_published` and `tendering:spot_withdrawn`.

</code_context>

<specifics>
## Specific Ideas

- New Component: `SpotExchangePostingsCard.tsx` in `apps/workspaces/src/components/dispatch/control-tower/` to render active postings with copyable IDs, provider logos/chips, and direct publish/withdraw buttons.
- Spot Market Column in `ControlTowerFunnel.tsx`:
  - Title: "Spot Market Exchanges"
  - Icon: `Globe`
  - Color: `text-purple-600 dark:text-purple-400`
  - Border: `border-purple-200/60 dark:border-purple-900/30`
  - Badge: `bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300`

</specifics>

<deferred>
## Deferred Ideas

- **SPOT-05**: Two-way bid acceptance / reverse auction auto-booking (deferred to v14.0+).

</deferred>

---

*Phase: 86-control-tower-ui-extension*
*Context gathered: 2026-09-28*
