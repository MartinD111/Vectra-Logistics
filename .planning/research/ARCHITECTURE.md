# Architecture for Autonomous Dispatch & Load Tendering

## 1. Context & Motivation
The platform already features a robust EDI integration (`edi` domain), Python-based LTL algorithms (`services/matching-engine`), and core logistics object structures backed by dynamic `data_collections` schemas (Loads, Carriers, Stops). The `fleet` domain currently handles manual dispatching (`dispatch.service.ts`) and credit limit enforcement (`dispatch-credit.service.ts`). 
The goal is to implement **Autonomous Dispatch & Load Tendering** — a suite of features that automate load assignments via time-based rules, carrier rankings, cost controls, and EDI/Email dispatching.

## 2. Target Features & Integration Points

### 2.1 Margin Threshold Rules
**Concept:** Prevent loads from being tendered or dispatched if the margin (Agreed Freight Rate minus Carrier Rate) falls below a specific threshold (value or percentage).
- **Integration Point:** `apps/api/src/domains/fleet/dispatch.service.ts` and potentially `dispatch-credit.service.ts` (expanding it to handle margin checks).
- **New Components:** A `tendering-rules.service.ts`to evaluate load margins before initiating the tendering sequence.
- **Data Flow Changes:** 
  1. Dispatch action triggered (manual or via matching engine).
  2. Margin validation interceptor checks estimated carrier cost vs customer agreed rate.
  3. Hard block or alert (Exception Flag on `Loads` table) if threshold is breached.

### 2.2 Trusted Carrier Ranking
**Concept:** Sort available carriers based on performance, historical reliability, or predefined tiering to ensure the best carriers receive tenders first.
- **Integration Point:** `services/matching-engine/main.py` and `apps/api/src/domains/fleet/`.
- **Modification:** Extend the existing Python matching engine's `calculate_match_score` to incorporate a `trust_score` variable. 
- **Data Flow Changes:** Node.js backend pushes carrier tier/score data as part of the `BatchMatchRequest`. The matching engine returns the sorted list of `capacity_listing_id`s, acting as the ordered queue for the waterfall.

### 2.3 Time-based Waterfall Tendering
**Concept:** Automatically send tenders to carriers in ranked order. If a carrier declines or fails to respond within a time limit (e.g., 30 mins), automatically retract the tender and move to the next.
- **Integration Point:** BullMQ / Background Workers.
- **New Components:** 
  - `tendering.worker.ts` inside `apps/api/src/workers/` to process delay-based retries and expirations.
  - State machine on the `Loads` collection tracking `tender_status`, `tender_carrier_scac`, `tender_response_at`.
- **Data Flow Changes:**
  1. Trigger waterfall: Set load to `tender_status = 'tendered'` for Carrier 1. Enqueue BullMQ delayed job for T+30min.
  2. If EDI 990 (decline) received via `edi990.service.ts`: cancel job, select Carrier 2, re-tender.
  3. If job executes (timeout): retract tender, select Carrier 2, re-tender.

### 2.4 Automated Email/EDI Dispatch Packets
**Concept:** Once a tender is accepted (or manually dispatched), automatically send a complete rate confirmation and dispatch packet via Email (Outlook) or EDI 204.
- **Integration Point:** `apps/api/src/domains/edi/edi204.service.ts` and `outlook`/`campaigns` domains. `dispatch-outbox.service.ts` (existing) will be the event publisher.
- **Data Flow Changes:** 
  1. `tender_status` transitions to `accepted`.
  2. Webhook / Event Projector (`dispatch-events.projector.ts`) catches the assignment.
  3. Dispatches payload to a `PacketGenerator` that builds the PDF and triggers Outlook email, or calls `edi204.service.ts` if the carrier supports EDI.

### 2.5 Monitoring Dashboard
**Concept:** Real-time visibility into the tendering waterfall, exceptions, margin alerts, and dispatch success rates.
- **Integration Point:** `apps/workspaces/src/` Next.js frontend and `apps/api/src/domains/dashboard/` API.
- **New Components:** A new `TenderWaterfallBlock` (implementing `PageBlockDef`) for the Notion-like project pages.
- **Data:** Live queries to the `Loads` collection filtering by active `tender_status` and exception flags.

## 3. Suggested Build Order (Dependency-Aware)

1. **Phase 1: Foundation (Data & Matching)**
   - Update `data_collections` schemas (if needed) for carrier trust scores.
   - Update `services/matching-engine/main.py` to support `trust_score` in ranking.
2. **Phase 2: Margin Rules & Tendering State**
   - Create `tendering-rules.service.ts` inside `fleet` domain.
   - Add margin threshold validation to `dispatch.service.ts`.
3. **Phase 3: Waterfall Engine**
   - Implement BullMQ jobs (`tendering.worker.ts`) to handle time-based expiration and transitions.
   - Hook up incoming EDI 990 responses (`edi990.service.ts`) to advance the waterfall.
4. **Phase 4: Dispatch Packets**
   - Connect `dispatch-events.projector.ts` to `edi204.service.ts` and Outlook for automated sending on tender acceptance.
5. **Phase 5: Visibility**
   - Build frontend `TenderWaterfallBlock` widget for the Monitoring Dashboard using existing React / Next.js blocks architecture.
