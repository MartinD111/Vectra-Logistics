# Architecture for Automated Load Tendering Waterfall (Milestone v15.0)

## 1. Executive Summary & Architectural Scope

The Vectra platform provides operational logistics dispatching, carrier EDI communications (ANSI ASC X12 204, 990, 214, 210), credit-risk blocking, and algorithmic carrier ranking and rate intelligence.

Prior phases (Milestone v12.0 / Phases 79–84) laid foundational pieces:
- **Phase 79:** Algorithmic carrier ranking (`carrierRankingService.rankCarriersForLoad`) with rolling 90-day transaction scoring via the Python matching engine.
- **Phase 80:** Margin rules & dispatch packets (`marginService`, `dispatchPacketService`) with in-memory PDF generation and Microsoft Graph API sent-items sync.
- **Phase 81:** Waterfall tendering state machine (`waterfallTenderingService`, `load_tenders` table, and BullMQ worker `tenderingTimeout.worker.ts`).
- **Phases 83–84:** Spot market rate intelligence and exchange publishing (`spotPublishingService`, Timocom & Transporeon adapters).

### The Architectural Gap for v15.0
While individual components exist, they operate in silos:
1. **Disconnected EDI 990 Ingestion:** When an inbound EDI 990 decline (`actionCode = 'D'`) arrives at `edi990Service.processInbound990`, it updates only the collection record props and writes an `edi_transactions` log. **It does not notify `waterfallTenderingService`**, leaving the `load_tenders` row stuck in `offered` status until the BullMQ timeout fires.
2. **Missing Outbound EDI 204 in Waterfall Sequence:** When `waterfallTenderingService.startWaterfall` advances to the next ranked carrier, it creates a `load_tenders` record and enqueues a timeout, but **it never generates or transmits an outbound ANSI X12 204 tender** to that carrier.
3. **Hardcoded Ranking Weights:** `carrierRankingService` defaults to static weights (`40% on-time`, `35% acceptance`, `25% cost`). Dispatchers have no mechanism in the UI or API to select ranking profiles (e.g. Cost Priority, Reliability Priority, Fast Acceptance).
4. **Exhaustion Alerting:** When candidate carriers are exhausted and spot market fallback occurs (or margin is blocked), dispatcher alerting is limited to a WebSocket event without persistent in-app notifications or audit linkage.

---

## 2. Integration Points in Existing Architecture

### 2.1 Backend Domains (`apps/api/src/domains/`)
- **`edi/` (`edi990.service.ts`, `edi204.service.ts`, `edi.controller.ts`)**:
  - Inbound 990 handler must bridge into `waterfallTenderingService.rejectTender()` and `waterfallTenderingService.acceptTender()`.
  - Outbound 204 generator must be called automatically whenever a tender is offered to a carrier with EDI capabilities.
- **`tendering/` (`waterfall.service.ts`, `carrier-ranking.service.ts`)**:
  - Central orchestrator of the state machine.
  - Must accept dispatcher-configured ranking criteria/weights.
  - Must trigger outbound EDI 204 generation upon entering the `offered` state.
- **`spot-market/` (`spot-publishing.service.ts`, `rate-intelligence.service.ts`)**:
  - Handoff target when `eligibleCarriers.length === 0`.
  - Margin semaphore gate protects margin; publishes to Timocom/Transporeon if favorable.
- **`records/` (`records.repository.ts`)**:
  - Multi-tenant data plane (`collection_records`) storing `Loads`, `Carriers`, `Stops`, `Shipments`.
- **`core/realtime/` (`bus.ts`)**:
  - Socket.io broadcast to `company:${companyId}` rooms for live Control Tower updates.

### 2.2 Workers & Queue Infrastructure (`apps/api/src/workers/`)
- **BullMQ on Redis (Node.js/Express, NOT Python)**:
  - `tenderingTimeout.worker.ts`: Listens on `tendering-timeout` queue. Delayed jobs schedule carrier response windows. Worker calls `waterfallTenderingService.handleTimeout()`.
  - `eventOutbox.worker.ts`: Repeatable job processing `durable_events` table for transactional outbox emission.

### 2.3 Python Microservice (`services/matching-engine/`)
- FastAPI service on port 8000.
- Exposes `POST /rank-carriers`. Calculates composite scores and exploration rates given candidate quotes and historical EDI transactions.
- Fully synchronous HTTP endpoint; Node.js backend handles timeouts, queuing, and resilience fallbacks.

---

## 3. Detailed Sequence of Events: Inbound EDI 990 Reject

When a carrier declines a tender via ANSI ASC X12 990, the system executes the following deterministic sequence:

```mermaid
sequenceDiagram
    autonumber
    actor Carrier as Carrier EDI / Partner
    participant EDICtrl as edi.controller.ts
    participant EDI990 as edi990.service.ts
    participant TendersDB as DB (load_tenders)
    participant Worker as BullMQ (tendering-timeout)
    participant Waterfall as waterfall.service.ts
    participant Ranker as carrier-ranking.service.ts
    participant Engine as Python Matching Engine
    participant EDI204 as edi204.service.ts
    participant Spot as spot-publishing.service.ts
    participant Socket as Socket.io (Control Tower)

    Carrier->>EDICtrl: POST /api/v1/edi/tender/990/response (rawEdi)
    EDICtrl->>EDI990: processInbound990(companyId, rawEdi)
    EDI990->>EDI990: ediParser.parse990() -> B1 segment (actionCode='D', scac, shipmentId)

    rect rgb(240, 245, 255)
    note over EDI990, TendersDB: Step 1: Active Tender Resolution & Atomic Transition
    EDI990->>TendersDB: SELECT * FROM load_tenders WHERE load_id=$1 AND status='offered' AND carrier_scac=$2
    TendersDB-->>EDI990: activeTender (id, carrier_id, rank_order)
    EDI990->>Waterfall: rejectTender(companyId, activeTender.id, remarks)
    Waterfall->>TendersDB: UPDATE load_tenders SET status='rejected', responded_at=NOW(), error_message=$remarks WHERE id=$id AND status='offered'
    Waterfall->>Worker: cancelTenderTimeout(tenderId)
    Worker-->>Waterfall: Job cancelled from Redis
    Waterfall->>Socket: emit('tendering:rejected', { loadId, carrierScac, reason })
    end

    rect rgb(255, 250, 240)
    note over Waterfall, Engine: Step 2: Waterfall Advancement & Re-ranking
    Waterfall->>Waterfall: startWaterfall(companyId, loadId, options)
    Waterfall->>TendersDB: SELECT * FROM load_tenders WHERE load_id=$1 (exclude attempted carriers)
    Waterfall->>Ranker: rankCarriersForLoad(companyId, { loadId, criteria: load.ranking_criteria })
    Ranker->>Engine: POST /rank-carriers (with weighted criteria)
    Engine-->>Ranker: ranked_carriers[]
    Ranker-->>Waterfall: eligibleCarriers[] (filtering out attempted carrier IDs/SCACs)
    end

    alt Eligible Carrier Available (Rank N+1)
        rect rgb(240, 255, 240)
        note over Waterfall, EDI204: Step 3A: Sequential Offer to Next Carrier
        Waterfall->>TendersDB: INSERT INTO load_tenders (status='offered', rank=N+1, expires_at=NOW()+timeout)
        Waterfall->>Worker: scheduleTenderTimeout(companyId, loadId, newTender.id, delayMs)
        Waterfall->>EDI204: generateOutbound204(companyId, loadId, { carrierScac: nextCarrier.scac })
        EDI204-->>Waterfall: outbound EDI 204 created & recorded in edi_transactions
        Waterfall->>Socket: emit('tendering:offered', { loadId, nextCarrier, rank: N+1, expiresAt })
        end
    else All Candidate Carriers Exhausted
        rect rgb(255, 240, 245)
        note over Waterfall, Spot: Step 3B: Spot Market Fallback & Exhaustion Alert
        Waterfall->>Spot: handleWaterfallExhaustion(companyId, loadId)
        Spot->>Spot: evaluateMarginSemaphore()
        alt Margin is Favorable (>= 10%)
            Spot->>Spot: publishLoadToSpot(companyId, loadId) [Timocom & Transporeon]
            Spot->>Socket: emit('tendering:spot_published', { loadId, postings })
        else Margin is Unfavorable (< 10%)
            Spot->>Waterfall: blocked_margin
            Waterfall->>Socket: emit('tendering:margin_violation', { loadId, reason })
        end
        Waterfall->>Socket: emit('tendering:exhausted', { loadId, reason: 'WATERFALL_EXHAUSTED' })
        end
    end

    EDI990-->>EDICtrl: 200 OK { success: true, action: 'D', next_state }
    EDICtrl-->>Carrier: 200 OK
```

### Detailed Event Trace
1. **Ingress & Parsing:** Carrier transmits ANSI ASC X12 990 to `/api/v1/edi/tender/990/response`. `ediParser.parse990()` extracts `actionCode = 'D'` and `carrierScac`.
2. **Atomic Tender Match:** Locate `load_tenders` row where `load_id = load.id` and `carrier_scac = carrierScac` and `status = 'offered'`.
3. **Cancellation & Rejection:** Call `waterfallTenderingService.rejectTender()`. Atomically transition status to `rejected`, set `responded_at = NOW()`, cancel the BullMQ delayed timeout job via `cancelTenderTimeout(tenderId)`, and persist in `edi_transactions`.
4. **Invalidate Cache:** Invalidate carrier ranking cache (`carrierRankingService.invalidateCarrierCache`) so subsequent scores reflect recent carrier acceptance/rejection metrics.
5. **Immediate Waterfall Cascade:** `rejectTender` invokes `startWaterfall()`. The query fetches all past tenders for this load to build `attemptedCarrierIds` and `attemptedCarrierScacs`.
6. **Re-Ranking with Dispatcher Criteria:** `carrierRankingService.rankCarriersForLoad()` queries eligible carriers, applies the load's specific ranking criteria weights, and gets sorted candidates from the Python engine.
7. **Branch A — Next Carrier Found:**
   - Insert new `load_tenders` record (`rank_order = N+1`, `status = 'offered'`).
   - Enqueue delayed BullMQ timeout job.
   - Automatically generate outbound ANSI ASC X12 204 via `edi204Service.generateOutbound204()` and log transaction.
   - Emit `tendering:offered` over WebSocket to refresh Control Tower.
8. **Branch B — Candidate Carriers Exhausted:**
   - Invoke `spotPublishingService.handleWaterfallExhaustion()`.
   - Rate intelligence evaluates margin semaphore.
   - If favorable, auto-post to Timocom and Transporeon in parallel; emit `tendering:spot_published`.
   - If unfavorable or unconfigured, route load to `manual_review` queue (`approval_reason = 'WATERFALL_EXHAUSTED'`); emit `tendering:exhausted` and trigger high-priority dispatcher alert.

---

## 4. Component Changes: New vs. Modified

| Component | Status | Location | Responsibility & Changes |
| :--- | :--- | :--- | :--- |
| **`edi990.service.ts`** | **MODIFIED** | `apps/api/src/domains/edi/` | **Connect to Waterfall:** Look up active tender in `load_tenders`. For `D`, call `waterfallTenderingService.rejectTender()`. For `A`, call `waterfallTenderingService.acceptTender()`. Prevent dangling timeout jobs. |
| **`waterfall.service.ts`** | **MODIFIED** | `apps/api/src/domains/tendering/` | **Automated EDI 204 & Criteria:** Call `edi204Service.generateOutbound204()` on new offer creation. Read `ranking_criteria` / custom weights from load props. Transmit dispatch packets or outbox events. |
| **`carrier-ranking.service.ts`**| **MODIFIED** | `apps/api/src/domains/tendering/` | **Ranking Presets:** Map dispatcher criteria presets (`cost_priority`, `reliability_priority`, `speed_priority`, `balanced`) into concrete weight vectors for the Python engine. |
| **`ranking-criteria.config.ts`**| **NEW** | `apps/api/src/domains/tendering/` | Define ranking profiles, preset weight vectors, Zod validation schemas, and fallback defaults. |
| **`tendering-edi.bridge.ts`** | **NEW** | `apps/api/src/domains/tendering/` | Bridge module handling EDI 204 creation, linking transaction IDs to `load_tenders`, and handling transport (simulated, AS2, or partner webhook). |
| **`086_waterfall_ranking_edi.sql`**| **NEW** | `database/migrations/` | Schema additions: `edi_204_transaction_id` and `edi_990_transaction_id` on `load_tenders`; `ranking_criteria` and `custom_ranking_weights` on `data_collections` (Loads). |
| **`tendering.api.ts`** | **MODIFIED** | `apps/workspaces/src/lib/api/` | Add client functions for updating ranking criteria and starting waterfall with options. |
| **`TenderDetailDrawer.tsx` / `TenderCard.tsx`** | **MODIFIED** | `apps/workspaces/src/components/dispatch/control-tower/` | Add visual ranking criteria selector, display EDI 204/990 transmission status badges, and show live waterfall step progression. |

---

## 5. Dispatcher-Selectable Ranking Criteria Design

To support customizable carrier selection, the ranking system defines 4 preset profiles plus custom weight overrides:

```typescript
export interface RankingProfileConfig {
  id: 'balanced' | 'cost_priority' | 'reliability_priority' | 'speed_priority' | 'custom';
  name: string;
  description: string;
  weightOnTime: number;      // Punctuality & transit reliability
  weightAcceptance: number;  // Tender acceptance rate & responsiveness
  weightCost: number;        // Rate competitiveness vs target rate
  epsilon: number;           // Exploration quota for new/untested carriers
}

export const RANKING_PROFILES: Record<string, RankingProfileConfig> = {
  balanced: {
    id: 'balanced',
    name: 'Balanced Performance',
    description: '40% On-time, 35% Acceptance, 25% Cost. Standard default.',
    weightOnTime: 0.40,
    weightAcceptance: 0.35,
    weightCost: 0.25,
    epsilon: 0.10,
  },
  cost_priority: {
    id: 'cost_priority',
    name: 'Cost & Margin Maximizer',
    description: '60% Cost, 20% Acceptance, 20% On-time. Prioritizes lowest quotes.',
    weightOnTime: 0.20,
    weightAcceptance: 0.20,
    weightCost: 0.60,
    epsilon: 0.05,
  },
  reliability_priority: {
    id: 'reliability_priority',
    name: 'High-Value / Critical SLA',
    description: '60% On-time, 25% Acceptance, 15% Cost. Highest service level.',
    weightOnTime: 0.60,
    weightAcceptance: 0.25,
    weightCost: 0.15,
    epsilon: 0.05,
  },
  speed_priority: {
    id: 'speed_priority',
    name: 'Fast Booking / Urgent Dispatch',
    description: '60% Acceptance, 20% On-time, 20% Cost. Quickest tender acceptance.',
    weightOnTime: 0.20,
    weightAcceptance: 0.60,
    weightCost: 0.20,
    epsilon: 0.15,
  },
};
```

### Persistence & Hierarchy
1. **Load-Level Override:** Specified in `props.ranking_criteria` on the `Loads` collection record.
2. **Workspace Default:** Defined in company settings JSON (fallback if load has no override).
3. **System Default:** `balanced`.

---

## 6. Data Flow Changes & Concurrency Guards

### 6.1 Concurrency & Race Condition Elimination
In high-volume dispatching, carriers may accept or reject tenders simultaneously, or an EDI 990 may arrive at the exact moment a BullMQ timeout triggers:
- **Strict Guarded SQL:**
  ```sql
  UPDATE load_tenders
  SET status = 'rejected', responded_at = NOW(), error_message = $1
  WHERE id = $2 AND status = 'offered'
  RETURNING *;
  ```
- If rows returned == 0, the tender has already been accepted, timed out, or withdrawn. The operation immediately aborts without re-triggering the waterfall, preventing duplicate bookings or phantom tender sequences.

### 6.2 Data Model Linkages
`load_tenders` is extended to cross-reference the EDI audit trail:
- `edi_204_transaction_id`: References `edi_transactions(id)` for the outbound tender document.
- `edi_990_transaction_id`: References `edi_transactions(id)` for the inbound carrier response document.
- Audit trail displays the exact EDI control numbers alongside timestamps in the Control Tower drawer.

---

## 7. Suggested Build Order & Dependencies

```
[Phase 1: DB & Ranking Criteria]
       │
       ▼
[Phase 2: EDI 990 & 204 Bi-Directional Bridge]
       │
       ▼
[Phase 3: Automated Spot Fallback & Alerting]
       │
       ▼
[Phase 4: Control Tower UI & Dispatcher Controls]
       │
       ▼
[Phase 5: E2E Integration Suite & Verification]
```

### Build Plan
1. **Phase 1: Database Migration & Ranking Profiles**
   - Migration `086_waterfall_ranking_edi.sql` adding EDI transaction references and load ranking properties.
   - Implement `ranking-criteria.config.ts`.
   - Update `carrierRankingService.rankCarriersForLoad()` to accept ranking profile presets.
2. **Phase 2: Bi-Directional EDI 990 / 204 Waterfall Linkage**
   - Refactor `edi990Service.processInbound990()` to find active `load_tenders` and call `rejectTender()` / `acceptTender()`.
   - Refactor `waterfallTenderingService.startWaterfall()` to call `edi204Service.generateOutbound204()` for newly offered carriers.
   - Ensure BullMQ timeout cancellation is verified on inbound 990.
3. **Phase 3: Spot Market Fallback & Exhaustion Alerting**
   - Harden `spotPublishingService.handleWaterfallExhaustion()` connection within `waterfall.service.ts`.
   - Verify margin semaphore prevents low-margin spot postings (< 10%).
   - Implement high-priority WebSocket alert emission and audit logging on sequence exhaustion.
4. **Phase 4: Control Tower UI & Dispatcher Criteria Selection**
   - Add ranking criteria dropdown to `TenderDetailDrawer.tsx` and load builder.
   - Display EDI 204/990 transaction links in the audit trail timeline.
   - Show spot publishing badges when waterfall falls back to Timocom/Transporeon.
5. **Phase 5: E2E Verification & Playbook**
   - Automated integration test suite (`automated-waterfall.e2e.test.ts`) simulating:
     1. Initial offer -> EDI 204 generated.
     2. Inbound 990 decline -> Timeout cancelled -> Next carrier offered -> Outbound 204 generated.
     3. Carrier timeout -> Cascade to Carrier 3.
     4. Final rejection -> Spot market auto-publishing or margin violation block.
