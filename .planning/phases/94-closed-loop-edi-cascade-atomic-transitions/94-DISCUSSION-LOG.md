# Phase 94: Closed-Loop EDI Cascade & Atomic Transitions - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-30
**Phase:** 94-closed-loop-edi-cascade-atomic-transitions
**Areas discussed:** Late Inbound Responses & Concurrency, EDI 204 Cancellation (01) Automation, EDI 990 Correlation & Waterfall Cascade

---

## Late Inbound Responses & Concurrency

| Option | Description | Selected |
|--------|-------------|----------|
| Strict fail (409 Conflict) & preserve next carrier | Reject late accept, log as late in audit trail, and emit an alert without unseating the new carrier | ✓ |
| Grace Period (e.g. 60s) | If the next carrier hasn't accepted yet, cancel the new offer and grant the load to the late-accepting carrier | |
| Dispatcher Manual Review | Instantly pause the waterfall and flag the load for dispatcher manual adjudication | |

**User's choice:** Strict fail (409 Conflict) & preserve next carrier
**Notes:** Double-booking prevention is critical. Once the timeout passes and a new carrier is offered, the late carrier has missed their window.

| Option | Description | Selected |
|--------|-------------|----------|
| Transactional Row Locks (SELECT ... FOR UPDATE within SQL transaction) | Explicitly lock the load and active tender rows during transition to serialize concurrent events and ensure only one worker/webhook mutates the state | ✓ |
| Conditional Atomic UPDATE alone | Rely strictly on `UPDATE ... WHERE status = 'offered' RETURNING *` without explicit transaction locking | |
| Distributed Redis Lock | Acquire a short-lived Redis mutex lock (keyed on loadId) before processing tender transitions across instances | |

**User's choice:** Transactional Row Locks (SELECT ... FOR UPDATE within SQL transaction)
**Notes:** Eliminates race conditions and guarantees strict serialization.

| Option | Description | Selected |
|--------|-------------|----------|
| Idempotent Audit Linkage | Accept the 990, record the transaction in edi_transactions, link edi_990_transaction_id on the expired tender row with remarks, but do NOT trigger another cascade | ✓ |
| Hard 409 Conflict | Throw an HTTP 409 error indicating the tender has already expired and cannot accept response data | |
| Ignore / No-op | Store raw EDI transaction for EDI audit but leave load_tenders untouched | |

**User's choice:** Idempotent Audit Linkage
**Notes:** Late declines should be recorded for carrier compliance and statistics without disturbing the already-progressed waterfall.

| Option | Description | Selected |
|--------|-------------|----------|
| Defense-in-Depth No-Op | Cancel the job from the queue immediately; if the job worker was already in-flight, the transactional row lock and status='offered' check will detect the transition and cleanly exit with a debug log (no error, no double-cascade) | ✓ |
| Strict Worker Abort | Worker throws a concurrency warning error and pushes the job to BullMQ failed list for manual review | |
| You decide | Worker delegates resolution to service handler | |

**User's choice:** Defense-in-Depth No-Op
**Notes:** Ensures workers cleanly exit when job was already resolved by an incoming webhook.

---

## EDI 204 Cancellation (01) Automation

| Option | Description | Selected |
|--------|-------------|----------|
| Send 204 (01) on Timeout, Force-Timeout, and Withdrawal; Skip on 990 Decline (D) | If the carrier explicitly declined the tender, they already released the load, so no cancellation 204 is needed | ✓ |
| Send 204 (01) on ALL terminations including 990 Decline (D) | Transmit a formal EDI 204 Cancellation for every non-accepted tender state for strict bidirectional closure | |
| You decide | Standard logistics pattern | |

**User's choice:** Send 204 (01) on Timeout, Force-Timeout, and Withdrawal; Skip on 990 Decline (D)
**Notes:** Carriers who decline don't need a cancellation sent back to them.

| Option | Description | Selected |
|--------|-------------|----------|
| Extend Generate204Dto with purposeCode ('00' \| '01') | Support purposeCode directly in `generateOutbound204`, setting B2A01 to '01' for cancellations, recorded in edi_transactions parsed_payload and audit log | ✓ |
| Dedicated helper method | Add `edi204Service.generateCancellation204(...)` that wraps `generateOutbound204` with preset purposeCode '01' | |
| You decide | Internal architecture decision | |

**User's choice:** Extend Generate204Dto with purposeCode ('00' | '01')
**Notes:** Flexible and clean extension to existing EDI 204 generator.

| Option | Description | Selected |
|--------|-------------|----------|
| Non-Blocking with Audit Logging | Catch any EDI cancellation errors gracefully, record the failure in load_tenders.error_message, and immediately advance the waterfall so next carrier offer is never stalled | ✓ |
| Retry Queue via BullMQ | Retry the cancellation transmission up to 3 times before advancing to the next carrier | |
| You decide | System default | |

**User's choice:** Non-Blocking with Audit Logging
**Notes:** Waterfall progression must not be halted if external EDI generation encounters a formatting or network issue.

| Option | Description | Selected |
|--------|-------------|----------|
| WebSocket event & defer email send to Phase 96 | Emit real-time socket events now; defer the formal email withdrawal notification to Phase 96 when the full interactive email dispatch packet (UI-02) is implemented | ✓ |
| Send plain-text withdrawal email immediately | Use existing mail sender to transmit a simple text withdrawal notice to the carrier's email address | |
| You decide | Roadmap alignment | |

**User's choice:** WebSocket event & defer email send to Phase 96
**Notes:** Email packet generation is cleanly scoped to Phase 96.

---

## EDI 990 Correlation & Waterfall Cascade

| Option | Description | Selected |
|--------|-------------|----------|
| Active-First with Historical Fallback | Find the tender matching `load_id`, `carrier_scac`, and `status = 'offered'`. If none is active, locate the most recent tender for that carrier on this load to link audit data (late response) | ✓ |
| Strict Active-Only | Require an exact match on `status = 'offered'`; throw an error immediately if the tender is already in another state | |
| You decide | Service correlation preference | |

**User's choice:** Active-First with Historical Fallback
**Notes:** Ensures both in-flight responses and late responses link to the proper tender rows.

| Option | Description | Selected |
|--------|-------------|----------|
| Direct Service Delegation | Call `waterfallTenderingService.acceptTender` or `rejectTender` synchronously inside `edi990Service`, ensuring atomic state transition, instant timeout cancellation, and immediate cascade triggering without async pub/sub lag | ✓ |
| Event Bus Decoupling | Emit an internal event and have an async event listener call the waterfall service | |
| You decide | Latency and simplicity preference | |

**User's choice:** Direct Service Delegation
**Notes:** Instant cascade is essential to keep tendering moving fast.

| Option | Description | Selected |
|--------|-------------|----------|
| Pause Waterfall & Route to Manual Review | Treat 'C' (Counter-Offer) as an exception—cancel the timeout job, flag the tender as 'counter_offered', route load to dispatcher manual review with carrier remarks, and alert dispatchers | ✓ |
| Treat as Decline (D) | Since automated waterfall assumes fixed contract rate, treat 'C' as decline and immediately cascade to next carrier | |
| You decide | Business rule choice | |

**User's choice:** Pause Waterfall & Route to Manual Review
**Notes:** Counter-offers require human dispatcher decision (accepting a different rate or transit time).

| Option | Description | Selected |
|--------|-------------|----------|
| Full Bidirectional Audit Linkage | Store transaction.id in load_tenders.edi_990_transaction_id, and include tender_id, action_code, carrier_scac, and remarks in edi_transactions.parsed_payload for seamless cross-table querying | ✓ |
| Unidirectional Linkage | Only update load_tenders.edi_990_transaction_id | |
| You decide | Database schema pattern | |

**User's choice:** Full Bidirectional Audit Linkage
**Notes:** Enables seamless querying in Control Tower and audit reports.

---

## the agent's Discretion

- Error message codes (e.g. `LATE_EDI_990_ACCEPT_REJECTED`, `EDI_204_CANCEL_FAILED`).
- Specific lock timeouts and transaction helper utilities.

## Deferred Ideas

- Adaptive TRT urgency calculation and Epsilon-greedy exploration — Phase 95.
- Timocom / Transporeon Spot Market auto-fallback — Phase 96.
- Control Tower visual audit timeline drawer — Phase 97.
