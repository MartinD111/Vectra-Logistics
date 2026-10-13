# Executive Research Summary: Automated Load Tendering Waterfall (Milestone v15.0)

## Executive Summary

Milestone **v15.0: Automated Load Tendering Waterfall** operationalizes and converges the foundational logistics capabilities established across previous phases (Carrier ANSI ASC X12 EDI 204/990/214/210, Spot Market publishing on Timocom & Transporeon, the Credit-Risk Semaphore Guard, BullMQ delayed job timeouts, and the Python Matching Engine).

The waterfall automates sequential freight tendering across a ranked hierarchy of preferred carriers, eliminating manual dispatcher workload while strictly preserving rate discipline, customer credit limits, and service-level commitments. Crucially, v15.0 resolves existing operational silos by creating a closed-loop event-driven state machine: inbound EDI 990 rejections trigger instant zero-latency cascades to the next carrier, outbound EDI 204 tenders and 204 cancellations (`B2A01 = '01'`) are transmitted automatically, ranking weights become dispatcher-configurable, and sequence exhaustion safely falls back to European spot market exchanges under margin protection.

---

## 1. Technology Stack Synthesis

All capabilities in v15.0 build directly upon existing, validated Vectra infrastructure. **No new third-party libraries, message brokers, or ORMs are required.**

| Layer / Subsystem | Technology & Version | Role in Waterfall Tendering |
| :--- | :--- | :--- |
| **Async Queues & Timers** | `bullmq` (v5.76.0) + `redis` (v4.6.10) | Delayed jobs (`jobId: 'tender-timeout-${tenderId}'`) manage Tender Response Time (TRT) windows with deterministic cancellation via `job.remove()`. Repeatable sweep jobs handle stale recovery. |
| **Transactional Outbox** | PostgreSQL 15 (`pg` v8.11.3) | `FOR UPDATE SKIP LOCKED` claims on `durable_events` / `event_outbox` guarantee at-least-once delivery of outbound dispatch packets and exhaustion alerts. |
| **Carrier EDI Pipeline** | Native TypeScript ANSI X12 Engine (Release 004010) | `edi204Service` generates outbound tenders (`00`) and retractions (`01`); `edi990Service` ingests carrier acceptance (`A`), decline (`D`), and counter-proposals (`C`). |
| **Algorithmic Ranking** | Python 3.11 / FastAPI Matching Engine (`services/matching-engine`) | Synchronous `/rank-carriers` endpoint calculates composite scores (On-Time Delivery, Acceptance Rate, Cost Ratio, and Epsilon Exploration) with dynamic weighting vectors. |
| **Realtime Monitoring** | `socket.io` (v4.7.2) | Server bus (`bus.ts`) broadcasts `tendering:*` events (`offered`, `accepted`, `rejected`, `expired`, `exhausted`, `spot_published`, `margin_violation`) to tenant rooms. |
| **Frontend State & UI** | React 18 + TanStack Query (v5.99.2) + TailwindCSS | Real-time query invalidation and live funnel visualization in `/dispatch/control-tower`. |
| **Documents & Dispatch** | `pdfkit` (v0.14.0) + Microsoft Graph API (`axios` v1.6.2) | Generates in-memory Rate Confirmations and BOLs; transmits dispatch packets directly syncing to dispatchers' Outlook Sent Items. |

### Strict Constraints & Anti-Patterns
- **No external cron daemons** (`node-cron`, `agenda`): Rely exclusively on BullMQ repeatable jobs to prevent multi-instance race conditions.
- **No additional message brokers** (Kafka, RabbitMQ, SQS): BullMQ + Redis + PostgreSQL Outbox fulfills all async and event guarantees.
- **No ORMs** (Prisma, TypeORM, Drizzle): All database extensions use idempotent SQL migrations (`database/migrations/086_waterfall_ranking_edi.sql`).
- **No heavyweight SDKs** (`@azure/msal-node`, `@microsoft/microsoft-graph-client`): Direct HTTP integration via `axios` with tokens managed by `outlookService`.

---

## 2. Feature Matrix: Table Stakes, Differentiators & Anti-Features

### 2.1 Table Stakes (Must-Have for v15.0)
1. **Sequential Cascading State Machine:** Single-carrier exclusive tendering with atomic database state transitions (`offered` $\rightarrow$ `accepted` | `rejected` | `expired` | `withdrawn`).
2. **Dispatcher-Selectable Ranking Criteria:** Support for 4 core presets plus custom sliders:
   - `balanced`: Default standard (40% On-Time, 35% Acceptance, 25% Cost, $\epsilon = 0.10$).
   - `cost_priority`: Margin maximizer (60% Cost, 20% Acceptance, 20% On-Time, $\epsilon = 0.05$).
   - `reliability_priority`: SLA & high-value freight (60% On-Time, 25% Acceptance, 15% Cost, $\epsilon = 0.05$).
   - `speed_priority`: Fast-filling urgent freight (60% Acceptance, 20% On-Time, 20% Cost, $\epsilon = 0.15$).
   - `custom`: Fine-grained dispatcher weight overrides.
3. **Closed-Loop Inbound EDI 990 / Outbound 204 Cascade:**
   - Inbound 990 decline (`actionCode = 'D'`) triggers immediate, zero-latency cascade to Rank $N+1$ and aborts the active BullMQ timer.
   - Outbound 204 generated automatically upon each cascade step.
   - Inbound 990 acceptance (`actionCode = 'A'`) books load, dispatches Rate Con, and revokes spot listings.
4. **Waterfall Exhaustion & Spot Market Fallback:** Cascades to Timocom & Transporeon via `spotPublishingService` when candidates exhaust, gated by margin semaphore ($\ge 10\%$).
5. **High-Urgency Alerting:** Real-time Control Tower banner, desktop chime, and action drawer on exhaustion or margin violation.
6. **Manual Dispatcher Overrides:** Force timeout, extend timeout (+15/30 min), manual carrier re-ranking, and tender withdrawal.

### 2.2 Differentiators (Competitive Edge)
1. **Dynamic Urgency-Adaptive Response Times (Adaptive TRT):** Timeout dynamically scales based on scheduled pickup time ($>48\text{h} \rightarrow 60\text{m}$, $12\text{--}48\text{h} \rightarrow 30\text{m}$, $4\text{--}12\text{h} \rightarrow 15\text{m}$, $<4\text{h} \rightarrow 10\text{m}$).
2. **Credit-Risk & Margin Dual Semaphore Guard:** Synchronously re-verifies shipper credit before booking; prevents committing broker liability if the client is over limit (strict HTTP 403 enforcement).
3. **Dual-Channel Fallback for Non-EDI Carriers:** Automated interactive Outlook emails with cryptographically signed single-use action buttons feeding into the same state machine.
4. **Post-Exhaustion Dynamic Rate Escalation:** Optional automated rate bump (+5% or +€50) to Tier 1 carriers prior to external spot dumping.
5. **Visual Waterfall Audit Timeline:** Step-by-step audit logging in Control Tower displaying carrier, rank, elapsed seconds, EDI control numbers, and rejection reasons.

### 2.3 Anti-Features (What NOT to Build)
- **Simultaneous Broadcast to Contract Carriers:** Destroys carrier trust; broadcast is strictly reserved for external spot exchanges.
- **24/7 Clocks Ignoring Operating Hours:** Unfairly expires carriers overnight; requires operating hours awareness.
- **Black-Box Ranking Scores:** Dispatchers will bypass automation without transparent sub-score breakdowns.
- **Unconstrained Spot Dumping:** Never publish to spot markets without checking the margin semaphore.
- **Notification Flooding:** Routine timeouts must not trigger loud siren alarms; reserve urgent alerts for exceptions.

---

## 3. Architecture & Data Flow Synthesis

### 3.1 Closed-Loop Inbound EDI 990 Cascade Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Carrier as Carrier EDI Gateway
    participant EDI990 as edi990.service.ts
    participant TendersDB as DB (load_tenders)
    participant Worker as BullMQ (tendering-timeout)
    participant Waterfall as waterfall.service.ts
    participant Ranker as carrier-ranking.service.ts
    participant Engine as Python Matching Engine
    participant EDI204 as edi204.service.ts
    participant Spot as spot-publishing.service.ts
    participant Socket as Socket.io (Control Tower)

    Carrier->>EDI990: Inbound EDI 990 (actionCode='D', scac)
    EDI990->>TendersDB: Match active tender (load_id, scac, status='offered')
    EDI990->>Waterfall: rejectTender(companyId, activeTender.id, remarks)
    Waterfall->>TendersDB: UPDATE load_tenders SET status='rejected', responded_at=NOW() WHERE id=$id AND status='offered'
    Waterfall->>Worker: cancelTenderTimeout(tenderId)
    Waterfall->>Socket: emit('tendering:rejected', { loadId, carrierScac, reason })
    Waterfall->>Waterfall: startWaterfall(companyId, loadId)
    Waterfall->>Ranker: rankCarriersForLoad(companyId, { loadId, criteria })
    Ranker->>Engine: POST /rank-carriers (with criteria weights)
    Engine-->>Ranker: ranked_carriers[]
    Ranker-->>Waterfall: eligibleCarriers[] (excluding attempted carriers)

    alt Next Carrier Available (Rank N+1)
        Waterfall->>TendersDB: INSERT load_tenders (status='offered', rank=N+1)
        Waterfall->>Worker: scheduleTenderTimeout(companyId, loadId, newTender.id, delayMs)
        Waterfall->>EDI204: generateOutbound204(companyId, loadId, { carrierScac })
        Waterfall->>Socket: emit('tendering:offered', { loadId, nextCarrier, rank: N+1 })
    else Waterfall Exhausted
        Waterfall->>Spot: handleWaterfallExhaustion(companyId, loadId)
        alt Margin >= 10%
            Spot->>Spot: publishLoadToSpot() [Timocom & Transporeon]
            Spot->>Socket: emit('tendering:spot_published', { loadId })
        else Margin < 10%
            Spot->>Waterfall: SPOT_MARGIN_VIOLATION
            Waterfall->>Socket: emit('tendering:margin_violation', { loadId })
        end
        Waterfall->>Socket: emit('tendering:exhausted', { loadId })
    end
```

### 3.2 Key Component Changes & Additions

| File / Component | Status | Architectural Role & Scope |
| :--- | :--- | :--- |
| `apps/api/src/domains/edi/edi990.service.ts` | **MODIFIED** | Connect inbound 990 `A`/`D` actions directly to `waterfallTenderingService.acceptTender` and `rejectTender`. Eliminate dangling BullMQ jobs. |
| `apps/api/src/domains/tendering/waterfall.service.ts` | **MODIFIED** | Automatically invoke `edi204Service.generateOutbound204` on offer; transmit cancellation `01` on expiration; apply load ranking criteria; trigger spot exhaustion handoff. |
| `apps/api/src/domains/tendering/carrier-ranking.service.ts` | **MODIFIED** | Map dispatcher profile presets into normalized weight vectors; include SHA-256 criteria hash in Redis cache keys. |
| `apps/api/src/domains/tendering/ranking-criteria.config.ts` | **NEW** | Predefined ranking profiles, weight definitions, and Zod validation schemas. |
| `apps/api/src/domains/tendering/tendering-edi.bridge.ts` | **NEW** | Bridge module linking EDI 204/990 transaction IDs to `load_tenders` records and managing transport. |
| `database/migrations/086_waterfall_ranking_edi.sql` | **NEW** | Add `edi_204_transaction_id`, `edi_990_transaction_id` to `load_tenders`; add `ranking_criteria` and `custom_ranking_weights` to Loads. |
| `apps/workspaces/src/components/dispatch/control-tower/` | **MODIFIED** | Add ranking criteria selector, live countdowns, EDI transmission badges, and step-by-step audit drawer to Control Tower UI. |

---

## 4. Critical Pitfalls & Mitigation Strategies

1. **Disjointed EDI 990 & Waterfall Cascade:**
   - *Risk:* Inbound 990 rejection only logged in transactions table, leaving load stuck in `offered` until 30m timeout expires.
   - *Mitigation:* Bind `edi990Service` directly to `waterfallService.rejectTender()`, abort BullMQ timer immediately, and cascade instantly.
2. **Missing EDI 204 Cancellation (`B2A01 = '01'`):**
   - *Risk:* Carrier TMS keeps load active; carrier sends late acceptance after local timeout, causing double-booking and TONU claims (€150–€350).
   - *Mitigation:* Systematically generate and transmit outbound EDI 204 Cancellation (`01`) when a tender expires, is force-timed-out, or is cancelled.
3. **Late Acceptance vs. Timeout Concurrency:**
   - *Risk:* BullMQ worker and incoming 990 arrive simultaneously, resulting in double assignments.
   - *Mitigation:* Strict atomic conditional updates: `UPDATE load_tenders SET status = 'accepted' WHERE id = $1 AND status = 'offered' RETURNING *`. Reject operation if 0 rows returned.
4. **Spot Market "Double-Commitment" Latency:**
   - *Risk:* Carrier accepts tender while freight is being booked simultaneously on Timocom/Transporeon.
   - *Mitigation:* Implement a two-phase handoff soft-lock (`spot_exclusive_lock`); require verified API delisting before committing local carrier assignment.
5. **Silent Margin Gate Freight Abandonment:**
   - *Risk:* Exhausted load routes to spot market but silently halts in `pending_review` due to unfavorable margin without alerting staff.
   - *Mitigation:* Emit high-priority `tendering:exhausted_margin_blocked` alert with desktop audio push and a 1-click Dispatcher Margin Override modal.
6. **Ranking Cache Poisoning:**
   - *Risk:* Redis ranking cache key ignores criteria weights, causing dispatcher profile changes to be ignored.
   - *Mitigation:* Append deterministic SHA-256 hash of criteria weights to cache key (`tendering:rank:${companyId}:${loadId}:${hash}`); validate weights normalize to 1.00.
7. **Credit-Risk Semaphore Bypass (HTTP 403):**
   - *Risk:* Background worker auto-assigns load for client whose credit deteriorated during the waterfall.
   - *Mitigation:* Synchronously re-validate client credit limit inside `waterfallService.acceptTender()`; shift load to `credit_hold` if semaphore turned RED.
8. **Operating Hours Blindspot ("Midnight Waterfall"):**
   - *Risk:* Running 30-minute timeouts on Friday night for carriers operating Monday–Friday 08:00–17:00 CET.
   - *Mitigation:* Add operating hours awareness to carrier profiles; pause timers until next business morning or allow expedited 24/7 overrides.
9. **Excessive Waterfall Depth:**
   - *Risk:* 8–10 carrier tiers cause excessive delays and tender fatigue.
   - *Mitigation:* Hard-cap automated waterfall to 3–4 carriers; compress timeout windows dynamically as scheduled pickup approaches.
10. **Explainability Deficit:**
    - *Risk:* Dispatchers distrust opaque ranking and cancel automation.
    - *Mitigation:* Store composite and sub-scores in `load_tenders`; display transparent diagnostic cards in Control Tower showing exact scores and rejection reasons.

---

## 5. Recommended Phase Execution Plan

```
[Phase 1: DB & Ranking Criteria]
       │
       ▼
[Phase 2: Closed-Loop EDI 990/204 Bridge & Retractions]
       │
       ▼
[Phase 3: Concurrency, Cache Hashing & Credit-Risk Invariant]
       │
       ▼
[Phase 4: Spot Market Fallback & Margin Alerting]
       │
       ▼
[Phase 5: Control Tower UI & E2E Integration Suite]
```

1. **Phase 1: Database Migration & Ranking Criteria Configuration**
   - Execute migration `086_waterfall_ranking_edi.sql`.
   - Implement `ranking-criteria.config.ts` and update `carrierRankingService` with normalized weight mapping.
2. **Phase 2: Closed-Loop EDI 990 / 204 Bi-Directional Linkage**
   - Connect `edi990Service.processInbound990` to `waterfallService.rejectTender` and `acceptTender`.
   - Generate outbound EDI 204 Original (`00`) on tender offer, and EDI 204 Cancellation (`01`) on timeout/revocation.
   - Synchronize BullMQ timeout cancellation.
3. **Phase 3: Concurrency Hardening & Financial Guardrails**
   - Enforce guarded atomic SQL updates on `load_tenders`.
   - Implement SHA-256 hash in Redis ranking cache keys.
   - Re-evaluate shipper credit-risk check (HTTP 403 invariant) prior to tender commitment.
4. **Phase 4: Spot Market Fallback & Deconfliction Guard**
   - Harden `spotPublishingService.handleWaterfallExhaustion` invocation.
   - Implement two-phase soft-lock on spot handoff and delisting deconfliction.
   - Implement high-priority WebSocket alerts for margin violations and sequence exhaustion.
5. **Phase 5: Control Tower UI, Observability & E2E Suite**
   - Update `TenderDetailDrawer.tsx` with ranking profile selectors, countdown timers, EDI control number badges, and audit timeline.
   - Create end-to-end integration test suite (`automated-waterfall.e2e.test.ts`) validating offer $\rightarrow$ 990 decline $\rightarrow$ cascade $\rightarrow$ timeout $\rightarrow$ spot fallback.
