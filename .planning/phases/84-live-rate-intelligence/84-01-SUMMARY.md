# Phase 84 - Plan 01 Summary: Rate Intelligence Backend Core, Schema Migration, Pricing Simulation & Caching Engine

## Overview
Implemented the backend core for Live Rate Intelligence (**SPOT-02**), including database migration `084_spot_rate_benchmarks.sql`, deterministic European corridor pricing and simulation engine (Haversine distance with 1.28x highway winding factor, tariff curve bands, compounding equipment multipliers, route-hash variance), provider exchange rate querying (Timocom and Transporeon adapters), dual caching lifecycle (Redis 4-hour TTL + PostgreSQL snapshot persistence with graceful stale fallback), multi-exchange parallel aggregation, dual margin & normalized cost arbitrage metrics, three-tier operational semaphore, margin ceiling cap, and comprehensive 14-test suite.

---

## Completed Tasks

### Task 84-01-01: Database Migration 084 & Domain Types for Rate Intelligence
- **`database/migrations/084_spot_rate_benchmarks.sql`**:
  - Created idempotent migration for `spot_rate_benchmarks` table with `company_id`, `load_id`, `provider` (`timocom`, `transporeon`, `aggregated`, `simulated`), `corridor_key`, origin/destination countries, postals, cities, `equipment_type`, `distance_km`, `min_eur`, `avg_eur`, `max_eur`, `rate_per_km_eur`, `currency`, `sample_count`, `confidence_score`, `resolution` (`exact_postal`, `postal_region`, `country`), `is_simulated`, `raw_payload`, `cached_at`, and `expires_at`.
  - Added indexes on `(company_id, corridor_key, equipment_type, provider)`, `(company_id, load_id)`, and `(expires_at)`.
  - Merged rate intelligence summary attributes into the `data_collections` schema for collection `loads` (`spot_rate_avg_eur`, `spot_margin_pct`, `spot_arbitrage_delta_eur`, `spot_semaphore`, `spot_recommended_rate_eur`, `spot_is_simulated`, `spot_benchmark_updated_at`).
- **`apps/api/src/domains/spot-market/spot-market.types.ts`**:
  - Exported `SpotBenchmarkResolution`, `RateComparisonSemaphore`, `SpotRateBenchmarkRow`, `ProviderRateQueryOptions`, `ProviderBenchmarkResponse`, and `SpotRateIntelligence`.
- **`apps/api/src/domains/spot-market/spot-market.repository.ts`**:
  - Implemented `saveBenchmark` with parameterized insert ($1–$24) returning `SpotRateBenchmarkRow`.
  - Implemented `findLatestBenchmark` with tenant-isolated parameterized lookup ordered by `cached_at DESC`.
  - Implemented `listBenchmarkHistory` with tenant-isolated parameterized lookup.

### Task 84-01-02: European Pricing Model & Haversine Distance Engine (D-02, D-13, D-15)
- **`apps/api/src/domains/spot-market/simulation/pricing-model.ts`**:
  - Haversine great-circle calculation scaled by European highway geometry winding factor **1.28x** (`calculateRoadDistanceKm`).
  - Munich to Paris distance verifies ~875 km (±15 km).
  - Geographic centroid coordinates for major European freight regions and capitals (DE, FR, PL, NL, BE, IT, ES, AT, CZ, HU, SI, HR, RO, BG).
  - Deterministic corridor hash variance `[-volatilityPct, +volatilityPct]` ensuring identical rates per corridor across calls without random jitter.
  - European distance tariff curve bands: Short-haul (< 250 km) €1.85/km, Medium-haul (250–750 km) €1.60/km, Long-haul (> 750 km) €1.42/km, with slider override support.
  - Equipment multipliers: Curtainsider (1.00), Box (1.05), Mega (1.08), ADR (1.15), Reefer (1.25), and compounding support (Reefer + ADR = 1.4375).
  - `simulatePricing(options)` returns deterministic `minEur`, `avgEur`, `maxEur`, and `ratePerKmEur`.

### Task 84-01-03: Provider Adapter Rate Benchmark Extensions (D-02, D-04, D-14)
- **`apps/api/src/domains/spot-market/adapters/spot-provider.adapter.ts`**:
  - Extended `ISpotProviderAdapter` with `fetchRateBenchmark`.
- **`apps/api/src/domains/spot-market/adapters/timocom.adapter.ts`**:
  - Implemented `fetchRateBenchmark` with 0.98x liquidity bias in mock mode, and live/sandbox Freight Price Insights API query with 3,500ms timeout.
- **`apps/api/src/domains/spot-market/adapters/transporeon.adapter.ts`**:
  - Implemented `fetchRateBenchmark` with 1.02x shipper network premium bias in mock mode, and live/sandbox OAuth2 token exchange & Ticontract benchmark query with 3,500ms timeout.

### Task 84-01-04: Core Rate Intelligence Service Orchestration (D-01 through D-12)
- **`apps/api/src/domains/spot-market/rate-intelligence.service.ts`**:
  - Hierarchical corridor key resolution: Level 1 `exact_postal` (`DE-80331:FR-75002`), Level 2 `postal_region` (`DE-80:FR-75`), Level 3 `country` (`DE:FR`).
  - Strict directional corridor ordering: A -> B only (D-03).
  - Multi-tenant Redis caching with 14,400s (4-hour) TTL, memory fallback, and force-refresh bypass (`force: true`).
  - Parallel multi-exchange querying via `Promise.allSettled`, combining min/avg/max spreads and failing open when a single provider experiences an outage.
  - Graceful stale fallback (D-12) querying PostgreSQL `spot_rate_benchmarks` when external exchanges are unreachable.
  - Dual delta calculations: Spot Margin vs Shipper Revenue (`spotMarginEur`, `spotMarginPct`) and Carrier Cost Arbitrage (`arbitrageDeltaEur`) normalized with base rate + BAF + accessorials (D-05, D-07).
  - Three-tier status semaphore (`favorable`, `neutral`, `unfavorable`) (D-06).
  - Target posting rate (`recommendedPostRateEur`) and margin ceiling buy cap (`maxTenderCapEur`, `ceilingBreached`) (D-08).
  - `getRateIntelligenceForLoad` extracting load coordinates, agreed revenue, and carrier quotes, updating load props with rate intelligence summary fields.

### Task 84-01-05: Comprehensive Unit & Integration Test Suite
- **`apps/api/src/domains/spot-market/rate-intelligence.service.test.ts`**:
  - Implemented 14 test cases covering all 13 core validation scenarios from 84-RESEARCH.md plus load props integration:
    1. Distance & Winding Factor Verification (Munich to Paris ~875 km ±15 km).
    2. Distance Band Tariffs & slider override.
    3. Equipment Multipliers & compounding (Reefer + ADR = 1.4375).
    4. Hierarchical Corridor Matching (exact -> region -> country).
    5. Strict Corridor Directionality (DE->FR != FR->DE).
    6. Parallel Multi-Exchange Aggregation (Timocom + Transporeon).
    7. Partial Provider Fail-Open (one provider 429/500 does not fail request).
    8. Dual Delta & Normalized Arbitrage (Revenue €1,500, Spot €1,200 = 20% margin; internal €1,400 all-in = +€200 arbitrage).
    9. Three-Tier Semaphore Rules (favorable, neutral, unfavorable).
    10. Target Posting Rate & Margin Ceiling Cap (€1,500 with 15% threshold = €1,275 cap).
    11. 4-Hour Caching & Force Refresh.
    12. Multi-Tenant Isolation (Company A vs Company B).
    13. Graceful Stale Fallback on Provider Failure (retrieving PostgreSQL historical snapshot tagged `is_stale: true`).
    14. Load Record Integration & Props Updates (`getRateIntelligenceForLoad`).

---

## Verification Matrix

| Requirement / Decision | Feature | File | Test Case | Status |
|------------------------|---------|------|-----------|--------|
| **D-15** | Road Winding Factor (1.28x) | `pricing-model.ts` | Test 1 | Verified |
| **D-13** | Distance Tariff Bands & Overrides | `pricing-model.ts` | Test 2 | Verified |
| **D-02** | Compounding Equipment Multipliers | `pricing-model.ts` | Test 3 | Verified |
| **D-01** | Hierarchical Matching Fallback | `rate-intelligence.service.ts` | Test 4 | Verified |
| **D-03** | Strict Directionality | `rate-intelligence.service.ts` | Test 5 | Verified |
| **D-04** | Parallel Aggregation & Fail-Open | `rate-intelligence.service.ts` | Tests 6 & 7 | Verified |
| **D-05, D-07** | Dual Deltas & All-In Normalization | `rate-intelligence.service.ts` | Test 8 | Verified |
| **D-06** | Three-Tier Semaphore | `rate-intelligence.service.ts` | Test 9 | Verified |
| **D-08** | Margin Ceiling Cap & Target Rate | `rate-intelligence.service.ts` | Test 10 | Verified |
| **D-09, D-10** | 4-Hour Cache & Dual Storage | `rate-intelligence.service.ts` | Test 11 | Verified |
| **D-11** | Multi-Tenant Isolation | `rate-intelligence.service.ts` | Test 12 | Verified |
| **D-12** | Graceful Stale Fallback on Outage | `rate-intelligence.service.ts` | Test 13 | Verified |
| **SPOT-02** | Load Record Props Integration | `rate-intelligence.service.ts` | Test 14 | Verified |

---

## Next Steps
Proceed with Plan 84-02:
- REST Endpoints mounting `/api/v1/spot-market/rate-intelligence` (GET `/corridor`, GET `/loads/:loadId`, POST `/loads/:loadId/refresh`, GET `/history`).
- Frontend client fetchers and React Query hooks (`useRateIntelligence`).
- Simulation defaults sliders in `SpotExchangeModal.tsx`.
- Control Tower drawer and popover `RateIntelligenceCard.tsx` integration.
