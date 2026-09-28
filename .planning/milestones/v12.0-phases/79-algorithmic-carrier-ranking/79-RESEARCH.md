# Phase 79 Research: Algorithmic Carrier Ranking

## Context & Objectives
Phase 79 establishes the core algorithmic carrier ranking foundation for Milestone v12.0 (Autonomous Dispatch & Load Tendering), satisfying requirement **TENDER-02**.

Autonomous tendering requires a high-confidence, auditable, and automated system to score and rank candidate carriers based on real historical performance:
1. **On-Time Delivery (OTD)** (derived from EDI 214 delivery timestamps and stop ETAs).
2. **Tender Acceptance Rate** (derived from EDI 204 tenders and EDI 990 accept/decline responses).
3. **Cost Competitiveness** (evaluated relative to a target freight benchmark rate).
4. **Anti-Starvation Exploration ($\varepsilon = 0.10$)** (elevating qualified under-utilized carriers to prevent carrier starvation and maintain active capacity).
5. **Hierarchical Corridor Blending** (lane-specific experience smoothed with global carrier performance via credibility weighting).

The architecture spans two distinct layers:
- **Python Matching Engine (`services/matching-engine/`)**: Vectorized NumPy and Pandas scoring algorithms, decay formulas, starvation candidate selection, and deterministic seed hashing exposed via `POST /rank-carriers`.
- **Node.js Express Backend (`apps/api/src/domains/tendering/`)**: New Tendering domain mounted at `/api/v1/tendering` that performs database pre-filtering (equipment compatibility & ADR certifications), aggregates historical EDI records, manages Redis caching with a 15-minute TTL, and coordinates real-time cache invalidation on EDI 990/214 events.

---

## Technical Architecture & Component Breakdown

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Vectra Dispatch Layer                           │
│   (Load Tendering UI / Control Tower / Auto-Tender Engine Phase 80-82) │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
       ┌───────────────────────────────────────────────────────────┐
       │     apps/api/src/domains/tendering/                       │
       │     Route: POST /api/v1/tendering/rank                    │
       ├───────────────────────────────────────────────────────────┤
       │ 1. Pre-filter candidate carriers (Equipment + ADR)       │
       │ 2. Check Redis Cache (`tendering:rank:{load_id}`)         │
       │ 3. Extract historical EDI 990/214 stats from Postgres     │
       │ 4. Dispatch payload to Matching Engine                    │
       └────────────────────────────┬──────────────────────────────┘
                                    │
                ┌───────────────────┴───────────────────┐
                ▼                                       ▼
  ┌───────────────────────────┐         ┌───────────────────────────────┐
  │   Redis (Cache TTL 15m)   │         │ Python Matching Engine        │
  │   - Invalidation hooks on │         │ (FastAPI :8000)               │
  │     EDI 990 accept/decline│         │ Endpoint: POST /rank-carriers │
  │     EDI 214 D1 delivery   │         │ - Pandas rolling 90d window   │
  └───────────────────────────┘         │ - Exponential recency decay   │
                                        │ - Clamped cost ratio score    │
                                        │ - Credibility lane blending   │
                                        │ - SLA disqualification cutoffs│
                                        │ - Epsilon-greedy exploration  │
                                        │ - Deterministic tiebreaker    │
                                        └───────────────────────────────┘
```

---

## Algorithmic Specifications & Mathematical Models

### 1. Scoring Model Weights & Composite Formula (D-01)
The composite carrier score $S \in [0, 100]$ is computed as a weighted linear combination:
$$S = (w_{\text{otd}} \times S_{\text{otd}}) + (w_{\text{acc}} \times S_{\text{acc}}) + (w_{\text{cost}} \times S_{\text{cost}})$$

- **Default Coefficients**:
  - $w_{\text{otd}} = 0.40$ (40% On-Time Delivery)
  - $w_{\text{acc}} = 0.35$ (35% Tender Acceptance Rate)
  - $w_{\text{cost}} = 0.25$ (25% Cost Competitiveness)
- Coefficients are dynamically configurable via request payload or workspace settings, normalized so $\sum w_i = 1.0$.

### 2. Clamped Target Rate Ratio for Cost Score (D-02)
Given quoted carrier rate $R$ and target benchmark rate $R_{\text{target}}$:
Let $r = \frac{R}{R_{\text{target}}}$ be the cost ratio.
- If $r \le 1.0$ (carrier meets or beats target): $S_{\text{cost}} = 100.0$
- If $r \ge 1.40$ (carrier is $40\%$ or more over target): $S_{\text{cost}} = 0.0$
- If $1.0 < r < 1.40$:
  $$S_{\text{cost}} = 100.0 - \left(\frac{r - 1.0}{0.40}\right) \times 100.0$$
  *(For instance, at $r = 1.20$, $S_{\text{cost}} = 100 - (0.20 / 0.40) \times 100 = 50.0$.)*

If no target rate is supplied, $S_{\text{cost}}$ defaults to $75.0$ or evaluates relative to the median candidate quote.

### 3. Rolling 90-Day Window with Exponential Recency Decay (D-03)
Only transactions within the past 90 days are considered in the historical evaluation window.
To prioritize recent operational momentum:
- Each historical event $i$ occurring $t_i$ days ago is assigned a recency weight:
  $$w_i = \exp\left(-\frac{\ln(2)}{45} \times t_i\right)$$
  *(Half-life = 45 days. An event from today has weight $1.0$; an event from 45 days ago has weight $0.50$; an event from 90 days ago has weight $0.25$.)*
- Weighted acceptance rate: $\frac{\sum w_i \cdot \mathbf{1}_{\text{accepted}}}{\sum w_i}$.
- Weighted on-time rate: $\frac{\sum w_j \cdot \mathbf{1}_{\text{on\_time}}}{\sum w_j}$.

### 4. Minimum SLA Cutoff & Disqualification (D-04)
To protect shipper SLAs from chronic under-performers:
- Threshold check: Applied only if carrier has $\ge 5$ historical tenders in the evaluation window.
- Disqualification rules:
  - If On-Time Delivery $< 70\% \implies \text{disqualified} = \text{true}$, $\text{reason} = \text{'SLA\_LOW\_OTD'}$.
  - If Tender Acceptance $< 20\% \implies \text{disqualified} = \text{true}$, $\text{reason} = \text{'SLA\_LOW\_ACCEPTANCE'}$.
  - If both breach $\implies \text{reason} = \text{'SLA\_LOW\_OTD\_AND\_ACCEPTANCE'}$.
- When disqualified:
  - Composite score is set to $0.0$.
  - Carrier is flagged as `disqualified: true` with reason code.
  - Excluded from rank 1 exploration slot.

### 5. Neutral Baseline Prior for Cold Start (D-06)
Carriers with fewer than 3 completed loads or tenders lack statistical significance.
- An empirical Bayesian prior equivalent to 3 neutral transactions with $75\%$ acceptance and $75\%$ OTD is applied:
  $$\hat{P} = \frac{\sum w_i \cdot \mathbf{1} + (3 \times 0.75)}{\sum w_i + 3}$$
- If a carrier has 0 lifetime transactions, acceptance score = $75.0$, on-time score = $75.0$.

### 6. Hierarchical Corridor Blending (D-13 & D-14)
Lane definition: Origin region/country $\to$ Destination region/country (e.g. `DE -> FR`).
- If carrier has historical loads on the specific corridor, corridor-level performance $S_{\text{lane}}$ is evaluated alongside global performance $S_{\text{global}}$.
- Credibility shrinkage weight $\lambda_{\text{lane}} = \min\left(\frac{N_{\text{lane}}}{5.0}, 1.0\right)$.
- Blended Sub-Score:
  $$S_{\text{blended}} = (\lambda_{\text{lane}} \times S_{\text{lane}}) + ((1 - \lambda_{\text{lane}}) \times S_{\text{global}})$$

### 7. Anti-Starvation Epsilon-Greedy Exploration (D-05, D-07, D-08)
To prevent network stagnation and discover promising new carriers:
- **Exploration Rate**: $\varepsilon = 0.10$ ($10\%$ probability).
- **Deterministic Pseudo-Random Roll**:
  $$\text{roll} = \frac{\text{int}(\text{sha256}(\text{seed} \parallel \text{load\_id})[0:8], 16)}{2^{32}}$$
  This produces a stable, deterministic float in $[0.0, 1.0)$ for any given `load_id`, preventing ranking jitter during dispatcher UI reloads.
- **Starvation Pool Eligibility**:
  - Carrier is active and equipment/ADR compliant.
  - Not SLA-disqualified.
  - Has $< 5$ lifetime completed loads OR has received no tender offers in the last $14+$ days.
- **Exploration Selection**:
  If $\text{roll} \le \varepsilon$ and eligible starved carriers exist:
  - The carrier with the oldest (or null) `last_tendered_at` is elevated to Rank 1.
  - The carrier is tagged with `is_exploration = true`.
  - Remaining carriers follow in standard descending composite score order.

### 8. Multi-Tier Deterministic Tiebreaker (D-16)
If two carriers yield identical composite scores (e.g., both 82.5):
1. **Lowest quoted freight cost** ($R_a < R_b$).
2. **Highest lifetime completed volume** ($V_a > V_b$).
3. **Earliest carrier onboarding timestamp** ($T_{\text{created}, a} < T_{\text{created}, b}$).

---

## Component Interfaces & Data Contracts

### 1. Python Matching Engine Contract (`POST /rank-carriers`)

#### Request Schema (`RankCarriersRequest`):
```python
class CandidateQuote(BaseModel):
    carrier_id: str
    carrier_name: Optional[str] = None
    scac: Optional[str] = None
    quoted_rate_eur: float
    lifetime_volume: Optional[int] = 0
    onboarded_at: Optional[str] = None
    last_tendered_at: Optional[str] = None
    # Pre-aggregated stats or None if raw events provided
    historical_metrics: Optional[Dict[str, Any]] = None

class HistoricalEvent(BaseModel):
    carrier_id: str
    event_type: str  # 'tender_offered' | 'tender_accepted' | 'tender_declined' | 'delivery'
    timestamp: str   # ISO-8601
    lane: Optional[str] = None  # e.g. "DE-FR"
    on_time: Optional[bool] = None
    cost_eur: Optional[float] = None

class RankCarriersRequest(BaseModel):
    load_id: str
    target_rate_eur: Optional[float] = None
    corridor: Optional[str] = None  # e.g. "DE-FR"
    candidates: List[CandidateQuote]
    historical_events: Optional[List[HistoricalEvent]] = []
    weight_on_time: Optional[float] = 0.40
    weight_acceptance: Optional[float] = 0.35
    weight_cost: Optional[float] = 0.25
    epsilon: Optional[float] = 0.10
    seed: Optional[str] = None
```

#### Response Schema:
```json
{
  "load_id": "load-uuid",
  "corridor": "DE-FR",
  "exploration_triggered": true,
  "ranked_carriers": [
    {
      "carrier_id": "carrier-101",
      "carrier_name": "Schnell Logistics GmbH",
      "scac": "SCHN",
      "rank": 1,
      "composite_score": 88.5,
      "sub_scores": {
        "on_time_score": 92.0,
        "acceptance_score": 85.0,
        "cost_score": 87.5
      },
      "is_exploration": false,
      "disqualified": false,
      "disqualification_reason": null,
      "metrics_summary": {
        "total_tenders": 24,
        "accepted_tenders": 21,
        "acceptance_rate": 0.875,
        "completed_loads": 19,
        "on_time_deliveries": 18,
        "on_time_rate": 0.947,
        "lane_experience_count": 7
      }
    }
  ]
}
```

---

## Express Backend Architecture (`apps/api/src/domains/tendering/`)

### 1. Pre-Filtering in Node.js Backend (D-15)
Before passing candidates to the ranking engine:
- Query `collection_records` for `Carriers`.
- Inspect `record.props`:
  - Verify `equipment_types` includes required trailer type (e.g. `reefer`, `curtainsider`, `dry_van`).
  - If load requires ADR (`adr_required: true`), verify carrier has `adr_certified: true`.
  - Exclude inactive / suspended carriers.

### 2. Redis Caching & Invalidation Architecture (D-12)
- **Cache Key**: `tendering:rank:{companyId}:{loadId}` (TTL: 900 seconds / 15 minutes).
- **Carrier Profile Cache Key**: `tendering:carrier_metrics:{companyId}:{carrierId}` (TTL: 900 seconds).
- **Invalidation Strategy**:
  - In `edi990.service.ts`: When an inbound or outbound 990 (accept/decline) occurs, invoke `tenderingService.invalidateCarrier(companyId, carrierScac)`.
  - In `edi214.service.ts`: When an inbound or outbound 214 delivery milestone (`D1`) occurs, invoke `tenderingService.invalidateCarrier(companyId, carrierScac)`.
  - Clears Redis keys matching the company/carrier prefix, forcing fresh metrics on next ranking request.

### 3. Database Migration `080_tendering_carrier_ranking.sql`
- Updates `Carriers` collection schema to declare:
  - `equipment_types` (multiselect / tags: `curtainsider`, `box`, `reefer`, `flatbed`, `tanker`)
  - `adr_certified` (checkbox)
  - `historical_metrics` (json)
- Updates `Loads` collection schema to declare:
  - `target_rate` (number)
  - `corridor` (text)
  - `ranked_carriers` (json)

---

## Verification & Testing Plan

1. **Python Unit Tests (`services/matching-engine/tests/test_carrier_ranker.py`)**:
   - `test_clamped_cost_scoring`: Rate <= target -> 100; Rate = 1.2*target -> 50; Rate >= 1.4*target -> 0.
   - `test_exponential_recency_decay`: Recent 30-day transactions contribute higher weights than 75-day transactions.
   - `test_sla_disqualification`: Carriers with >= 5 tenders and OTD < 70% or acceptance < 20% are disqualified with score 0 and exact reason code.
   - `test_cold_start_neutral_prior`: New carrier with 0 loads receives 75.0 baseline.
   - `test_lane_credibility_blending`: Corridor count < 5 smoothly shrinks toward global score.
   - `test_anti_starvation_exploration`: When exploration triggers, starving carrier elevates to Rank 1 with `is_exploration: True`.
   - `test_deterministic_load_hashing`: Identical load_id produces identical ranks across multiple invocations.
   - `test_multi_tier_tiebreaker`: Equal composite scores break on cost -> volume -> creation date.

2. **Backend Integration & Unit Tests (`apps/api/src/domains/tendering/carrier-ranking.service.test.ts`)**:
   - `test_equipment_adr_prefiltering`: Non-compliant equipment or uncertified ADR carriers are omitted.
   - `test_redis_caching_and_ttl`: Second query serves from Redis cache.
   - `test_cache_invalidation_on_990_and_214`: Invalidation clears cache and re-ranks fresh.
   - `test_matching_engine_fallback`: Gracefully falls back to heuristic ranking if Python engine is unreachable.

---

## RESEARCH COMPLETE
