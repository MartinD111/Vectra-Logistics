# Phase 94: Closed-Loop EDI Cascade & Atomic Transitions - Research

**Researched:** 2026-09-30
**Domain:** Carrier EDI Tendering, Closed-Loop Cascade, Concurrency & Concurrency Control, BullMQ Timeout Cancellation
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Concurrency & Race Condition Hardening (CORE-01)
- **D-01:** Strict 409 Conflict rejection for late EDI 990 Accepts: If an inbound EDI 990 Accept (`A`) arrives after a BullMQ timeout has already transitioned the tender to `expired` and advanced the waterfall, the system strictly rejects the late accept with HTTP 409 Conflict. The load offer to the next carrier is preserved (no unseating), and the late response is recorded in `edi_transactions` with an alert emitted to dispatchers.
- **D-02:** Transactional Row Locks (`SELECT ... FOR UPDATE`): Enforce strict serial execution between concurrent BullMQ timeout workers and inbound EDI 990 webhooks by wrapping state transitions in a database transaction and acquiring row-level locks on the `load_tenders` row and parent `collection_records` load row. This eliminates race conditions, dirty reads, and split-brain states.
- **D-03:** Idempotent Audit Linkage for late EDI 990 Declines: If an inbound EDI 990 Decline (`D`) arrives after a tender has already expired or transitioned, accept the payload, record the transaction in `edi_transactions`, link `edi_990_transaction_id` on the historical tender row with carrier remarks, but do NOT trigger an additional cascade.
- **D-04:** Defense-in-Depth BullMQ Worker No-Op: In `tenderingTimeout.worker.ts`, immediately remove the delayed BullMQ job upon tender transition. If the worker has already popped the job concurrently, the transactional row lock and `status = 'offered'` check will detect the transition and cleanly exit with a debug log without error or double-cascading.

#### Outbound EDI 204 Cancellation Automation (CORE-04)
- **D-05:** Trigger scope for EDI 204 Cancellation (`01`): Transmit an outbound ANSI ASC X12 204 with Purpose Code `'01'` (Cancellation) whenever a tender times out (`handleTimeout`), is force-timed-out by a dispatcher (`forceTimeout`), or is manually withdrawn (`withdrawTender`). Omit outbound 204 Cancellation on Carrier EDI 990 Decline (`D`), as the carrier explicitly initiated the release.
- **D-06:** EDI 204 Service Interface Extension: Extend `Generate204Dto` in `apps/api/src/domains/edi/edi.types.ts` with `purposeCode?: '00' | '01' | '04'` (defaulting to `'00'`). In `edi204Service.generateOutbound204`, populate segment B2A01 with `options.purposeCode || '00'`. Record `purpose_code` in `edi_transactions.parsed_payload` and update `load_tenders` audit columns.
- **D-07:** Non-Blocking Cancellation Error Resilience: Wrap EDI 204 Cancellation generation and transmission in resilient error handlers. If EDI generation fails (e.g. malformed carrier profile), capture the error message in `load_tenders.error_message` and proceed immediately with the waterfall cascade so next-carrier offering is never stalled.
- **D-08:** Non-EDI (Email Channel) Cancellation Handling: For carriers whose `dispatch_channel === 'email'`, emit real-time WebSocket events (`tendering:expired` / `tendering:cancelled`) now. Defer sending formal email withdrawal packets to Phase 96, where the full interactive cryptographic email dispatch packet (`UI-02`) will be built.

#### Inbound EDI 990 Correlation & Cascade Orchestration (CORE-03)
- **D-09:** Active-First Tender Row Correlation: In `edi990Service.processInbound990`, resolve the load from `B1.shipmentId`, then query `load_tenders` for a matching `carrier_scac` and `status = 'offered'`. If no active tender is found, fall back to the most recent historical tender for that carrier on this load to attach audit linkage for late responses.
- **D-10:** Direct Synchronous Service Delegation: `edi990Service` directly invokes `waterfallTenderingService.acceptTender` on Action Code `'A'`, and `waterfallTenderingService.rejectTender` on Action Code `'D'`. This guarantees instant BullMQ timeout cancellation and immediate waterfall cascade to the next ranked carrier without async message broker lag.
- **D-11:** Action Code `'C'` (Conditional / Counter-Offer) Handling: If an inbound EDI 990 arrives with Action Code `'C'`, pause the automated waterfall: cancel the pending BullMQ timeout, set `tender_status = 'counter_offered'`, set load `approval_status = 'pending_review'`, log the carrier's proposed terms/remarks, and emit a high-priority alert to the Control Tower for dispatcher review.
- **D-12:** Full Bidirectional Audit Linkage: Store `transaction.id` in `load_tenders.edi_990_transaction_id`, and persist `{ tender_id, action_code, carrier_scac, remarks }` in `edi_transactions.parsed_payload` for unified end-to-end timeline tracing.

### the agent's Discretion
- Log formatting for transactional lock acquisition and timeout worker cancellation.
- Specific error message codes stored in `load_tenders.error_message` (e.g., `EDI_204_CANCEL_FAILED`, `LATE_EDI_990_ACCEPT_REJECTED`).
- Helper utility functions for transaction wrapping and row-level locking.

### Deferred Ideas (OUT OF SCOPE)
- Urgency-adaptive TRT calculation, Epsilon-greedy exploration, credit-risk re-check, and rate escalation — Phase 95.
- Timocom & Transporeon spot market auto-fallback, margin semaphore gate, and interactive email dispatch packet (UI-02) — Phase 96.
- Control Tower visual waterfall audit timeline drawer and manual dispatcher override buttons (UI-01, CORE-05) — Phase 97.
</user_constraints>

<research_summary>
## Summary

Phase 94 closes the automated load tendering loop by interconnecting the inbound EDI 990 response parser with the `WaterfallTenderingService` state machine, adding automatic EDI 204 Cancellation (`01`) transmission, and establishing strict concurrency controls via PostgreSQL transactional row locks (`SELECT ... FOR UPDATE`).

In Phase 93, the system established outbound EDI 204 Original (`00`) generation and carrier ranking configuration. However, inbound EDI 990 responses were only updating the generic `collection_records` Loads table without interacting with `load_tenders`, leaving active BullMQ timeout jobs ticking and failing to cascade rejected loads to the next candidate carrier. Furthermore, timeouts, force-timeouts, and withdrawals did not transmit EDI 204 Cancellation documents, and concurrent worker executions risked double-booking race conditions.

By adopting transactional row locking, active-first tender correlation, and resilient synchronous delegation between `Edi990Service` and `WaterfallTenderingService`, Phase 94 eliminates race conditions and ensures immediate, atomic cascades.

**Primary recommendation:** Implement a transaction-wrapped state mutation pattern in `WaterfallTenderingService` using `SELECT ... FOR UPDATE` on `load_tenders`, wire `Edi990Service` directly to `acceptTender` and `rejectTender` with active-first correlation, and extend `Edi204Service` with `purposeCode` support to automatically emit `01` cancellations on all timeout and withdrawal paths.
</research_summary>

<standard_stack>
## Standard Stack

### Core
| Library / Component | Version | Purpose | Why Standard |
|---------------------|---------|---------|--------------|
| `pg` (Pool & PoolClient) | 8.11.3 | PostgreSQL client & transaction orchestration | Native connection checkout enables `BEGIN ... SELECT FOR UPDATE ... COMMIT/ROLLBACK` serialization |
| `bullmq` | 5.76.0 | Distributed job queue for delayed timeout execution | Delayed jobs with explicit `jobId = tender-timeout-${tenderId}` provide deterministic cancellation |
| Node.js `node:test` + `node:assert/strict` | Native (Node 18+) | Testing framework | Established repository standard for backend domain unit and concurrency test suites |
| `ediSerializer` / `ediParser` | Internal (`apps/api/src/domains/edi/`) | ANSI ASC X12 204/990 parsing and formatting | Strict compliance with ASC X12 004010 standard (B2A01 purpose code, B1 response segment) |

### Supporting
| Component | Location | Purpose |
|-----------|----------|---------|
| `raceLockedTransactions` | `apps/api/src/core/testUtils/concurrentRace.ts` | Multi-client harness for testing genuinely concurrent transactional operations |
| `emitToRoom` | `apps/api/src/core/realtime/bus.ts` | WebSocket broadcast for real-time dispatcher alerts (`tendering:counter_offered`, `tendering:expired`) |
| `recordsRepository` | `apps/api/src/domains/records/records.repository.ts` | Loads and carriers collection record retrieval and updates |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `SELECT ... FOR UPDATE` row locks | Distributed Redis Lock (`redlock`) | Redis locks require network hops, TTL expiration management, and split-brain risk; PostgreSQL row locks provide ACID guarantees on the exact rows being mutated |
| Direct synchronous service call | Event Bus (Redis pub/sub or BullMQ) | Async event hops introduce queue latency (100-500ms) during carrier cascades; direct synchronous calls within the webhook execute instantly |
</standard_stack>

<architecture_patterns>
## Architecture Patterns

### Recommended Project Structure
```
apps/api/src/
├── core/
│   ├── db/
│   │   ├── index.ts                     # Postgres pool export
│   │   └── transaction.ts               # Transaction helper with client checkout & rollback
│   └── testUtils/
│       └── concurrentRace.ts            # Concurrent transaction test harness
├── domains/
│   ├── edi/
│   │   ├── edi.types.ts                 # Generate204Dto with purposeCode: '00' | '01' | '04'
│   │   ├── edi204.service.ts            # Outbound 204 with B2A purposeCode support
│   │   ├── edi990.service.ts            # Inbound 990 correlating load_tenders & delegating cascade
│   │   └── edi990.service.test.ts       # Inbound 990 unit & integration tests
│   └── tendering/
│       ├── waterfall.service.ts         # Atomic transitions with FOR UPDATE locks & 204 cancel triggers
│       ├── tendering-phase94.test.ts    # Comprehensive Phase 94 test suite
│       └── ...
└── workers/
    └── tenderingTimeout.worker.ts       # BullMQ timeout worker with defense-in-depth no-op
```

### Pattern 1: Transactional Row Locking with PostgreSQL `SELECT ... FOR UPDATE`
**What:** Wrapping state transitions in an explicit database transaction and locking the `load_tenders` row before verifying status and updating.
**When to use:** In `handleTimeout`, `acceptTender`, `rejectTender`, and `forceTimeout`.
**Example:**
```typescript
import { db } from '../../core/db';
import { PoolClient } from 'pg';

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Inside WaterfallTenderingService:
const tender = await withTransaction(async (client) => {
  const { rows } = await client.query<LoadTender>(
    `SELECT * FROM load_tenders WHERE id = $1 AND company_id = $2 FOR UPDATE`,
    [tenderId, companyId]
  );
  if (rows.length === 0 || rows[0].status !== 'offered') {
    return null; // Already transitioned
  }
  const { rows: updated } = await client.query<LoadTender>(
    `UPDATE load_tenders
     SET status = 'expired', updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [tenderId]
  );
  return updated[0];
});
```

### Pattern 2: Outbound EDI 204 Cancellation (`01`) Generation
**What:** Setting B2A01 purpose code to `'01'` when a tender times out, is force-timed-out, or is manually withdrawn.
**When to use:** In `WaterfallTenderingService.handleTimeout`, `forceTimeout`, and `withdrawTender`.
**Example:**
```typescript
// Non-blocking cancellation trigger in handleTimeout:
if (expiredTender.dispatch_channel === 'edi' && expiredTender.carrier_scac) {
  try {
    await edi204Service.generateOutbound204(resolvedCompanyId, resolvedLoadId, {
      carrierScac: expiredTender.carrier_scac,
      purposeCode: '01',
    });
  } catch (cancelErr) {
    console.warn(`[WaterfallService] Failed to transmit EDI 204 Cancel for tender ${expiredTender.id}:`, cancelErr);
    await db.query(
      `UPDATE load_tenders SET error_message = $1 WHERE id = $2`,
      [`EDI_204_CANCEL_FAILED: ${(cancelErr as Error).message}`, expiredTender.id]
    );
  }
}
```

### Pattern 3: Active-First Inbound EDI 990 Correlation & Cascade
**What:** Locating active offer first, delegating to `acceptTender` or `rejectTender`, and falling back to historical record for late responses.
**When to use:** In `Edi990Service.processInbound990`.
**Example:**
```typescript
// Query active tender
const { rows: activeTenders } = await db.query<LoadTender>(
  `SELECT * FROM load_tenders
   WHERE company_id = $1 AND load_id = $2 AND carrier_scac = $3 AND status = 'offered'
   ORDER BY rank_order DESC LIMIT 1`,
  [companyId, load.id, carrierScac]
);

let targetTender = activeTenders[0];

if (!targetTender) {
  // Fallback to most recent tender for this carrier on this load
  const { rows: history } = await db.query<LoadTender>(
    `SELECT * FROM load_tenders
     WHERE company_id = $1 AND load_id = $2 AND carrier_scac = $3
     ORDER BY rank_order DESC, created_at DESC LIMIT 1`,
    [companyId, load.id, carrierScac]
  );
  targetTender = history[0];
  if (targetTender && actionCode === 'A') {
    // Record late response in audit log and throw 409
    throw new AppError(409, 'Tender has expired or already transitioned; late accept cannot be honored');
  }
}

if (actionCode === 'A') {
  await waterfallTenderingService.acceptTender(companyId, targetTender.id);
} else if (actionCode === 'D') {
  await waterfallTenderingService.rejectTender(companyId, targetTender.id, remarks);
} else if (actionCode === 'C') {
  await this.handleCounterOffer(companyId, targetTender.id, load.id, remarks);
}
```
</architecture_patterns>

<pitfalls_and_edge_cases>
## Pitfalls and Edge Cases

### Pitfall 1: Double-Booking from Concurrent Late Accept and Timeout
**Issue:** If Carrier #1 accepts late at the same millisecond a BullMQ timeout triggers, Carrier #2 might receive an offer while Carrier #1 considers the load booked.
**Mitigation:** `SELECT ... FOR UPDATE` serializes the transaction. If the timeout acquires the lock first and sets status to `'expired'`, the subsequent accept handler detects `status !== 'offered'` and throws `409 Conflict`. Carrier #2's offer remains untouched.

### Pitfall 2: Double Cascading from In-Flight BullMQ Worker
**Issue:** A carrier sends EDI 990 Decline (`D`) while the BullMQ timeout job is already in the `active` processing state.
**Mitigation:** `cancelTenderTimeout(tenderId)` removes the job from BullMQ. If the job was already picked up by the worker, `waterfallTenderingService.handleTimeout` will execute with `SELECT ... FOR UPDATE`. Because `rejectTender` already updated the status to `'rejected'`, `handleTimeout` finds `status !== 'offered'`, returns `null`, and exits as a no-op without triggering a second cascade.

### Pitfall 3: Cancellation Failures Halting Cascade
**Issue:** If generating an outbound EDI 204 Cancellation fails (e.g. carrier profile invalid or network hiccup), the waterfall must NOT crash or fail to offer the load to the next carrier.
**Mitigation:** Wrap `edi204Service.generateOutbound204(..., { purposeCode: '01' })` in a non-blocking `try/catch`, update `load_tenders.error_message`, and continue immediately to `startWaterfall`.

### Pitfall 4: Counter-Offer (`C`) Infinite Loop or Inappropriate Re-offer
**Issue:** If a carrier sends `actionCode === 'C'` and the waterfall continues, the load could be offered to another carrier while the dispatcher intended to accept the counter-offer.
**Mitigation:** Action code `'C'` halts the waterfall: cancels BullMQ timeout, sets load `approval_status = 'pending_review'` and `approval_reason = 'CARRIER_COUNTER_OFFER'`, updates tender status to `'counter_offered'`, and broadcasts high-urgency alert.
</pitfalls_and_edge_cases>

<validation_architecture>
## Validation Architecture

Nyquist sampling requires feedback sampling at every task commit and phase completion.

### Test Framework
- **Framework:** Node.js native test runner (`node:test`) + `node:assert/strict`
- **Runner command:** `node --require ts-node/register --test`
- **Config:** `apps/api/tsconfig.json` (strict TypeScript, ES2022)

### Quick Run Command
```bash
node --require ts-node/register --test src/domains/tendering/tendering-phase94.test.ts
```

### Full Suite Command
```bash
node --require ts-node/register --test src/domains/tendering/tendering-phase93.test.ts src/domains/tendering/waterfall.service.test.ts src/domains/edi/edi990.service.test.ts src/domains/tendering/tendering-phase94.test.ts
```

### Automated Verification Matrix
| Target Capability | Test Type | Automated Test Coverage |
|-------------------|-----------|-------------------------|
| Atomic state transitions & row locks (CORE-01) | Unit / Concurrency | `tendering-phase94.test.ts` testing `handleTimeout`, `acceptTender`, `rejectTender` with `SELECT ... FOR UPDATE` |
| Concurrency race resolution (late accept vs timeout) (CORE-01) | Integration / Concurrency | `tendering-phase94.test.ts` using `raceLockedTransactions` to simulate simultaneous accept & timeout |
| Outbound EDI 204 Cancellation (`01`) (CORE-04) | Unit / Integration | `tendering-phase94.test.ts` verifying B2A01 purpose code `'01'` emitted on timeout, force timeout, and withdrawal |
| Resilient non-blocking cancellation handling (CORE-04) | Unit | `tendering-phase94.test.ts` verifying cascade advances even if 204 cancellation generation throws |
| Inbound EDI 990 Decline (`D`) cascade (CORE-03) | Integration | `tendering-phase94.test.ts` verifying timeout cancellation and immediate offer to candidate #2 |
| Inbound EDI 990 Accept (`A`) closure (CORE-03) | Integration | `tendering-phase94.test.ts` verifying timeout cancellation and dispatch packet auto-trigger |
| Inbound EDI 990 Counter-Offer (`C`) pause (CORE-03) | Integration | `tendering-phase94.test.ts` verifying waterfall pause and review queue routing |
| Bidirectional audit correlation (CORE-03, CORE-04) | Integration | `tendering-phase94.test.ts` checking `edi_990_transaction_id` and parsed payload properties |
</validation_architecture>
