# Phase 93: Tendering Schema, Ranking Config & Bridge - Context

**Gathered:** 2026-09-29
**Status:** Ready for planning

<domain>
## Phase Boundary

Setup database schema extensions for EDI transaction correlation (`edi_204_transaction_id` and `edi_990_transaction_id`), configure dispatcher-selectable ranking criteria presets (Balanced, Cost, Reliability, Speed, Custom) bridged to the Python Matching Engine API, and programmatically trigger outbound EDI 204 Original (`00`) generation when a tender enters the `offered` state.

Cascading inbound EDI 990 rejection state transitions and BullMQ timeout cancellations belong to Phase 94. Urgency-adaptive TRT, Epsilon-greedy exploration, and rate bumping belong to Phase 95. Spot market auto-publishing belongs to Phase 96. Control tower timeline drawer belongs to Phase 97.
</domain>

<decisions>
## Implementation Decisions

### Ranking Presets & Weight Distributions (RANK-01, RANK-02)
- **D-01:** Support 4 standard ranking presets with predefined weight distributions:
  - `Balanced`: 40% On-Time Delivery (OTD), 35% Acceptance Rate, 25% Cost.
  - `Cost`: 20% On-Time Delivery, 20% Acceptance Rate, 60% Cost.
  - `Reliability`: 50% On-Time Delivery, 40% Acceptance Rate, 10% Cost.
  - `Speed`: 30% On-Time Delivery, 60% Acceptance Rate, 10% Cost.
- **D-02:** Interactive `Custom` preset support: Dispatchers can adjust individual weight sliders; the backend API automatically normalizes custom weights to sum to 1.0 (100%) if arbitrary integers or floats are passed.
- **D-03:** Ranking profile persistence on the load collection record under `load.props.ranking_profile` as:
  ```json
  {
    "preset": "balanced",
    "weights": {
      "weight_on_time": 0.40,
      "weight_acceptance": 0.35,
      "weight_cost": 0.25
    }
  }
  ```

### Outbound EDI 204 Generation & Channel Routing (CORE-02)
- **D-04:** Hybrid trigger generation: In `waterfall.service.ts`, immediately upon inserting a new `load_tenders` row with `status = 'offered'`, synchronously invoke `edi204Service.generateOutbound204(companyId, loadId, { carrierScac })`, update the tender row with `edi_204_transaction_id`, and broadcast a real-time WebSocket event (`tendering:offered`).
- **D-05:** Channel-aware dispatch routing:
  - If the carrier has a valid SCAC / active EDI profile, generate ANSI ASC X12 204, record in `edi_transactions`, and link `edi_204_transaction_id`.
  - If the carrier is non-EDI (no SCAC or `props.preferred_channel = 'email'`), set `dispatch_channel = 'email'`, leave `edi_204_transaction_id = NULL`. The actual email transmission logic is deferred to Phase 96 (just set the flag for now).
- **D-06:** Resilient error handling: Catch EDI 204 generation exceptions gracefully, store the error description in `load_tenders.error_message`, and alert dispatchers without aborting the tender offer or crashing the waterfall progression.

### Database Schema & Auditability (RANK-01, CORE-02)
- **D-07:** Add correlation, audit, and channel columns to `load_tenders` via a new idempotent SQL migration (`database/migrations/`):
  - `edi_204_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL`
  - `edi_990_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL`
  - `dispatch_channel TEXT NOT NULL DEFAULT 'edi'` ('edi' | 'email')
  - `ranking_score NUMERIC(5,2)` (composite score at time of offer)
  - `ranking_sub_scores JSONB` (breakdown: `{ on_time_score, acceptance_score, cost_score }`)
  - `ranking_preset TEXT` (name of preset used, e.g. 'balanced', 'cost', 'reliability', 'speed', 'custom')
  - Explicit indexes on `(edi_204_transaction_id)` and `(edi_990_transaction_id)`.
- **D-08:** Carrier collection record schema support: Add optional `props.preferred_channel` ('edi' | 'email') and `props.edi_enabled` (boolean) to carrier records, falling back to SCAC presence if omitted.

### Dispatcher Tendering Trigger & Preview UX (RANK-01, CORE-02)
- **D-09:** Dual-mode trigger flow in the UI:
  - Quick-launch one-click button on load row/drawer using the saved or default ranking preset.
  - "Configure & Preview Waterfall" drawer/modal allowing dispatchers to switch presets, view live candidate rankings and sub-scores before launching, and trigger offer #1.
  - **Weight Display UI:** Presets will display with a conceptual description, and a tooltip/expander to show exact numeric percentages.
- **D-10:** Flexible API payload: `POST /api/v1/tendering/loads/:loadId/waterfall-start` accepts optional `rankingPreset` and `rankingWeights`; if provided, it persists them into `load.props.ranking_profile` before ranking and offering.

### The Agent's Discretion
- Visual styling and color tokens for preset badges (e.g. blue for Balanced, emerald for Cost, purple for Reliability, amber for Speed).
- Redis cache key naming for candidate preview rankings prior to launch.
- Fallback default values for unconfigured carrier rates or cold-start lane history.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Tendering Domain & State Machine
- `apps/api/src/domains/tendering/waterfall.service.ts` — Current waterfall initiation, BullMQ timeout scheduling, and carrier exclusion logic.
- `apps/api/src/domains/tendering/carrier-ranking.service.ts` — Carrier ranking orchestrator and bridge to Python Matching Engine.
- `apps/api/src/domains/tendering/tendering.repository.ts` — Postgres queries for eligible carriers and historical transactions.
- `apps/api/src/domains/tendering/tendering.types.ts` — TypeScript definitions for `LoadTender`, `RankedCarrier`, and sub-scores.

### EDI Subsystem
- `apps/api/src/domains/edi/edi204.service.ts` — ANSI ASC X12 204 Outbound generator and transaction recorder.
- `apps/api/src/domains/edi/edi.repository.ts` — Storage and status queries for `edi_transactions`.

### Python Matching Engine
- `services/matching-engine/main.py` § `/rank-carriers` — FastAPI route for carrier ranking.
- `services/matching-engine/core/carrier_ranker.py` — Algorithmic ranking calculation, weight normalization, and sub-score evaluation.

### Frontend Dispatch & API Client
- `apps/workspaces/src/lib/api/tendering.api.ts` — Workspaces client for tendering endpoints.
- `apps/workspaces/src/components/layout/WorkspaceSidebar.tsx` — Navigation entry for Dispatching (`/dispatch`).
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `edi204Service.generateOutbound204`: Generates valid X12 204 payload, saves `edi_transactions` record, and returns transaction ID and control number.
- `carrierRankingService.rankCarriersForLoad`: Handles Redis caching (15m TTL), candidate pre-filtering, 90-day historical data retrieval, and Python engine invocation with fallback.
- `recordsRepository`: Update/fetch collection record props (`load.props.ranking_profile`, `load.props.active_tender_id`).
- `emitToRoom`: Real-time socket broadcast utility for `company:${companyId}` rooms.

### Established Patterns
- Migrations: Sequentially numbered files `NNN_description.sql` using idempotent `IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`.
- Domain architecture: Routes → Controller (`asyncHandler` + Zod) → Service → Repository.
- Strict multi-tenancy: Every query and mutation scoped by `companyId`.

### Integration Points
- `apps/api/src/domains/tendering/waterfall.service.ts` line ~155: Insert into `load_tenders` and call `edi204Service.generateOutbound204`.
- `apps/api/src/domains/tendering/dto/`: Extend DTO for `StartWaterfallOptions` with `rankingPreset` and `rankingWeights`.
- `database/migrations/`: New migration adding transaction IDs, ranking audit columns, and indexes to `load_tenders`.
</code_context>

<specifics>
## Specific Ideas

- Presets should have clear operational intent:
  - Balanced: standard everyday freight.
  - Cost: budget-conscious loads with flexible delivery schedules.
  - Reliability: high-value freight, pharmaceutical, or strict JIT manufacturing loads.
  - Speed: urgent loads needing rapid carrier acceptance.
- Dispatchers must be able to see why a carrier was ranked #1 vs #2 via the explainable sub-score breakdown (OTD, Acceptance, Cost).
</specifics>

<deferred>
## Deferred Ideas

- Inbound EDI 990 rejection cascade and atomic transition controls — Phase 94.
- Adaptive TRT urgency calculation and Epsilon-greedy exploration — Phase 95.
- Timocom / Transporeon Spot Market auto-fallback — Phase 96.
- Control Tower visual audit timeline drawer — Phase 97.
</deferred>

---

*Phase: 93-tendering-schema-ranking-config-bridge*
*Context gathered: 2026-09-29*
