# Milestone v15.0 Roadmap: Automated Load Tendering Waterfall

## Overview
This roadmap outlines the phases to build the Automated Load Tendering Waterfall, spanning database updates, state machine integration with EDI, Spot Market fallback, and Control Tower observability.

## Phase 93: Tendering Schema, Ranking Config & Bridge
**Goal:** Setup DB extensions for EDI transaction correlation and configure dispatcher ranking criteria profiles bridging to the Python Ranking API.
**Requirements:** `RANK-01`, `RANK-02`, `CORE-02`
**Success Criteria:**
1. Database migration successfully adds `edi_204_transaction_id` and `edi_990_transaction_id` to `load_tenders` and ranking criteria props to collection records.
2. Dispatcher can select from pre-configured ranking presets (Balanced, Cost, Reliability) which successfully retrieve correctly weighted ordered candidates from the Python Matching Engine API.
3. Outbound EDI 204 Original (`00`) generation is programmatically triggered when a new `load_tenders` record is inserted with `status = 'offered'`.

## Phase 94: Closed-Loop EDI Cascade & Atomic Transitions
**Goal:** Intercept inbound EDI 990 rejections to atomically cascade the waterfall, auto-dispatch EDI 204 cancellations, and harden concurrency controls.
**Requirements:** `CORE-01`, `CORE-03`, `CORE-04`
**Success Criteria:**
1. Inbound EDI 990 decline (`D`) instantly aborts the active BullMQ timeout job and immediately offers the load to the next ranked carrier (triggering EDI 204).
2. Outbound EDI 204 Cancellation (`01`) is correctly transmitted to any carrier whose tender times out or is force-cancelled.
3. Atomic `UPDATE ... RETURNING *` guarantees block concurrent race conditions (e.g., late EDI 990 Accept vs BullMQ timeout).

## Phase 95: Tendering Intelligence, Semaphores & Edge-cases
**Goal:** Implement Epsilon exploration, Urgency-Adaptive timeouts, Credit-Risk invariant re-checks, and post-exhaustion rate bumping.
**Requirements:** `RANK-03`, `RANK-04`, `FALL-03`, `FALL-04`
**Success Criteria:**
1. `Tender Response Time (TRT)` timeout window is dynamically calculated based on proximity to scheduled pickup.
2. Epsilon-greedy exploration ($\epsilon = 0.10$) randomly promotes lower-ranked carriers during ranking to prevent starvation.
3. The client's Credit-Risk status is synchronously evaluated before finalizing a carrier acceptance, halting assignment and issuing an alert if deteriorated.
4. On sequence exhaustion, target rate is escalated (e.g. +5%) and a re-tender cycle initiated prior to spot market release.

## Phase 96: Spot Market Auto-Fallback & Exhaustion Pipeline
**Goal:** Gracefully handle waterfall exhaustion by auto-posting to the Spot Market (subject to margin semaphore) and emitting high-urgency alerts.
**Requirements:** `FALL-01`, `FALL-02`, `FALL-05`, `UI-02`
**Success Criteria:**
1. Sequence exhaustion routes the load to the Timocom/Transporeon spot exchange adapters.
2. The dynamic rate intelligence margin gate synchronously blocks publishing and flags for manual review if the current spot market pricing is unfavorable.
3. High-priority alerts (WebSocket, audio chime, and email) are fired exclusively on exhaustion or margin violation events.
4. Non-EDI carriers receive an interactive Microsoft Graph email dispatch packet with clickable, cryptographic Accept/Decline web buttons in lieu of EDI.

## Phase 97: Control Tower Waterfall Observability & Manual Overrides
**Goal:** Provide dispatchers with real-time visual tracking of the waterfall audit trail and manual intervention controls in the UI.
**Requirements:** `CORE-05`, `UI-01`
**Success Criteria:**
1. `TenderDetailDrawer` visually renders a chronological audit timeline of the waterfall, displaying carrier rank, response elapsed time, and EDI transmission status.
2. Dispatchers can manually force a timeout on a lagging carrier, bumping the waterfall to the next candidate instantly.
3. Dispatchers can manually extend a timeout window or withdraw an active tender entirely, resetting the state machine safely.

## Completed Phases
- **Phase 93: Tendering Schema, Ranking Config & Bridge** (Completed 2026-09-29) — Added EDI 204/990 correlation columns, weight preset normalization, synchronous outbound EDI 204 trigger, resilient error handling, email fallback, and dispatcher UI components.

