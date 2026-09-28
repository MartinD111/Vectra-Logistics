# Phase 79: Algorithmic Carrier Ranking - Context

**Gathered:** 2026-09-27  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Implementing pandas/numpy algorithmic carrier ranking models in the Python Matching Engine (`services/matching-engine`) and establishing the dedicated Tendering domain in the Express backend (`apps/api/src/domains/tendering/`) to score and rank candidate carriers based on historical acceptance rates, on-time delivery (OTD), and cost competitiveness with anti-starvation exploration.

This phase provides the ranking foundation required by Milestone v12.0. Automated margin rules and dispatch packets (Phase 80), waterfall timeout state machines (Phase 81), and real-time dispatcher control tower dashboards (Phase 82) build directly on this ranking engine.

</domain>

<decisions>
## Implementation Decisions

### Scoring Model Weights & Composite Formula
- **D-01: Configurable Dynamic Weights**: Default composite score distribution is 40% On-Time Delivery (OTD), 35% Tender Acceptance Rate, and 25% Cost Competitiveness. Workspace settings or API request payloads can override the coefficients (`weight_on_time`, `weight_acceptance`, `weight_cost`).
- **D-02: Clamped Target Rate Ratio for Cost Score**: Carrier cost competitiveness (0–100) is evaluated against a target/benchmark rate:
  - If `carrier_rate <= target_rate`, score = 100.
  - If `carrier_rate > target_rate`, score drops linearly: at 120% of target rate, score is 50; at $\ge$ 140% of target rate, score is 0.
- **D-03: Rolling 90-Day Window with Recency Bias**: Historical stats are evaluated over a rolling 90-day window, applying an exponential recency weighting favoring transactions from the last 30 days so recent improvements or operational disruptions are accurately reflected.
- **D-04: Minimum SLA Cutoff & Disqualification**: Carriers with On-Time Delivery < 70% or Tender Acceptance < 20% (with a minimum threshold of 5 historical tenders) receive `disqualified: true` with specific reason codes and are assigned a composite score of 0, excluding them from auto-tendering to protect SLAs.

### Anti-Starvation & Cold Start Exploration
- **D-05: Epsilon-Greedy Exploration ($\varepsilon = 0.10$)**: In 90% of requests, carriers are strictly sorted by composite score. In 10% of requests ($\varepsilon = 0.10$), an eligible under-utilized or untested carrier from the exploration pool is elevated into rank 1 to prevent carrier starvation and discover new reliable capacity.
- **D-06: Neutral Baseline Prior for Cold Start**: Brand-new carriers with zero transaction history receive an initial neutral prior of 75/100 for acceptance and on-time stats until they accumulate 3–5 completed loads.
- **D-07: Starvation Candidate Pool**: Carriers qualify for the exploration slot if they are active, equipment-compatible, not SLA-disqualified, and have either fewer than 5 lifetime loads or no tender offers in the last 14+ days. When multiple starved carriers qualify, priority goes to the least-recently tendered carrier.
- **D-08: Hash-Based Stable Determinism & Seed Override**: The exploration roll uses `hash(load_id)` as the pseudo-random seed to guarantee that repeated ranking requests for the same load yield stable, jitter-free results in the UI. An explicit `seed` parameter can be passed in API calls for automated testing.

### Data Ingestion & Aggregation Architecture
- **D-09: Flexible Engine Contract**: The Python Matching Engine exposes `POST /rank-carriers`. It accepts candidate carriers with their quoted rates and target load info, alongside either raw historical load/EDI event logs (which pandas aggregates into DataFrames) or pre-aggregated summary metrics.
- **D-10: Comprehensive Breakdown & Audit Trail**: The engine response returns a sorted array of carrier objects containing: `carrier_id`, `rank`, `composite_score`, `sub_scores` (`on_time_score`, `acceptance_score`, `cost_score`), `is_exploration` (boolean), `disqualified` (boolean + reason), and a `metrics_summary` object (`total_tenders`, `acceptance_rate`, `on_time_rate`, `avg_cost_delta`).
- **D-11: Dedicated Tendering Domain**: Create `apps/api/src/domains/tendering/` mounted at `/api/v1/tendering` with `carrier-ranking.service.ts`, `tendering.controller.ts`, and `tendering.routes.ts` providing the clean DDD boundary for Milestone v12.0.
- **D-12: Redis TTL Caching & Event Invalidation**: Carrier historical metrics and aggregated scores are cached in Redis with a 15-minute TTL. The cache is automatically invalidated when new EDI 990 responses (accept/decline) or load milestone completions (EDI 214 / delivery) occur.

### Lane Specificity & Deterministic Secondary Sorting
- **D-13: Hierarchical Lane-to-Global Fallback**: Carrier performance is evaluated at the corridor level (origin country/region $\to$ destination country/region). If a carrier has sufficient lane history ($\ge 3$ loads), lane performance takes precedence; otherwise, it blends with their global performance.
- **D-14: Credibility-Weighted Blending**: To prevent small-sample volatility on low-volume lanes:
  $$\text{Lane Weight} = \min\left(\frac{\text{lane\_count}}{5.0}, 1.0\right)$$
  $$\text{Blended Score} = (\text{Lane Weight} \times \text{Lane Score}) + ((1 - \text{Lane Weight}) \times \text{Global Score})$$
- **D-15: Pre-Filter in Node.js Backend**: Equipment types (curtainsider, box, reefer) and ADR certifications are verified in Postgres by the Node.js backend before invoking the ranking engine. The Python engine only scores verified eligible candidates.
- **D-16: Multi-Tier Deterministic Tiebreaker**: If two carriers produce identical composite scores, ties are resolved deterministically:
  1. Lowest quoted freight cost.
  2. Highest lifetime completed load volume.
  3. Earliest carrier creation / onboarding date in system.

### the agent's Discretion
- Exact mathematical constants for the exponential decay half-life in pandas (e.g. half-life = 45 days).
- Internal DataFrame schema formatting and vectorized NumPy calculations in `services/matching-engine/core/carrier_ranker.py`.
- Pydantic models for `/rank-carriers` endpoint validation in FastAPI.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project & Roadmap
- `.planning/PROJECT.md` — Autonomous Dispatch & Load Tendering milestone vision and core values.
- `.planning/REQUIREMENTS.md` — TENDER-02 requirement definition.
- `.planning/ROADMAP.md` § Phase 79 — Scope, goals, and success criteria for Algorithmic Carrier Ranking.

### Prior Phase Context & Schemas
- `.planning/milestones/v10.0-phases/68-carrier-edi-204-990-engine/68-CONTEXT.md` — Carrier records and EDI 204/990 tender accept/decline transactions.
- `.planning/milestones/v10.0-phases/69-carrier-edi-214-shipment-status-exchange/69-CONTEXT.md` — Carrier delivery milestones, actual arrival times, and status history.
- `.planning/milestones/v11.0-phases/74-matching-engine-v2-cargo-compatibility/74-CONTEXT.md` — Cargo compatibility and matching engine FastAPI architecture.
- `.planning/milestones/v11.0-phases/76-ltl-optimization-api-dispatch-synchronization/76-CONTEXT.md` — Express-to-FastAPI bridge patterns and event-driven invalidation.

### Matching Engine Codebase
- `services/matching-engine/main.py` — FastAPI application entry point.
- `services/matching-engine/core/scorer.py` — Existing scoring logic in matching engine.
- `services/matching-engine/requirements.txt` — Python dependencies (FastAPI, NumPy, Pandas, Pydantic).

### Database Migrations
- `database/migrations/038_phase_50_carrier_driver_relations.sql` — Carrier and Driver collection definitions.
- `database/migrations/063_edi_transactions.sql` — EDI 204/990 transactions table (`edi_transactions`).
- `database/migrations/064_edi_214_milestones.sql` — Milestone events and timestamps.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `services/matching-engine/main.py`: Existing FastAPI app running with Pydantic request models and uvicorn.
- `apps/api/src/domains/ltl/ltl.service.ts`: Established axios client pattern for communicating with `MATCHING_ENGINE_URL` with timeouts and fallback handling.
- `apps/api/src/core/db.ts`: PostgreSQL connection pool for querying historical load and EDI transactions.
- `apps/api/src/core/redis.ts` & `core/cache`: Redis client for caching and pub/sub.

### Established Patterns
- Express DDD architecture: `domain.routes.ts`, `domain.controller.ts`, `domain.service.ts`, `domain.repository.ts`, and `dto/`.
- Authenticated endpoints wrapped with `asyncHandler`, `authenticateToken`, and `requireCompany`.
- Pytest suite in `services/matching-engine/tests/` runnable via `python -m pytest services/matching-engine/tests`.

### Integration Points
- `services/matching-engine/core/carrier_ranker.py`: New module housing NumPy/Pandas scoring models and anti-starvation logic.
- `services/matching-engine/main.py`: New endpoint `POST /rank-carriers`.
- `apps/api/src/domains/tendering/`: New backend domain connecting Express to the carrier ranking engine.
- `apps/api/src/domains/index.ts`: Mounting `/api/v1/tendering` router.

</code_context>

<specifics>
## Specific Ideas

- Epsilon-greedy exploration ($\varepsilon = 0.10$) ensures consistent opportunity distribution while maintaining a 90% high-confidence execution rate.
- Deterministic load hashing (`hash(load_id)`) guarantees dispatchers don't see fluttering carrier ranks when refreshing the page for an active load.
- Comprehensive response schema provides full visibility into why a carrier was awarded a specific rank (auditability for dispatchers).

</specifics>

<deferred>
## Deferred Ideas

- **Waterfall Tendering State Machine**: Sequential delayed transitions and automatic rerouting on timeout — deferred to Phase 81 (TENDER-03).
- **Margin Threshold Auto-Approval & Dispatch Packets**: Automated rate confirmation transmission on >15% margin — deferred to Phase 80 (TENDER-01, DISPATCH-01).
- **Control Tower UI & Real-Time Funnel**: Real-time websocket dashboard for dispatchers — deferred to Phase 82 (MONITOR-01).
- **Dynamic Spot Market Boards**: External freight exchange price indexing (Timocom, Transporeon) — deferred to Milestone v13.0.

</deferred>

---

*Phase: 79-algorithmic-carrier-ranking*  
*Context gathered: 2026-09-27*
