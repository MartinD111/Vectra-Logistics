# Pitfalls for Automated Load Tendering Waterfall

This document identifies common mistakes, architectural traps, and integration pitfalls when **adding** an Automated Load Tendering Waterfall to Vectra's existing logistics architecture (specifically integrating with ANSI ASC X12 EDI 204/990, Spot Market fallback on Timocom/Transporeon, the Python Matching Engine, and the Credit-Risk Semaphore Guard).

---

## 1. Disjointed Inbound EDI 990 & Waterfall Cascade
**Pitfall:** Decoupling inbound carrier responses from the waterfall state machine.
*   **Context in Codebase:** In `apps/api/src/domains/edi/edi990.service.ts` (`processInbound990`), an inbound decline (`actionCode === 'D'`) sets `tender_status = 'declined'` on the `collection_records` load props, logs the transaction in `edi_transactions`, and invalidates cache. However, it does not invoke `waterfallTenderingService.rejectTender()` or cancel the pending BullMQ timeout job.
*   **Warning Signs:** Loads sit stagnant for 30–60 minutes after a carrier explicitly rejects a load in 90 seconds; average booking cycle times skyrocket; dispatchers observe carriers declining in EDI logs while the Control Tower displays the tender as still "Offered" with a running countdown timer.
*   **Technical Root Cause:** Treating EDI 990 processing merely as a document parser/audit logger rather than an event source that drives the core tendering finite state machine (FSM). The active `load_tenders` record remains in `status = 'offered'` until the delayed BullMQ job fires.
*   **Prevention Strategy:**
    1. Bind `processInbound990` directly to `waterfallTenderingService.rejectTender(companyId, activeTenderId, remarks)` on `actionCode === 'D'`, and `waterfallTenderingService.acceptTender(companyId, activeTenderId)` on `actionCode === 'A'`.
    2. Immediately cancel the scheduled BullMQ timeout job (`cancelTenderTimeout(tenderId)`).
    3. Trigger immediate execution of `startWaterfall()` for rank $N+1$ without waiting for timeout expiration.
*   **Target Phase:** Phase 1 — EDI 990 Inbound Event Loop & State Machine Convergence.

---

## 2. The "Unretracted Tender" / Phantom Booking Trap (Missing EDI 204 Cancellation `01`)
**Pitfall:** Advancing to the next carrier on timeout or decline without transmitting an explicit EDI 204 Cancellation (`B2A01 = '01'`) to the previous carrier.
*   **Context in Codebase:** `waterfall.service.ts` simply marks the old tender record as `expired` or `cancelled` and offers the load to candidate $N+1$. But in carrier TMS platforms (McLeod, TMW, Trimble), once an EDI 204 Original (`00`) is received, the load remains active on the carrier's dispatch board until explicitly cancelled.
*   **Warning Signs:** Carrier $N$ sends an EDI 990 "Accepted" 5 minutes *after* timeout, just as Carrier $N+1$ accepts via EDI 204; two trucks arrive at the shipper's warehouse dock for the same shipment; carrier submits a Truck-Ordered-Not-Used (TONU) claim (€150–€350 per incident).
*   **Technical Root Cause:** Assuming local database state transitions (`status = 'expired'`) propagate to external EDI trading partners without transmitting standardized EDI cancel segments (`B2A*01` Transaction Set Purpose Code).
*   **Prevention Strategy:**
    1. When a tender expires, is force-timed-out, or is withdrawn, the system must synchronously generate and dispatch an outbound EDI 204 with `B2A01 = '01'` (Cancellation) referencing the original shipment ID/control number before tendering to the next carrier.
    2. Enforce a mandatory "cooling-off" / revocation grace period (e.g. 60–120 seconds) or require 997 Functional Acknowledgment for the cancellation before releasing the load to the next carrier if the previous carrier has high latency.
*   **Target Phase:** Phase 2 — EDI 204 Sequential Tendering & Retraction Protocol.

---

## 3. Concurrency & Race Conditions: Late Acceptance vs. Timeout vs. Manual Dispatch
**Pitfall:** Non-atomic state check between delayed BullMQ worker execution, inbound EDI 990 receipt, and dispatcher manual override.
*   **Context in Codebase:** BullMQ worker `tenderingTimeout.worker.ts` processes timeout concurrently with incoming Express HTTP requests on `/api/v1/edi/inbound/990` or `/api/v1/tendering/loads/:id/assign`.
*   **Warning Signs:** Database records show two tenders marked `status = 'accepted'` for the same `load_id`; conflicting dispatch packets sent to two different carriers; primary keys or unique index violations during rate con generation.
*   **Technical Root Cause:** Multi-step `SELECT` followed by `UPDATE` queries without pessimistic row locking or atomic condition clauses.
*   **Prevention Strategy:**
    1. Enforce strict atomic conditional SQL updates:
       `UPDATE load_tenders SET status = 'accepted', responded_at = NOW() WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *;`
    2. If the update returns 0 rows, the operation failed (tender was already expired, cancelled, or accepted).
    3. If an inbound EDI 990 "Accept" arrives for an already expired tender, reject the transaction with an EDI 997/reject notice or post an urgent exception banner in the Control Tower rather than overwriting the newly assigned carrier.
*   **Target Phase:** Phase 1 — State Machine & Concurrency Control.

---

## 4. Spot Market Auto-Publish "Double-Commitment" & Cancellation Latency
**Pitfall:** Cascading to the Spot Market (Timocom / Transporeon) upon waterfall exhaustion without instant atomic withdrawal locks when a carrier accepts or a dispatcher manually assigns.
*   **Context in Codebase:** In `waterfall.service.ts` and `spot-publishing.service.ts`, when carrier rankings are exhausted, `handleWaterfallExhaustion` auto-publishes to external spot exchanges.
*   **Warning Signs:** A load is accepted by a contracted carrier while a spot broker on Timocom simultaneously confirms freight booking; broker account threatened with suspension on Timocom/Transporeon for backing out of published freight; frantic dispatcher calls to revoke spot listings.
*   **Technical Root Cause:** External freight exchange APIs have inherent network latency (500ms–5s) to process listing removals (`withdrawLoadFromSpot`). If a local assignment occurs during this window, both commitments become legally binding under European transport conventions.
*   **Prevention Strategy:**
    1. **Two-Phase Handoff Lock:** When a load is published on the spot market, place an exclusive soft-lock on the load record (`spot_exclusive_lock = true`).
    2. If a local dispatcher attempts manual assignment or a late EDI tender response arrives while active on spot exchanges, the system must initiate synchronous spot deletion via API adapters and require confirmation of delisting before releasing the assignment lock.
    3. Implement webhook listeners for external exchange bookings to immediately abort and cancel internal waterfall sequences.
*   **Target Phase:** Phase 4 — Spot Market Fallback & Deconfliction Guard.

---

## 5. Spot Market Margin Gate Mismatch & Silent Freight Abandonment
**Pitfall:** Waterfall exhaustion routes to Spot Market, but the spot publishing service silently halts due to negative/unfavorable margin without alarming dispatchers.
*   **Context in Codebase:** In `spot-publishing.service.ts` (lines 90–99), if `rateIntelligence.comparison.semaphore === 'unfavorable'`, the load is blocked from auto-publishing and marked `approval_status = 'pending_review'`, `approval_reason = 'SPOT_MARGIN_VIOLATION'`.
*   **Warning Signs:** High-priority loads sit untouched for hours in `pending_review` with no active carrier and no spot posting; shippers call demanding to know why their load hasn't picked up; freight misses pickup appointment windows.
*   **Technical Root Cause:** Spot market spot prices in volatile lanes often exceed contract rates, triggering margin violation blocks. While the block protects profitability, if it is treated as a passive state rather than a high-severity operational emergency, the load is effectively abandoned.
*   **Prevention Strategy:**
    1. When spot publishing is blocked due to margin, trigger an immediate high-priority Socket.io notification (`tendering:exhausted_margin_blocked`) with visual pulsing alert in the Dispatcher Control Tower.
    2. Provide a one-click "Dispatcher Margin Override & Publish" modal displaying the exact spot rate deficit, projected loss, and customer rate renegotiation tool.
    3. Calculate "Time-to-Pickup" urgency: if pickup is within < 4 hours, escalate notification to desktop audio push and dispatcher alert banner.
*   **Target Phase:** Phase 4 — Spot Market Fallback & Margin Guardrails.

---

## 6. Dispatcher-Selectable Ranking Criteria: Cache Poisoning & Model Incoherence
**Pitfall:** Caching carrier rankings without hashing dispatcher-selected criteria, or allowing conflicting objective weights.
*   **Context in Codebase:** `CarrierRankingService.rankCarriersForLoad` caches ranking results in Redis using `cacheKey = tendering:rank:${companyId}:${options.loadId}` with a 15-minute TTL.
*   **Warning Signs:** Dispatcher switches ranking criteria from "Lowest Cost" to "Highest On-Time Reliability" or "Shortest Transit Time", but the carrier waterfall order remains unchanged; urgent automotive freight tendered to low-cost, low-reliability carriers; dispatchers lose confidence in ranking filters.
*   **Technical Root Cause:** The Redis cache key only includes `companyId` and `loadId`, ignoring `weightOnTime`, `weightAcceptance`, `weightCost`, and custom dispatcher ranking preferences. Furthermore, unvalidated floating-point weights passed to the Python `/rank-carriers` engine can cause skewed or non-normalized composite scores.
*   **Prevention Strategy:**
    1. Generate a deterministic SHA-256 hash of all ranking parameters and criteria weights and append it to the Redis cache key:
       `tendering:rank:${companyId}:${loadId}:${criteriaHash}`.
    2. Validate that selectable criteria weights strictly normalize to $1.0$ (`weight_on_time + weight_acceptance + weight_cost === 1.00`) via Zod schema before calling the Python Matching Engine.
    3. Invalidate ranking caches immediately when a dispatcher modifies carrier criteria in the UI.
*   **Target Phase:** Phase 3 — Dynamic Ranking Criteria & Strategy Engine.

---

## 7. Bypassing the Strict Credit-Risk Semaphore Guard (HTTP 403)
**Pitfall:** Auto-accepting tenders or assigning loads upon EDI 990 receipt without re-validating the shipper's financial credit limit.
*   **Context in Codebase:** Phase 65 established an unbypassable credit-risk guard on `action.load.assign` and `assignEquipmentAndDriver`: if a client is over their credit limit, assignment MUST return HTTP 403. However, an automated background worker (`waterfall.service.ts` or `edi990.service.ts`) directly writes `carrier: acceptedTender.carrier_id` to collection records.
*   **Warning Signs:** Loads dispatched to high-cost carriers for clients who are currently 60+ days overdue or exceeding their credit limit; accounting reports uncollectible accounts receivables for auto-tendered freight; bypass of Phase 65 credit invariant.
*   **Technical Root Cause:** Assuming that because the load was credit-approved when created 4 hours ago, the client's financial standing has not changed by the time Carrier #4 in the waterfall accepts the load.
*   **Prevention Strategy:**
    1. Re-evaluate the client credit-risk check synchronously inside `waterfallTenderingService.acceptTender()` and `Edi990Service.processInbound990()`.
    2. If the client semaphore has shifted to RED (over credit limit or bad debt), do not transition to `assigned`. Place the load in `credit_hold`, immediately notify dispatch and credit management, and withhold outbound Rate Con transmission.
*   **Target Phase:** Phase 1 / Phase 5 — Financial Guard & Invariant Enforcement.

---

## 8. Time-Zone & Operating Hours Blindspot (The "Midnight Waterfall")
**Pitfall:** Running static 30-minute waterfall timeouts outside carrier business hours or on regional public holidays.
*   **Context:** Tendering a load on Friday at 19:30 CET to carriers whose dispatch teams operate 08:00–17:00 Monday–Friday.
*   **Warning Signs:** Zero acceptance rate for evening/weekend tenders; multiple carriers expire consecutively without a single response; loads prematurely dumped onto the spot market or exhausted overnight; carrier complaints about unfair ranking penalties for non-response during off-hours.
*   **Technical Root Cause:** Treating time as a continuous homogenous counter rather than business-operating minutes.
*   **Prevention Strategy:**
    1. Add an "Operating Hours Window" configuration to carrier profiles (e.g. 08:00–18:00 CET, working days).
    2. If a tender is initiated outside business hours, either:
       - Pause timeout countdown until the next business day 08:00, OR
       - Allow dispatchers to choose between "Standard Working Hours Waterfall" and "Urgent 24/7 Expedited Waterfall".
*   **Target Phase:** Phase 3 — Timeout & Routing Guide Intelligence.

---

## 9. Excessive Waterfall Depth & Cascading Delay Penalty
**Pitfall:** Allowing waterfalls with 8–10 carrier tiers, leading to delayed freight coverage and high tender fatigue.
*   **Context:** Shippers setting deep waterfalls hoping to find a cheap contract carrier.
*   **Warning Signs:** Industry data shows carrier acceptance drops below 50% past Rank 3 and below 20% past Rank 5; every sequential rejection adds ~30–45 minutes of delay; by the time the load reaches the spot market, the pickup window is less than 2 hours away, doubling the spot price premium.
*   **Technical Root Cause:** Lack of depth constraints or time-to-pickup adaptive throttling in the waterfall configuration.
*   **Prevention Strategy:**
    1. Hard-cap automated waterfall depth to a maximum of 3 to 4 carriers before automatic escalation to spot market or dispatcher manual review.
    2. Implement dynamic timeout compression: as pickup time approaches (e.g. $< 6$ hours to scheduled pickup), automatically compress timeout windows from 30 minutes down to 10–15 minutes, or skip to spot market immediately.
*   **Target Phase:** Phase 3 — Dynamic Ranking Criteria & Strategy Engine.

---

## 10. Audit Trail & Explainability Deficit (Dispatcher Overrides & Distrust)
**Pitfall:** Opaque "black box" decisions leading dispatchers to cancel waterfalls and revert to manual offline phone calls.
*   **Context in Codebase:** Dispatchers need to see why a carrier was selected or rejected in the Control Tower drawer.
*   **Warning Signs:** Dispatcher manual override rate exceeds 60%; dispatchers immediately cancel automated waterfalls; lack of accountability when rate confirmation rates differ from historical quotes.
*   **Technical Root Cause:** Failure to store comprehensive scoring breakdowns and event histories at each waterfall hop.
*   **Prevention Strategy:**
    1. Record granular hop-by-hop audit telemetry in `load_tenders` table: composite score, sub-scores (cost, on-time, acceptance), rejection reason, and response latency.
    2. Display plain-language diagnostic cards in the Control Tower: *"Tendered to Carrier A (Rank 1: 96% on-time, €1,100). Rejected via EDI 990 ('No equipment in Berlin'). Cascaded to Carrier B (Rank 2: 91% on-time, €1,150)."*
*   **Target Phase:** Phase 5 — Control Tower UI, Explainability & Observability.
