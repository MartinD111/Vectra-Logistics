# Phase 79: Algorithmic Carrier Ranking - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-27  
**Phase:** 79-algorithmic-carrier-ranking  
**Areas discussed:** Scoring Model Weights & Composite Formula, Anti-Starvation & Cold Start Exploration, Data Ingestion & Aggregation Architecture, Lane Specificity vs Global Carrier Score  

---

## Scoring Model Weights & Composite Formula

| Option | Description | Selected |
|--------|-------------|----------|
| Configurable Dynamic Weights (Default: 40% On-Time, 35% Acceptance, 25% Cost) | Balanced reliability-first default, allowing workspace settings or API payload override | ✓ |
| Strict Reliability-First (50% On-Time, 35% Acceptance, 15% Cost) | Hardcoded high SLA standard where on-time track record dominates | |
| Cost-Optimized (45% Cost, 30% On-Time, 25% Acceptance) | Prioritizes low-cost carriers to maximize brokerage margin | |
| You decide | Defer to agent | |

**User's choice:** Configurable Dynamic Weights (Default: 40% On-Time, 35% Acceptance, 25% Cost)  
**Notes:** Sets balanced operational baseline with caller override flexibility.

| Option | Description | Selected |
|--------|-------------|----------|
| Target Rate Ratio with Clamp | Score = 100 when rate <= target; linearly scales down to 50 at 120% target; 0 at >= 140% target | ✓ |
| Historical Lane Average Delta | Normalize based on standard deviation and delta from historical lane averages | |
| Absolute Quoted Rate Ranking | Invert relative order of quoted rates among competing candidate carriers | |
| You decide | Defer to agent | |

**User's choice:** Target Rate Ratio with Clamp  
**Notes:** Provides predictable, bounded 0–100 cost score relative to the load target rate.

| Option | Description | Selected |
|--------|-------------|----------|
| Rolling 90-Day Window with Recent Recency Bias | Focuses on last 90 days, applying higher weight to last 30 days | ✓ |
| Strict Rolling 90 Days (Uniform) | All loads in the last 90 days have equal weight | |
| All-Time Cumulative with Volume Damping | All historical data counts, dampened by volume | |
| You decide | Defer to agent | |

**User's choice:** Rolling 90-Day Window with Recent Recency Bias  
**Notes:** Reflects recent operational improvements or disruptions accurately.

| Option | Description | Selected |
|--------|-------------|----------|
| Minimum SLA Thresholds with Auto-Disqualification Flag | Carriers with On-Time < 70% or Acceptance < 20% (min 5 tenders) receive disqualification flag and score 0 | ✓ |
| Continuous Score Without Hard Cutoff | All active carriers get a score without algorithmic exclusion | |
| Administrative Exclusion Only | Exclude carriers only if database status is 'Suspended' or 'Inactive' | |
| You decide | Defer to agent | |

**User's choice:** Minimum SLA Thresholds with Auto-Disqualification Flag  
**Notes:** Protects customer SLAs against chronic low performers.

---

## Anti-Starvation & Cold Start Exploration

| Option | Description | Selected |
|--------|-------------|----------|
| Epsilon-Greedy Exploration (Default: ε = 0.10 / 10%) | 90% strictly rank by highest score; 10% elevate under-utilized eligible carrier to top slot | ✓ |
| Upper Confidence Bound (UCB1 / Bayesian) | Add uncertainty bonus based on tender count logarithm | |
| Tiered Exploration Slotting | Reserve rank 2 or 3 for exploration carrier | |
| You decide | Defer to agent | |

**User's choice:** Epsilon-Greedy Exploration (Default: ε = 0.10 / 10%)  
**Notes:** Direct, controllable anti-starvation mitigation satisfying requirement TENDER-02.

| Option | Description | Selected |
|--------|-------------|----------|
| Neutral Baseline Prior (Default: 75/100) | Assign neutral baseline until minimum 3–5 completed loads accumulated | ✓ |
| Tenant / Workspace Average Imputation | Initialize new carriers with company overall average stats | |
| Zero-Score (Exploration-Only Entry) | Score starts at 0; carrier must enter via exploration slot | |
| You decide | Defer to agent | |

**User's choice:** Neutral Baseline Prior (Default: 75/100)  
**Notes:** Fair entry opportunity for newly onboarded carriers.

| Option | Description | Selected |
|--------|-------------|----------|
| Least-Recently Tendered & Low-Sample Carriers | Pick from non-disqualified carriers with < 5 lifetime loads or no tender in 14+ days, prioritized by staleness | ✓ |
| Longest Inactivity (Deterministic Round-Robin) | Sort by last_tendered_at ASC | |
| Pure Random Sample | Pick uniformly at random from active compliant carriers | |
| You decide | Defer to agent | |

**User's choice:** Least-Recently Tendered & Low-Sample Carriers  
**Notes:** Ensures exploration targets genuinely starved capacity.

| Option | Description | Selected |
|--------|-------------|----------|
| Hash-Based Stable Determinism with Seed Override | Use hash(load_id) for pseudo-random roll; optional seed parameter for testing | ✓ |
| Pure Dynamic Random | Fresh random state on every invocation | |
| Explicit Caller Controlled | Caller explicitly passes explore: true parameter | |
| You decide | Defer to agent | |

**User's choice:** Hash-Based Stable Determinism with Seed Override  
**Notes:** Prevents rank jittering on UI refreshes while supporting reproducible test suites.

---

## Data Ingestion & Aggregation Architecture

| Option | Description | Selected |
|--------|-------------|----------|
| Flexible Engine Contract (Raw Logs or Pre-Aggregated Stats) | Python engine exposes /rank-carriers accepting quotes + raw historical logs or pre-aggregated stats | ✓ |
| Raw Historical Events Only | Node backend passes raw rows; Python engine does 100% aggregation | |
| Pre-Aggregated Carrier Stats Only | Node backend runs SQL group-bys and passes lightweight metrics | |
| You decide | Defer to agent | |

**User's choice:** Flexible Engine Contract (Raw Logs or Pre-Aggregated Stats)  
**Notes:** Maximum decoupling; allows Python pandas aggregation while supporting lightweight pre-aggregated payloads.

| Option | Description | Selected |
|--------|-------------|----------|
| Comprehensive Breakdown & Audit Trail | Includes carrier_id, rank, composite_score, sub_scores, is_exploration, disqualified, and raw stats summary | ✓ |
| Extended Breakdown with Human-Readable Rationale | Full breakdown plus automated explanation sentence | |
| Minimalist Response | Return only carrier_id, rank, and composite_score | |
| You decide | Defer to agent | |

**User's choice:** Comprehensive Breakdown & Audit Trail  
**Notes:** Essential for operational auditability and dispatcher trust.

| Option | Description | Selected |
|--------|-------------|----------|
| Dedicated Tendering Domain (apps/api/src/domains/tendering/) | Clean domain separation for Milestone v12.0 mounted at /api/v1/tendering/rank | ✓ |
| Fleet Domain (apps/api/src/domains/fleet/carrier-ranking.service.ts) | Colocated with existing carrier dispatching under /api/v1/fleet/ | |
| Matching / LTL Domain (apps/api/src/domains/ltl/) | Colocated with matching engine proxy under /api/v1/ltl/ | |
| You decide | Defer to agent | |

**User's choice:** Dedicated Tendering Domain (`apps/api/src/domains/tendering/`)  
**Notes:** Clean DDD domain separation for Milestone v12.0.

| Option | Description | Selected |
|--------|-------------|----------|
| On-Demand with Redis TTL Caching & Event Invalidation | Fast retrieval from Redis (TTL 15 min), invalidated on EDI 990 / 214 delivery completions | ✓ |
| Real-Time On-Demand (No Cache) | Always compute dynamically per request | |
| Scheduled Materialization | Periodically write aggregated scores via background job | |
| You decide | Defer to agent | |

**User's choice:** On-Demand with Redis TTL Caching & Event Invalidation  
**Notes:** Low latency for ranking queries with real-time freshness when events occur.

---

## Lane Specificity vs Global Carrier Score

| Option | Description | Selected |
|--------|-------------|----------|
| Hierarchical Fallback (Lane-Specific with Global Prior) | Calculate metrics for corridor if >= 3 loads; otherwise blend with global profile | ✓ |
| Country-Pair Level Only | Strictly score by origin country to destination country | |
| Pure Global Score | Score carriers globally across all loads regardless of lane | |
| You decide | Defer to agent | |

**User's choice:** Hierarchical Fallback (Lane-Specific with Global Prior)  
**Notes:** Respects regional carrier strengths while handling thin lanes.

| Option | Description | Selected |
|--------|-------------|----------|
| Credibility-Weighted Blending | Lane Weight = min(lane_count / 5.0, 1.0); Final = (Lane Weight * Lane Score) + ((1 - Lane Weight) * Global Score) | ✓ |
| Hard Step Threshold | Below 3 loads: 100% Global; at 3+ loads: 100% Lane | |
| Equal 50/50 Blend | Average Lane Score and Global Score evenly | |
| You decide | Defer to agent | |

**User's choice:** Credibility-Weighted Blending  
**Notes:** Smooth Bayesian shrinkage preventing small-sample noise.

| Option | Description | Selected |
|--------|-------------|----------|
| Pre-Filter in Node.js Backend | Node.js validates equipment type and ADR in Postgres before passing candidate IDs to Python Engine | ✓ |
| Co-Located Filtering in Python Engine | Python checks equipment/hazmat compatibility matrices before scoring | |
| Score Flagging Only | Score all carriers and return an is_equipment_eligible flag | |
| You decide | Defer to agent | |

**User's choice:** Pre-Filter in Node.js Backend  
**Notes:** Only sends viable candidate carriers to the ranking engine.

| Option | Description | Selected |
|--------|-------------|----------|
| Multi-Tier Deterministic Tiebreaker | Lowest quoted cost -> Highest lifetime volume -> Earliest carrier creation date | ✓ |
| Reliability-First Tiebreaker | Highest on-time delivery % -> Lowest quoted cost | |
| Random / Rotation Tiebreaker | Rotate tied carriers round-robin | |
| You decide | Defer to agent | |

**User's choice:** Multi-Tier Deterministic Tiebreaker  
**Notes:** Deterministic, business-aligned tiebreaking.

---

## the agent's Discretion

- Exact mathematical parameters for the exponential decay half-life in pandas (e.g., half-life = 45 days).
- Internal DataFrame schema formatting and vectorized NumPy calculations in `services/matching-engine/core/carrier_ranker.py`.
- Pydantic models for `/rank-carriers` endpoint validation in FastAPI.

## Deferred Ideas

- **Waterfall Tendering State Machine**: Sequential delayed transitions and automatic rerouting on timeout — deferred to Phase 81 (TENDER-03).
- **Margin Threshold Auto-Approval & Dispatch Packets**: Automated rate confirmation transmission on >15% margin — deferred to Phase 80 (TENDER-01, DISPATCH-01).
- **Control Tower UI & Real-Time Funnel**: Real-time websocket dashboard for dispatchers — deferred to Phase 82 (MONITOR-01).
- **Dynamic Spot Market Boards**: External freight exchange price indexing (Timocom, Transporeon) — deferred to Milestone v13.0.
