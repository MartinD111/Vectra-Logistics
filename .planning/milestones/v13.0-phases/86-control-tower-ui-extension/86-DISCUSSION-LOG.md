# Phase 86: Control Tower UI Extension - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-28
**Participants:** User & Antigravity GSD Agent
**Phase:** 86 - Control Tower UI Extension (SPOT-04)

---

## Gray Areas Selected for Discussion
1. Spot Market Kanban Lane & Funnel Layout
2. TenderCard Spot Rate Badges & Overlays
3. In-Card Quick Actions in Spot Lane
4. TenderDetailDrawer Spot Postings & Manual Dispatch

---

## Area 1: Spot Market Kanban Lane & Funnel Layout

### Q1: Where should the 'Spot Market' lane be positioned in the Control Tower board sequence?
- **Options presented:**
  1. (Recommended) Active Offer → Spot Market → Booked / Accepted → Exhausted / Manual (keeps active hunting stages together before terminal outcomes)
  2. Active Offer → Booked / Accepted → Spot Market → Exhausted / Manual (groups internal resolution before external market fallback)
  3. Dedicated Spot Market toggle/view tab separate from internal waterfall stages
- **User's choice:** Active Offer → Spot Market → Booked / Accepted → Exhausted / Manual (keeps active hunting stages together before terminal outcomes)
- **Rationale:** Loads on the spot exchange are in an active open bidding/tendering state, matching the operational rhythm of active carrier hunting before terminal booked or exhausted states.

### Q2: How should the 6-column board adapt across viewport sizes?
- **Options presented:**
  1. (Recommended) 6-column layout with horizontal scroll on smaller viewports (min-width 240px per lane, full board min-width 1500px)
  2. Collapsible lanes (allow dispatchers to collapse terminal lanes like Booked or Exhausted to fit on 1080p screens)
  3. Ultra-compact cards so all 6 lanes fit on 1080p desktop screens without horizontal scroll
- **User's choice:** 6-column layout with horizontal scroll on smaller viewports (min-width 240px per lane, full board min-width 1500px)
- **Rationale:** Ensures cards maintain adequate visual breathing room for route details, timers, badges, and quick actions without compressing critical operational numbers.

### Q3: What spot market metric should be highlighted in the top Control Tower KPI header?
- **Options presented:**
  1. (Recommended) Add 'Active Spot Postings' card showing count + connected exchange indicators (Timocom / Transporeon)
  2. Add 'Spot Rate Arbitrage' metric showing average delta between spot benchmark and fleet rate
  3. Keep the 4 existing metrics unchanged (Active Tenders, Pending Margin, Auto-Tender Win Rate, Avg Acceptance Time)
- **User's choice:** Add 'Active Spot Postings' card showing count + connected exchange indicators (Timocom / Transporeon)
- **Rationale:** Gives dispatchers an instant high-level indicator of external exchange dependency and connectivity health.

### Q4: What criteria should qualify a load to appear in the 'Spot Market' lane?
- **Options presented:**
  1. (Recommended) Loads with tender_status = 'spot_market' OR with active (non-withdrawn) postings in spot_market_postings
  2. Strictly loads with verified external exchange posting IDs currently in 'published' status
  3. All exhausted loads where spot auto-publishing is enabled, including those pending manual publish
- **User's choice:** Loads with tender_status = 'spot_market' OR with active (non-withdrawn) postings in spot_market_postings
- **Rationale:** Robust classification that handles both automated waterfall transitions and on-demand manual spot publications.

---

## Area 2: TenderCard Spot Rate Badges & Overlays

### Q1: Where should the spot rate information and badges appear on TenderCards?
- **Options presented:**
  1. (Recommended) Dedicated Spot Banner on cards in the Spot lane, plus a compact semaphore dot/pill on cards across all lanes where rates exist
  2. Spot badges only appear on cards located within the 'Spot Market' lane to avoid cluttering internal waterfall lanes
  3. Full rate overlay (benchmark average + semaphore badge + posted rate) displayed across all cards in all lanes
- **User's choice:** Dedicated Spot Banner on cards in the Spot lane, plus a compact semaphore dot/pill on cards across all lanes where rates exist
- **Rationale:** Provides high visibility in the spot lane while giving dispatchers at-a-glance rate benchmark intelligence even during internal tendering.

### Q2: How should the Phase 84 3-tier rate intelligence semaphore be displayed on the card?
- **Options presented:**
  1. (Recommended) Color-coded pill with icon & benchmark: Emerald 'Favorable' / Amber 'Neutral' / Rose 'Unfavorable' with market €/km
  2. Minimalist colored status dot (green/amber/red) directly beside the load rate text to keep the card compact
  3. Full margin spread badge: showing percentage difference between shipper agreed rate and external spot benchmark
- **User's choice:** Color-coded pill with icon & benchmark: Emerald 'Favorable' / Amber 'Neutral' / Rose 'Unfavorable' with market €/km
- **Rationale:** Clear semantic distinction aligned directly with Phase 84 rate intelligence status semaphores.

### Q3: How should external freight exchange destinations be indicated on cards in the Spot Market lane?
- **Options presented:**
  1. (Recommended) Micro-chips for active exchanges (e.g., 'TIMOCOM', 'TRANSPOREON') with pulsing dot for live postings
  2. Single unified badge '2 Exchanges Active' (or '1 Exchange Active') with provider list shown in tooltip/drawer
  3. Exchange icons embedded into the card top header right next to the load number
- **User's choice:** Micro-chips for active exchanges (e.g., 'TIMOCOM', 'TRANSPOREON') with pulsing dot for live postings
- **Rationale:** Instant visual verification of which specific external networks are currently hosting the freight offer.

### Q4: What financial rate figures should be displayed on a card in the Spot Market lane?
- **Options presented:**
  1. (Recommended) Show both 'Posted Rate: €X' and 'Market Avg: €Y' with margin percent pill in the card body
  2. Show only 'Posted Rate: €X' on the card, deferring benchmark min/max spread and details to the drawer
  3. Show 'Target Margin: X%' and 'Spot Delta: ±€Z' (arbitrage compared to fleet target)
- **User's choice:** Show both 'Posted Rate: €X' and 'Market Avg: €Y' with margin percent pill in the card body
- **Rationale:** Enables direct visual comparison between what the freight was offered for vs what the prevailing market rate is.

---

## Area 3: In-Card Quick Actions in Spot Lane

### Q1: What primary withdrawal action should be available directly on a TenderCard in the Spot Market lane?
- **Options presented:**
  1. (Recommended) 'Withdraw from Spot' button directly on the card with confirmation, returning the load to manual review
  2. Withdraw button only in the detail drawer to prevent accidental withdrawal from live exchanges
  3. 'Withdraw & Cascade' button that simultaneously withdraws from exchanges and restarts internal waterfall
- **User's choice:** 'Withdraw from Spot' button directly on the card with confirmation, returning the load to manual review
- **Rationale:** Fast operational intervention if a dispatcher secures private coverage or customer alters freight requirements.

### Q2: How should dispatchers adjust the posted exchange price from the card?
- **Options presented:**
  1. (Recommended) 'Manage / Adjust Price' button that opens the drawer directly focused on the spot pricing section
  2. Inline price quick-adjust dropdown directly on the card (+€50 / -€50 / Market Benchmark)
  3. Only open drawer on regular card body click, no dedicated adjustment button
- **User's choice:** 'Manage / Adjust Price' button that opens the drawer directly focused on the spot pricing section
- **Rationale:** Deep edits should be performed in the drawer with full sensitivity analysis and margin guardrails in view.

### Q3: Should dispatchers be able to pivot back to internal carrier tendering directly from the spot card?
- **Options presented:**
  1. (Recommended) Show 'Restart Waterfall' option on spot cards (withdraws from exchanges and re-queries internal carrier rank)
  2. Do not allow restarting waterfall while on spot; dispatcher must first withdraw the load
  3. 'Force Re-publish' button that immediately refreshes and broadcasts updated freight payload to exchanges
- **User's choice:** Show 'Restart Waterfall' option on spot cards (withdraws from exchanges and re-queries internal carrier rank)
- **Rationale:** Seamless transition back to private fleet/partner carriers without friction if new capacity becomes available.

### Q4: What should happen when a dispatcher clicks the body of a TenderCard in the Spot Market lane?
- **Options presented:**
  1. (Recommended) Clicking anywhere on the card opens the TenderDetailDrawer with the Spot Postings tab/section auto-scrolled and focused
  2. Clicking card opens standard load detail page in a new browser tab
  3. Clicking card expands an inline accordion directly inside the Kanban lane
- **User's choice:** Clicking anywhere on the card opens the TenderDetailDrawer with the Spot Postings tab/section auto-scrolled and focused
- **Rationale:** Preserves unified Control Tower single-page operational context while providing immediate deep inspection.

---

## Area 4: TenderDetailDrawer Spot Postings & Manual Dispatch

### Q1: How should active multi-exchange postings be displayed inside TenderDetailDrawer?
- **Options presented:**
  1. (Recommended) Dedicated 'Freight Exchange Postings' card showing provider rows (Timocom/Transporeon), external IDs, status pill, and posted rate
  2. Include spot postings inside the existing RateIntelligenceCard as an expandable live status tray
  3. Simple list of external links to open the postings directly on the Timocom/Transporeon web portals
- **User's choice:** Dedicated 'Freight Exchange Postings' card showing provider rows (Timocom/Transporeon), external IDs, status pill, and posted rate
- **Rationale:** Clear separation between corridor market benchmarks (intelligence) and active enterprise transactions (postings).

### Q2: How should dispatchers manually trigger spot publishing from the drawer for unassigned/exhausted loads?
- **Options presented:**
  1. (Recommended) Modal or expandable inline form in the drawer allowing provider checkboxes, custom posted price (defaulted to recommended benchmark), and 'Publish' CTA
  2. Single 1-click 'Publish to All Connected Exchanges' button using auto-calculated benchmark rate without form prompts
  3. Manual publishing only available from the main Load builder, not within the Control Tower drawer
- **User's choice:** Modal or expandable inline form in the drawer allowing provider checkboxes, custom posted price (defaulted to recommended benchmark), and 'Publish' CTA
- **Rationale:** Gives dispatchers full control to tailor provider selection and override posted rates while honoring margin guardrails.

### Q3: How should spot publishing and withdrawal events appear in the drawer's audit timeline?
- **Options presented:**
  1. (Recommended) Seamlessly blend spot events into the existing audit timeline with distinct globe/exchange icons and color-coded dots
  2. Separate the audit trail into two distinct tabs: 'Internal Carrier Cascade' and 'Spot Exchange Activity'
  3. Only log spot publishing in the system activity log, keeping the drawer audit trail strictly carrier-focused
- **User's choice:** Seamlessly blend spot events into the existing audit timeline with distinct globe/exchange icons and color-coded dots
- **Rationale:** Maintains a single chronological storyline of everything that happened to the load from creation to final booking.

### Q4: How should the spot postings section be organized alongside the existing RateIntelligenceCard?
- **Options presented:**
  1. (Recommended) Stacked layout: Financial Summary → RateIntelligenceCard (corridor benchmark) → SpotExchangePostingsCard (live postings & publish CTA) → Audit Trail
  2. Tabbed interface in drawer: 'Carrier Tenders' tab vs 'Spot Market' tab
  3. Replace the RateIntelligenceCard with the new SpotExchangePostingsCard when a load is in the Spot Market lane
- **User's choice:** Stacked layout: Financial Summary → RateIntelligenceCard (corridor benchmark) → SpotExchangePostingsCard (live postings & publish CTA) → Audit Trail
- **Rationale:** Provides logical hierarchy: understanding the corridor market rate first, then inspecting or executing active exchange postings.
