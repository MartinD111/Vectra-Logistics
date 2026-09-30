# Phase 94: Closed-Loop EDI Cascade & Atomic Transitions - Context

**Gathered:** 2026-09-30
**Status:** Ready for planning

<domain>
## Phase Boundary

Intercept inbound EDI 990 responses (declines, accepts, counter-offers), wire them directly into the tendering state machine to cancel pending BullMQ timeouts and immediately cascade the waterfall to the next candidate carrier, auto-generate outbound EDI 204 Cancellation (`01`) on timeouts and dispatcher withdrawals, and harden atomic PostgreSQL concurrency controls against double-booking race conditions.

Adaptive TRT urgency calculation, Epsilon-greedy exploration, and post-exhaustion rate bumping belong to Phase 95. Spot market auto-publishing belongs to Phase 96. Control Tower timeline drawer and manual timeout/override UI buttons belong to Phase 97.
</domain>

<decisions>
## Implementation Decisions

### Concurrency & Race Condition Hardening (CORE-01)
- **D-01:** Strict 409 Conflict rejection for late EDI 990 Accepts: If an inbound EDI 990 Accept (`A`) arrives after a BullMQ timeout has already transitioned the tender to `expired` and advanced the waterfall, the system strictly rejects the late accept with HTTP 409 Conflict. The load offer to the next carrier is preserved (no unseating), and the late response is recorded in `edi_transactions` with an alert emitted to dispatchers.
- **D-02:** Transactional Row Locks (`SELECT ... FOR UPDATE`): Enforce strict serial execution between concurrent BullMQ timeout workers and inbound EDI 990 webhooks by wrapping state transitions in a database transaction and acquiring row-level locks on the `load_tenders` row and parent `collection_records` load row. This eliminates race conditions, dirty reads, and split-brain states.
- **D-03:** Idempotent Audit Linkage for late EDI 990 Declines: If an inbound EDI 990 Decline (`D`) arrives after a tender has already expired or transitioned, accept the payload, record the transaction in `edi_transactions`, link `edi_990_transaction_id` on the historical tender row with carrier remarks, but do NOT trigger an additional cascade.
- **D-04:** Defense-in-Depth BullMQ Worker No-Op: In `tenderingTimeout.worker.ts`, immediately remove the delayed BullMQ job upon tender transition. If the worker has already popped the job concurrently, the transactional row lock and `status = 'offered'` check will detect the transition and cleanly exit with a debug log without error or double-cascading.

### Outbound EDI 204 Cancellation Automation (CORE-04)
- **D-05:** Trigger scope for EDI 204 Cancellation (`01`): Transmit an outbound ANSI ASC X12 204 with Purpose Code `'01'` (Cancellation) whenever a tender times out (`handleTimeout`), is force-timed-out by a dispatcher (`forceTimeout`), or is manually withdrawn (`withdrawTender`). Omit outbound 204 Cancellation on Carrier EDI 990 Decline (`D`), as the carrier explicitly initiated the release.
- **D-06:** EDI 204 Service Interface Extension: Extend `Generate204Dto` in `apps/api/src/domains/edi/edi.types.ts` with `purposeCode?: '00' | '01' | '04'` (defaulting to `'00'`). In `edi204Service.generateOutbound204`, populate segment B2A01 with `options.purposeCode || '00'`. Record `purpose_code` in `edi_transactions.parsed_payload` and update `load_tenders` audit columns.
- **D-07:** Non-Blocking Cancellation Error Resilience: Wrap EDI 204 Cancellation generation and transmission in resilient error handlers. If EDI generation fails (e.g. malformed carrier profile), capture the error message in `load_tenders.error_message` and proceed immediately with the waterfall cascade so next-carrier offering is never stalled.
- **D-08:** Non-EDI (Email Channel) Cancellation Handling: For carriers whose `dispatch_channel === 'email'`, emit real-time WebSocket events (`tendering:expired` / `tendering:cancelled`) now. Defer sending formal email withdrawal packets to Phase 96, where the full interactive cryptographic email dispatch packet (`UI-02`) will be built.

### Inbound EDI 990 Correlation & Cascade Orchestration (CORE-03)
- **D-09:** Active-First Tender Row Correlation: In `edi990Service.processInbound990`, resolve the load from `B1.shipmentId`, then query `load_tenders` for a matching `carrier_scac` and `status = 'offered'`. If no active tender is found, fall back to the most recent historical tender for that carrier on this load to attach audit linkage for late responses.
- **D-10:** Direct Synchronous Service Delegation: `edi990Service` directly invokes `waterfallTenderingService.acceptTender` on Action Code `'A'`, and `waterfallTenderingService.rejectTender` on Action Code `'D'`. This guarantees instant BullMQ timeout cancellation and immediate waterfall cascade to the next ranked carrier without async message broker lag.
- **D-11:** Action Code `'C'` (Conditional / Counter-Offer) Handling: If an inbound EDI 990 arrives with Action Code `'C'`, pause the automated waterfall: cancel the pending BullMQ timeout, set `tender_status = 'counter_offered'`, set load `approval_status = 'pending_review'`, log the carrier's proposed terms/remarks, and emit a high-priority alert to the Control Tower for dispatcher review.
- **D-12:** Full Bidirectional Audit Linkage: Store `transaction.id` in `load_tenders.edi_990_transaction_id`, and persist `{ tender_id, action_code, carrier_scac, remarks }` in `edi_transactions.parsed_payload` for unified end-to-end timeline tracing.

### The Agent's Discretion
- Log formatting for transactional lock acquisition and timeout worker cancellation.
- Specific error message codes stored in `load_tenders.error_message` (e.g., `EDI_204_CANCEL_FAILED`, `LATE_EDI_990_ACCEPT_REJECTED`).
- Helper utility functions for transaction wrapping and row-level locking.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Tendering Domain & State Machine
- `apps/api/src/domains/tendering/waterfall.service.ts` — Waterfall initiation, timeout handling, accept/reject transitions, and cascade logic.
- `apps/api/src/domains/tendering/tendering.repository.ts` — Database operations and stats for eligible carriers.
- `apps/api/src/domains/tendering/tendering.types.ts` — TypeScript definitions for `LoadTender`, `TenderStatus`, and correlation properties.
- `apps/api/src/workers/tenderingTimeout.worker.ts` — BullMQ delayed job scheduler and worker processing tender timeouts.

### EDI Subsystem
- `apps/api/src/domains/edi/edi990.service.ts` — ANSI ASC X12 990 inbound parser and load tender response handler.
- `apps/api/src/domains/edi/edi204.service.ts` — ANSI ASC X12 204 outbound generator and transaction recorder.
- `apps/api/src/domains/edi/edi.repository.ts` — Storage and status queries for `edi_transactions`.
- `apps/api/src/domains/edi/edi.types.ts` — Envelope, segment (B2A purposeCode), and DTO definitions for EDI transactions.
- `apps/api/src/domains/edi/edi.serializer.ts` — Formatter for X12 segments including B2A (`purposeCode: '00' | '01' | '04'`).

### Core Infrastructure
- `apps/api/src/core/db.ts` — PostgreSQL connection pool and transaction helper.
- `apps/api/src/core/realtime/bus.ts` — WebSocket room emitter for `company:${companyId}`.
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `ediSerializer.formatB2a`: Formats B2A segment; already supports `purposeCode: '00' | '04' | '01'`.
- `edi204Service.generateOutbound204`: Generates X12 204 documents, stores in `edi_transactions`, and returns control numbers.
- `tenderingWorker.cancelTenderTimeout`: Removes delayed BullMQ jobs by ID (`tender-timeout-${tenderId}`).
- `waterfallTenderingService.startWaterfall`: Advances waterfall to the next highest-ranked eligible carrier.

### Established Patterns
- Concurrency control: Atomic queries with `RETURNING *` and transactional boundaries (`BEGIN ... SELECT FOR UPDATE ... COMMIT`).
- Resilient domain communication: Direct domain service calls with try-catch non-blocking error absorption.
- Correlation fields: Foreign keys to `edi_transactions` (`edi_204_transaction_id`, `edi_990_transaction_id`) on `load_tenders`.

### Integration Points
- `apps/api/src/domains/edi/edi990.service.ts`: Correlate `load_tenders` row, set `edi_990_transaction_id`, invoke `acceptTender` or `rejectTender`.
- `apps/api/src/domains/tendering/waterfall.service.ts`: In `handleTimeout`, `forceTimeout`, and `withdrawTender`, invoke `edi204Service.generateOutbound204` with `purposeCode: '01'`.
- `apps/api/src/domains/edi/edi.types.ts`: Add `purposeCode?: '00' | '01' | '04'` to `Generate204Dto`.
- `apps/api/src/workers/tenderingTimeout.worker.ts`: Handle no-op gracefully if tender is no longer in `'offered'` status.
</code_context>

<specifics>
## Specific Ideas

- When an inbound EDI 990 decline arrives, the cascade to carrier #2 should happen within the same execution path, minimizing idle dispatch wait times.
- Outbound EDI 204 cancellations should clearly reflect purpose code `'01'` in the B2A segment so carrier TMS systems automatically release reserved equipment without human intervention.
- The 409 Conflict error on late accept protects the carrier ecosystem from double-booking disputes.
</specifics>

<deferred>
## Deferred Ideas

- Urgency-adaptive TRT calculation, Epsilon-greedy exploration, credit-risk re-check, and rate escalation — Phase 95.
- Timocom & Transporeon spot market auto-fallback, margin semaphore gate, and interactive email dispatch packet (UI-02) — Phase 96.
- Control Tower visual waterfall audit timeline drawer and manual dispatcher override buttons (UI-01, CORE-05) — Phase 97.
</deferred>

---

*Phase: 94-closed-loop-edi-cascade-atomic-transitions*
*Context gathered: 2026-09-30*
