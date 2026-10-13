# Research: Automated Load Tendering Waterfall Features (Milestone v15.0)

## Executive Summary

An **Automated Load Tendering Waterfall** (or cascading routing guide) is the core operational engine of modern Transportation Management Systems (TMS) that secures carrier capacity sequentially without human manual labor, while preserving rate discipline and service level standards.

In Vectra v15.0, this milestone operationalizes the foundation established across Carrier EDI (ANSI X12 204/990/214/210), Spot Market integration (Timocom/Transporeon), Credit-Risk Semaphores, and BullMQ worker infrastructure. The system bridges static scoring with real-time electronic negotiations, cascading freight down a ranked hierarchy of carriers, reacting instantly to explicit rejections (EDI 990) or timeouts, and falling back gracefully to European spot exchanges upon sequence exhaustion.

---

## 1. How Automated Load Tendering Waterfalls Typically Work

### 1.1 The Waterfall Lifecycle & State Machine
1. **Trigger & Pre-Flight Checks**:
   - An unassigned or matched load reaches tendering eligibility (either auto-triggered when margin is approved or manually initiated by a dispatcher).
   - Pre-flight validation executes: Client Credit-Risk Guard check (strict HTTP 403 enforcement if client is over limit), ADR/hazmat compatibility, equipment requirements (e.g., standard tautliner vs mega vs reefer).
2. **Dynamic Carrier Ranking**:
   - The system evaluates candidate carriers for the lane/corridor and ranks them based on the dispatcher-selected ranking profile (e.g. Least Cost, Max Reliability, Fast Response, Balanced).
   - Carrier scoring aggregates rolling 90-day performance (EDI 214 on-time delivery, EDI 990 historical acceptance rate, contracted/quoted rate vs target, and lane experience) via the Python Matching Engine with heuristic fallback.
3. **Sequential Tender Offer (EDI 204 / Email)**:
   - The load is offered exclusively to the #1 ranked carrier.
   - An ANSI ASC X12 204 Motor Carrier Load Tender is generated and transmitted to the carrier's EDI gateway (or an interactive email packet with tokenized accept/decline links for non-EDI carriers).
   - A delayed job is enqueued in BullMQ representing the Tender Response Time (TRT) window (e.g., 30 minutes).
   - The load enters `tendered` state; active offer is logged in `load_tenders` with rank `1`.
4. **Closed-Loop Resolution & Cascading**:
   - **Path A: Carrier Accepts (EDI 990 'A' or Dispatcher Accept)**:
     - State transitions atomically to `accepted` / `assigned`.
     - Active BullMQ timeout is cancelled immediately.
     - Rate Confirmation and BOL dispatch packet are generated and transmitted (DISPATCH-01).
     - Any active spot market listings are auto-withdrawn across Timocom/Transporeon.
     - Waterfall terminates with success.
   - **Path B: Carrier Explicitly Rejects (EDI 990 'D')**:
     - State transitions atomically to `rejected`; rejection reason/remarks logged.
     - Active BullMQ timeout is immediately aborted.
     - Invalidation event clears carrier ranking cache for the lane.
     - System **instantly cascades** to Carrier #2: generates EDI 204, schedules new BullMQ timeout, and emits real-time WebSocket state update.
   - **Path C: Tender Response Time (TRT) Expires (Timeout)**:
     - BullMQ worker wakes up, verifies tender is still `offered`.
     - Atomically marks offer as `expired`.
     - System advances waterfall to Carrier #2.
5. **Sequence Exhaustion & Fallback**:
   - When all candidate carriers have rejected, timed out, or disqualified, the waterfall is exhausted.
   - **Automated Spot Market Handoff**: If enabled and margin semaphore is favorable, auto-publishes to Timocom & Transporeon via existing spot adapters.
   - **High-Priority Dispatcher Alert**: Pushes urgent notifications (Control Tower banner, audio cue, WebSocket push, outbox alert) with complete waterfall rejection audit history.

---

## 2. Expected Behavior Across System Domains

| Phase / Event | Expected Operational Behavior | Technical Requirement |
|---|---|---|
| **Initiation** | Dispatcher selects ranking criteria; system filters out carriers lacking required equipment or ADR certifications. Credit-risk check verifies client is within limit. | Atomic validation, client credit check (403 block if exceeded). |
| **Outbound Tender** | System generates ANSI X12 204 with pickup/delivery appointment windows, stops sequence, and commodity weights; sends to primary carrier; starts BullMQ timer. | `edi204Service.generateOutbound204`, insert `load_tenders` record. |
| **Inbound 990 Decline** | EDI parser decodes 990 action code `D`; cancels active BullMQ job immediately; logs reason; advances waterfall to next carrier with zero dispatcher delay. | Closed-loop integration in `edi990.service.ts` calling `waterfallService.rejectTender`. |
| **Inbound 990 Accept** | EDI parser decodes 990 action code `A`; cancels BullMQ job; transitions load to `assigned`; transmits Rate Con & BOL packet; revokes spot listings. | Atomic `UPDATE load_tenders SET status = 'accepted' WHERE status = 'offered'`. |
| **Timeout (TRT)** | BullMQ worker fires after timeout; marks tender `expired`; emits WebSocket event; triggers `waterfallService.startWaterfall` for next rank. | Resilient distributed locking / optimistic concurrency to prevent duplicate offers. |
| **Sequence Exhaustion** | Rejection or timeout of final candidate evaluates spot market settings. If margin passes safety gate, posts to Timocom/Transporeon; raises high-urgency alert. | `spotPublishingService.handleWaterfallExhaustion` + Control Tower exception broadcast. |
| **Dispatcher Override** | Dispatcher can force-timeout (skip carrier immediately), extend timer (+15/30m), withdraw tender, or manually re-rank carriers. | REST endpoints in `tendering.controller.ts` with real-time UI synchronization. |

---

## 3. Feature Breakdown: Table Stakes, Differentiators, and Anti-Features

### 3.1 Table Stakes (Must-Have for GA)

1. **Sequential Cascading State Machine**:
   - Single-carrier sequential tendering where only one carrier holds an active offer at any time.
   - Atomic database state transitions (`offered` -> `accepted` | `rejected` | `expired` | `withdrawn`) with optimistic concurrency to prevent double-booking.
   - BullMQ delayed job timeout scheduling and cancellation.
2. **Dispatcher-Selectable Ranking Criteria**:
   - Pre-configured ranking strategies accessible in the Dispatch / Load Builder UI:
     - **Least Cost**: Minimizes carrier expense (contracted/quoted rate prioritized).
     - **Maximum Reliability (Service First)**: High weights on historical On-Time In-Full (OTIF) and low bounce rates.
     - **Fastest Response (High Acceptance)**: Prioritizes carriers with rapid EDI 990 response velocity and high acceptance ratios.
     - **Balanced (Default)**: Standard composite (40% On-Time, 35% Acceptance, 25% Cost).
     - **Custom Weights**: Dispatcher slider controls for fine-tuning weights per lane.
3. **Closed-Loop EDI 204 / 990 Sequential Integration**:
   - Automated outbound ANSI ASC X12 204 creation on each cascade step.
   - Inbound ANSI ASC X12 990 rejection (`actionCode = 'D'`) triggers immediate, zero-latency cascade to the next carrier.
   - Inbound 990 acceptance (`actionCode = 'A'`) books the load, halts the waterfall, and auto-dispatches the Rate Confirmation packet.
4. **Waterfall Exhaustion & Spot Market Fallback**:
   - Graceful termination when all routing guide carriers reject or time out.
   - Automated handoff to Timocom and Transporeon if enabled and margin passes the dynamic rate intelligence semaphore.
   - Routing to `manual_review` / `pending_review` if spot is disabled or margin is unfavorable.
5. **High-Urgency Dispatcher Alerting**:
   - Real-time Control Tower visual flag, audio chime, and push notification on sequence exhaustion or carrier timeouts.
   - Actionable alert drawer showing which carriers declined, reasons given, and quick actions (e.g. increase rate, re-tender, post to spot).
6. **Manual Dispatcher Controls**:
   - Force Timeout (immediately expire current carrier and advance to next).
   - Extend Timeout (+15 min, +30 min, custom).
   - Withdraw / Cancel Tender (halts waterfall, returns load to draft or review).
7. **Anti-Starvation / Carrier Exploration**:
   - Epsilon-greedy exploration ($\epsilon = 0.10$) preventing top carriers from monopolizing all tenders and starving backup carriers of evaluation data.

### 3.2 Differentiators (Competitive Edge)

1. **Dynamic Urgency-Adaptive Response Time (Adaptive TRT)**:
   - Instead of static 30-minute windows, timeout scales dynamically based on time remaining until scheduled pickup:
     - Pickup > 48 hours away: 60-minute window (gives carriers time to optimize fleet).
     - Pickup 12–48 hours away: 30-minute window.
     - Pickup 4–12 hours away: 15-minute window.
     - Pickup < 4 hours away (Urgent Recovery): 10-minute window with auto-escalation.
2. **Credit-Risk & Margin Dual Semaphore Guard**:
   - Continuous credit verification: if client's credit status deteriorates or overdue invoices cross thresholds while a waterfall is active, the waterfall pauses before tender acceptance commits company liability.
   - Live margin protection: compares proposed carrier rate against spot market intelligence; warns dispatchers if cascading down the routing guide wipes out margin.
3. **Dual-Channel Fallback for Non-EDI Carriers**:
   - If a ranked carrier is not EDI-capable, seamlessly sends an interactive Outlook Graph email with cryptographically signed, single-use "Accept Tender" and "Decline Tender" web action buttons. Responses feed into the same state machine without separate dispatcher workflow.
4. **Post-Exhaustion Rate Escalation (Dynamic Retendering)**:
   - Configurable automated rate bumping: if waterfall exhausts at base contract rate, option to automatically increment target rate by a configured percentage (e.g. +5% or +€50) and re-tender to Tier 1 carriers before dumping to the spot market.
5. **Visual Waterfall Audit Timeline in Control Tower**:
   - Step-by-step visual audit trail displaying carrier name, rank, time offered, exact elapsed seconds before response, EDI transaction control number link, and rejection code/reason.

### 3.3 Anti-Features (What NOT to Build & Pitfalls to Avoid)

1. **Simultaneous Broadcast Spamming to Contract Carriers**:
   - *Why NOT*: Broadcasting an unassigned contracted load to 10 preferred carriers simultaneously destroys carrier trust ("first to click gets it" leads to carriers refusing to work with the broker/shipper). Broadcast must be strictly restricted to the external Spot Market. Contract routing guides must remain sequential.
2. **Rigid 24/7 Clocks Ignoring Carrier Operating Hours**:
   - *Why NOT*: Expiring a 30-minute tender at 2:30 AM on a Sunday for a carrier whose dispatch office operates 8 AM - 5 PM Monday-Friday unfairly dings the carrier's acceptance metrics and wastes routing guide depth. (Must support business-hours awareness or "pause overnight" settings).
3. **Black-Box Ranking Scores Without Explainability**:
   - *Why NOT*: Dispatchers will bypass or disable automation if they cannot see *why* Carrier B was picked over Carrier A. The UI must always display sub-score breakdowns (Cost, On-Time, Acceptance).
4. **Non-Atomic State Transitions (Double-Booking Race Condition)**:
   - *Why NOT*: If a carrier accepts an offer at second 1,799 while BullMQ fires timeout at second 1,800, both Carrier 1 and Carrier 2 could believe they are booked. Acceptance and expiration must use atomic SQL `UPDATE ... WHERE status = 'offered' RETURNING *` transactions.
5. **Unconstrained Spot Market Dumping (Margin Disregard)**:
   - *Why NOT*: Never auto-publish exhausted loads to spot exchanges without checking the margin semaphore. A spot posting at €2.50/km on a shipper contract paying €1.80/km creates massive unhedged financial losses.
6. **Notification Flood / Alert Fatigue**:
   - *Why NOT*: Do not fire loud siren sounds or intrusive modals on routine carrier timeouts or successful acceptances. Reserve high-urgency notifications exclusively for actionable exceptions (exhaustions, margin halts, urgent loads).

---

## 4. Technical Complexity & Feasibility Analysis

| Feature Component | Complexity | Key Architectural Considerations |
|---|---|---|
| **Dispatcher Ranking Presets & Weighting** | **Low-Medium** | Expose `ranking_criteria` (preset key + custom weights) in `RankCarriersDto`. Pass weights into Python Matching Engine `/rank-carriers` or calculate via TS heuristic fallback. Persist choice on Load record props. |
| **Closed-Loop EDI 990 -> 204 Cascade** | **Medium** | Wire `edi990.service.ts` directly into `waterfallTenderingService.rejectTender()`. Ensure `startWaterfall()` calls `edi204Service.generateOutbound204()` for EDI carriers. Sub-second execution to ensure smooth cascade. |
| **Atomic Timeout Handling & Cancellation** | **Medium** | Prevent race conditions using Postgres row locks (`WHERE status = 'offered'`). BullMQ delayed jobs with deterministic job IDs (`tender-timeout-${tenderId}`). Idempotent cancel functions. |
| **Spot Market Fallback on Exhaustion** | **Low** | Existing `spotPublishingService.handleWaterfallExhaustion` is already built! Needs verification of trigger when final carrier rejects/expires, and wiring into high-urgency notification bus. |
| **High-Urgency Alerting & Control Tower Funnel** | **Low-Medium** | Socket.io event `tendering:exhausted` with priority payload. Control Tower UI drawer with audio notification, banner indicator, and quick-action buttons. |
| **Adaptive Response Times (Urgency TRT)** | **Low** | Compute `timeoutMinutes` as a function of `pickup_date - now` before inserting into `load_tenders` and BullMQ. |

---

## 5. Dependencies on Existing Subsystems

1. **Carrier EDI Exchange (`apps/api/src/domains/edi`)**:
   - *Outbound*: `edi204Service.generateOutbound204(companyId, loadId, { carrierScac })` generates standard ANSI ASC X12 204 records.
   - *Inbound*: `edi990Service.processInbound990(companyId, rawEdi)` parses carrier responses. Must call `waterfallService.rejectTender` or `acceptTender`.
   - *Audit*: `edi_transactions` stores control numbers and raw payloads for compliance.
2. **Spot Market Exchange Connectors (`apps/api/src/domains/spot-market`)**:
   - `spotPublishingService.handleWaterfallExhaustion(companyId, loadId)` evaluates connectivity (Timocom/Transporeon), validates margin gate, and multi-publishes in parallel.
   - `spotPublishingService.withdrawLoadFromSpot(companyId, loadId)` auto-revokes active spot postings when an EDI tender is accepted.
3. **Credit-Risk Semaphore & Invoicing Guard (`apps/api/src/domains/fleet/dispatch-credit.service.ts`)**:
   - Prevents starting a waterfall or booking an offer for a customer/shipper whose credit is blocked (strict HTTP 403).
4. **Matching Engine Microservice (`services/matching-engine`, Python 3.11)**:
   - FastAPI `/rank-carriers` endpoint receives candidate carrier quotes, historical metrics, and dispatcher weights; returns sorted array with composite score and sub-scores.
5. **Background Task Queue (`apps/api/src/workers/tenderingTimeout.worker.ts`, BullMQ + Redis)**:
   - Manages delayed job scheduling (`scheduleTenderTimeout`), cancellation (`cancelTenderTimeout`), and execution of timeouts.
6. **Data Collections Records API (`apps/api/src/domains/records`)**:
   - Loads, Shipments, Stops collection records bridged to the tendering domain for state updates and route data.
7. **Control Tower Frontend (`apps/workspaces/src/components/dispatch/control-tower`)**:
   - Funnel view displaying stages (`pending_review`, `queued`, `active`, `spot_market`, `booked`, `exhausted`), countdown timers, and manual intervention drawers.
