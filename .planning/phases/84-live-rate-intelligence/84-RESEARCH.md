# Phase 84: Live Rate Intelligence - Research & Technical Architecture

**Phase Status:** Ready for Planning  
**Requirement Addressed:** SPOT-02  
**Date:** 2026-09-28  

---

## 1. Executive Summary

Phase 84 implements **Live Rate Intelligence** (SPOT-02), extending Vectra's spot market domain (`apps/api/src/domains/spot-market/`) to query external freight exchanges (Timocom Freight Price Insights, Transporeon Rate Benchmark / Market Insights) or a deterministic simulation engine. It provides:
1. **Hierarchical corridor rate benchmarking** (exact 5-digit postal code -> 2-digit postal region -> country level).
2. **Multi-exchange parallel aggregation** across active providers with market spread metrics (min, avg, max, rate/km).
3. **Dual delta comparison metrics** computing both potential spot margin against shipper agreed revenue and carrier cost arbitrage against internal contracted quotes.
4. **Three-tier operational semaphore** (`favorable`, `neutral`, `unfavorable`) with all-in cost normalization (fuel surcharge BAF and accessorials included).
5. **Target posting rates and margin ceiling caps** preventing unviable tenders from reaching external exchanges.
6. **Dual-layer caching** (Redis sub-millisecond retrieval with 4-hour TTL and PostgreSQL `spot_rate_benchmarks` audit/snapshot table) with graceful stale fallback.
7. **Distance + equipment pricing simulation model** with a European road winding factor (1.28x) and dual-slider calibration (workspace default in provider settings + interactive tester in Control Tower drawer).

This service is the foundational rate-intelligence layer for automated waterfall tendering auto-publishing (Phase 85) and Control Tower live market rate overlays (Phase 86).

---

## 2. Decision Traceability Matrix (D-01 through D-16)

| Decision ID | Description | Architectural Implementation |
|---|---|---|
| **D-01** | Hierarchical corridor matching | `RateIntelligenceService.resolveCorridorHierarchy()` checks exact postal code (`DE-80331 -> FR-75002`), 2-digit postal region (`DE-80 -> FR-75`), and country (`DE -> FR`). Annotates resolution as `'exact_postal'`, `'postal_region'`, or `'country'`. |
| **D-02** | Equipment-specific calibrated lookup | Direct query for exact equipment (`curtainsider`, `box`, `reefer`, `mega`, `adr`). Calibrated multipliers applied to dry-van baseline if sparse (Reefer +25%, ADR +15%, Mega +8%, Box +5%). Multipliers compound if multi-trait (e.g. Reefer + ADR = 1.4375). |
| **D-03** | Strict directional corridors | Corridor keys are strictly ordered `Origin -> Destination` (`A -> B`). Never bidirectional averaging; reflects European trade flow headhaul/backhaul imbalances. |
| **D-04** | Multi-exchange parallel aggregation | `Promise.allSettled` queries active, enabled providers concurrently. Combines min, avg, max, and returns provider-specific breakdown. Partial provider failures fail open. |
| **D-05** | Dual delta comparison metrics | Calculates: (1) `spotMarginEur` and `spotMarginPct = ((Revenue - SpotRate) / Revenue) * 100`, and (2) `arbitrageDeltaEur = LowestInternalQuote - SpotRate` (positive = spot cheaper than internal fleet). |
| **D-06** | Three-tier status semaphore | Rates tagged `'favorable'` (margin > 15% or arbitrage > €100), `'neutral'` (margin 10–15% or close to internal quotes), or `'unfavorable'` (margin < 10% or spot more expensive than internal quote). |
| **D-07** | All-in normalized comparison | Normalizes internal carrier quote by summing base rate + fuel surcharge (BAF) + known accessorials before comparing against exchange spot rates. |
| **D-08** | Target posting rate & margin ceiling | Output includes `recommendedPostRateEur` (market average) and `maxTenderCapEur = ShipperRevenue * (1 - MinMarginThresholdPct / 100)`. Warns when market rate exceeds margin ceiling. |
| **D-09** | 4-hour cache duration with force refresh | Redis key TTL set to `14400` seconds (4 hours). Accepts `?force=true` parameter or dedicated POST refresh endpoint to bypass cache and query live providers. |
| **D-10** | Redis + PostgreSQL dual storage | Redis key: `spot_rate:<companyId>:<corridorKey>:<equipment>:<provider>` for sub-millisecond lookups. PostgreSQL table `spot_rate_benchmarks` stores persistent snapshot rows for audit trails and lane history. |
| **D-11** | Tenant-isolated cache | Strict partitioning by `company_id` in both Redis key namespace and PostgreSQL queries. |
| **D-12** | Graceful stale fallback | When external provider calls fail or timeout on an expired cache, queries PostgreSQL for the most recent historical benchmark, annotating with `is_stale: true`, `cached_at`, and `stale_reason`. |
| **D-13** | Distance + equipment pricing model | European freight tariff curve (€1.40–€1.80/km baseline across short/medium/long distance bands), equipment multipliers, and deterministic corridor-hash variance (±5%). |
| **D-14** | Seamless simulation with 'Simulated' badge | Workspaces without configured credentials or in `mock` mode receive deterministic simulated rates annotated with `is_simulated: true` and dispatcher guide badge. |
| **D-15** | Haversine distance with 1.28x road winding factor | Great-circle distance scaled by `1.28` European highway geometry winding factor. Fallback to European freight hubs / postal centroids if coordinates absent. |
| **D-16** | Dual slider placement | Simulation base rate and volatility sliders configured in Spot Market settings (`settings_json`), with interactive sensitivity sliders in the Control Tower rate drawer. |

---

## 3. Existing Codebase Analysis & Integration Points

### 3.1 Spot Market Domain (`apps/api/src/domains/spot-market/`)
- **`spot-provider.adapter.ts`**: Currently defines `ISpotProviderAdapter` with `validateCredentials`, `maskCredentials`, and `testConnection`.
  - **Required Enhancement**: Extend with `fetchRateBenchmark(credentials, environment, options): Promise<ProviderBenchmarkResponse>`.
- **`timocom.adapter.ts`**: Connects to Timocom Smart Logistics API. Currently handles auth handshakes and credential masking.
  - **Required Enhancement**: Add `fetchRateBenchmark` supporting Timocom Freight Price Insights API integration in `sandbox`/`production`, and calibrated deterministic simulation with -2% marketplace liquidity bias in `mock` mode.
- **`transporeon.adapter.ts`**: Connects to Transporeon IDP / Ticontract.
  - **Required Enhancement**: Add `fetchRateBenchmark` supporting Transporeon Rate Benchmark / Market Insights API in `sandbox`/`production`, and calibrated deterministic simulation with +2% premium bias in `mock` mode.
- **`spot-market.repository.ts`**: Manages `spot_market_configs`.
  - **Required Enhancement**: Add repository methods for PostgreSQL table `spot_rate_benchmarks` (`saveBenchmark`, `findLatestBenchmark`, `listHistory`).
- **`spot-market.service.ts`**: Manages configs and health check tests.
  - **Required Integration**: Integrates alongside the new `RateIntelligenceService`.

### 3.2 Tendering Domain (`apps/api/src/domains/tendering/`)
- **`margin.service.ts`**: Contains `calculateMargin(revenueEur, costEur)` returning `{ netMarginEur, marginPct }`, and `evaluateLoadMargin` using standard 15% threshold.
  - **Required Integration**: `RateIntelligenceService` imports `marginService.calculateMargin` to ensure mathematical consistency across internal and spot margin calculations.
- **`carrier-ranking.service.ts` & `tendering.repository.ts`**:
  - `tenderingRepository.findEligibleCarriers(companyId, filter)` retrieves candidate carrier quotes for a given load corridor.
  - Used by `RateIntelligenceService` to determine `lowestInternalQuoteEur` with all-in cost normalization (base rate + BAF + accessorials).

### 3.3 Records Domain (`apps/api/src/domains/records/`)
- **`recordsRepository.findRecord(loadId, companyId)`** and **`recordsRepository.updateRecord`**:
  - Loads are stored as `collection_records` rows where `props` contains origin, destination, postal codes, equipment, ADR flags, agreed revenue, and carrier costs.
  - `RateIntelligenceService.getRateIntelligenceForLoad(companyId, loadId)` inspects load props, computes spot intelligence, and updates `props` with `spot_rate_intelligence` snapshot.

### 3.4 Redis Infrastructure (`apps/api/src/core/db/redis.ts`)
- Exports standard `redisClient`.
- In test environments or when Redis is disconnected, the service falls back to an in-memory `Map<string, CacheEntry>` following the pattern established in `carrier-ranking.service.ts`.

---

## 4. Architectural Design & Core Algorithms

```mermaid
flowchart TD
    subgraph Request["Request Entry"]
        R1["GET /rate-intelligence/loads/:loadId"]
        R2["GET /rate-intelligence/corridor?..."]
    end

    subgraph Service["RateIntelligenceService"]
        Extract["Extract Corridor & Normalize Stop Details\n(Origin, Destination, Equipment, Revenue, Quotes)"]
        CacheCheck{"Redis Cache Hit?\n(TTL = 4 hrs, !force)"}
        ParallelQuery["Parallel Provider Query\nPromise.allSettled(Timocom, Transporeon)"]
        StaleCheck{"Providers Failed?\nCheck PostgreSQL Snapshot"}
        SimEngine["Deterministic Simulation Engine\n(Haversine * 1.28, Tariff Curve, Hash Variance)"]
        DualDelta["Calculate Dual Deltas\n(Spot Margin vs Revenue, Arbitrage vs Internal)"]
        Semaphore["Evaluate Semaphore\n(favorable / neutral / unfavorable)"]
        PostingCap["Compute Posting Rate & Margin Ceiling Cap\n(Avg Market Rate & Max Cap)"]
        DualStore["Dual Storage\n(Redis 4h TTL + Postgres spot_rate_benchmarks)"]
    end

    subgraph Output["Output Response"]
        Resp["SpotRateIntelligence Response\n(corridor, benchmark, comparison, metadata)"]
    end

    R1 --> Extract
    R2 --> Extract
    Extract --> CacheCheck
    CacheCheck -- Yes --> DualDelta
    CacheCheck -- No / force=true --> ParallelQuery
    ParallelQuery -- Success --> DualStore
    ParallelQuery -- Failure --> StaleCheck
    StaleCheck -- Benchmark Found --> DualDelta
    StaleCheck -- No Benchmark --> SimEngine
    SimEngine --> DualStore
    DualStore --> DualDelta
    DualDelta --> Semaphore
    Semaphore --> PostingCap
    PostingCap --> Resp
```

### 4.1 Hierarchical Corridor Matching (D-01)
To handle sparse benchmark data, route resolution occurs in three hierarchical stages:
1. **Level 1 (`exact_postal`):** `${originCountry}-${originPostal}:${destCountry}-${destPostal}` (e.g. `DE-80331:FR-75002`).
2. **Level 2 (`postal_region`):** `${originCountry}-${originPostal.slice(0,2)}:${destCountry}-${destPostal.slice(0,2)}` (e.g. `DE-80:FR-75`).
3. **Level 3 (`country`):** `${originCountry}:${destCountry}` (e.g. `DE:FR`).

```ts
export function resolveCorridorKey(
  origin: { country: string; postalCode?: string },
  destination: { country: string; postalCode?: string },
  level: 'exact_postal' | 'postal_region' | 'country'
): string {
  const oCountry = origin.country.toUpperCase().trim();
  const dCountry = destination.country.toUpperCase().trim();

  if (level === 'country' || !origin.postalCode || !destination.postalCode) {
    return `${oCountry}:${dCountry}`;
  }

  const oClean = origin.postalCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const dClean = destination.postalCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

  if (level === 'postal_region') {
    return `${oCountry}-${oClean.slice(0, 2)}:${dCountry}-${dClean.slice(0, 2)}`;
  }

  return `${oCountry}-${oClean}:${dCountry}-${dClean}`;
}
```

### 4.2 Distance Calculation & Highway Winding Factor (D-15)
Great-circle distance calculated via Haversine, scaled by the European highway geometry winding factor **1.28x**:

$$\text{Road Distance (km)} = \text{Haversine}(lat_1, lon_1, lat_2, lon_2) \times 1.28$$

If coordinates are missing, fallback order:
1. Lookup city/postal in European Freight Gazetteer (`apps/api/src/domains/ltl/gazetteer.ts`).
2. Country centroid dictionary for major European freight corridors.
3. Fallback default lane distance based on origin-destination country pairs (e.g., DE-FR = 820 km, DE-PL = 650 km, default min = 450 km).

### 4.3 European Tariff Curve & Equipment Pricing Model (D-02, D-13)
Freight cost per kilometer follows European transport economics (fixed depot loading costs amortized over longer distances):

| Distance Band | Baseline Rate (€/km) | Rationale |
|---|---|---|
| **Short-haul (< 250 km)** | €1.85 / km | Fixed pickup/delivery turnarounds, terminal congestion |
| **Medium-haul (250 – 750 km)** | €1.60 / km | Standard European inter-regional FTL corridor |
| **Long-haul (> 750 km)** | €1.42 / km | High highway efficiency, long continuous cruise |

**Equipment Multipliers (D-02):**
- Standard Curtainsider / Tautliner / Dry Van: `1.00`
- Box: `1.05` (+5%)
- Mega Trailer: `1.08` (+8%)
- ADR Dangerous Goods: `1.15` (+15%)
- Temperature-Controlled Reefer: `1.25` (+25%)
- Compound equipment (e.g. Reefer + ADR): Multipliers multiply ($1.25 \times 1.15 = 1.4375$).

**Deterministic Corridor Hash Variance (D-13):**
To ensure stable benchmarks without artificial random jitter across requests for the same route:
```ts
function deterministicVariance(corridorKey: string, volatilityPct = 0.05): number {
  let hash = 0;
  for (let i = 0; i < corridorKey.length; i++) {
    hash = (hash << 5) - hash + corridorKey.charCodeAt(i);
    hash |= 0;
  }
  // Maps hash to [-volatilityPct, +volatilityPct]
  const normalized = ((Math.abs(hash) % 1000) / 1000) * 2 - 1;
  return normalized * volatilityPct;
}
```

### 4.4 All-In Cost Normalization & Dual Delta Calculations (D-05, D-07)
Internal carrier quotes must be normalized to all-in costs before comparing against spot exchange benchmarks:

$$\text{Internal All-In Quote} = \text{Base Carrier Rate} + \text{BAF (Fuel)} + \text{Accessorials}$$

1. **Spot Margin vs Shipper Agreed Revenue:**
   $$\text{Spot Margin (€)} = \text{Shipper Revenue} - \text{Spot Market Rate}$$
   $$\text{Spot Margin (\%)} = \frac{\text{Shipper Revenue} - \text{Spot Market Rate}}{\text{Shipper Revenue}} \times 100$$
2. **Carrier Cost Arbitrage Delta:**
   $$\text{Arbitrage Delta (€)} = \text{Internal All-In Quote} - \text{Spot Market Rate}$$
   - **Positive ($\Delta > 0$):** Spot market is cheaper than internal contracted carrier.
   - **Negative ($\Delta < 0$):** Internal contracted carrier is cheaper than spot market.

### 4.5 Three-Tier Status Semaphore (D-06)
- **`favorable` (Green):**
  - $\text{Spot Margin} \ge 15.0\%$ **AND** (Arbitrage is undefined OR $\text{Arbitrage Delta} \ge -\text{€}20.00$), OR
  - $\text{Arbitrage Delta} \ge +\text{€}100.00$ with $\text{Spot Margin} \ge 10.0\%$.
- **`neutral` (Yellow):**
  - $10.0\% \le \text{Spot Margin} < 15.0\%$, OR
  - $|\text{Arbitrage Delta}| \le \text{€}50.00$ with $\text{Spot Margin} \ge 10.0\%$.
- **`unfavorable` (Red):**
  - $\text{Spot Margin} < 10.0\%$, OR
  - $\text{Arbitrage Delta} < -\text{€}50.00$ (Spot rate significantly exceeds internal quote).

### 4.6 Target Posting Rate & Margin Ceiling Cap (D-08)
To prevent publishing tenders in Phase 85 that breach company profitability rules:
- **Recommended Post Rate:** `benchmark.avgEur` (or calibrated to 98% of average for price discovery).
- **Margin Ceiling Cap:**
  $$\text{Max Tender Cap (€)} = \text{Shipper Revenue} \times \left(1 - \frac{\text{Min Margin Threshold}}{100}\right)$$
  - Example: Revenue €1,500.00, Threshold 15% $\implies$ Cap is €1,275.00.
  - If spot average (€1,350.00) exceeds cap, the comparison flags a ceiling violation warning.

---

## 5. Database Schema & Migration Specification

### Migration: `database/migrations/084_spot_rate_benchmarks.sql`

```sql
-- Migration: Phase 84 Live Rate Intelligence Dual Storage
-- Creates spot_rate_benchmarks table for rate intelligence caching, audit trails, and lane trend analytics.
-- Apply after 083. Additive and idempotent.

CREATE TABLE IF NOT EXISTS spot_rate_benchmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  load_id UUID,
  provider TEXT NOT NULL CHECK (provider IN ('timocom', 'transporeon', 'aggregated', 'simulated')),
  corridor_key TEXT NOT NULL,
  origin_country VARCHAR(10) NOT NULL,
  origin_postal TEXT,
  origin_city TEXT,
  destination_country VARCHAR(10) NOT NULL,
  destination_postal TEXT,
  destination_city TEXT,
  equipment_type TEXT NOT NULL DEFAULT 'curtainsider',
  distance_km NUMERIC(10, 2) NOT NULL,
  min_eur NUMERIC(10, 2) NOT NULL,
  avg_eur NUMERIC(10, 2) NOT NULL,
  max_eur NUMERIC(10, 2) NOT NULL,
  rate_per_km_eur NUMERIC(6, 4) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  sample_count INTEGER DEFAULT 1,
  confidence_score NUMERIC(3, 2) DEFAULT 1.00,
  resolution TEXT NOT NULL CHECK (resolution IN ('exact_postal', 'postal_region', 'country')),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  raw_payload JSONB DEFAULT '{}'::jsonb,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Compound lookup index for sub-millisecond retrieval by tenant, corridor, and equipment
CREATE INDEX IF NOT EXISTS idx_spot_benchmarks_lookup 
  ON spot_rate_benchmarks (company_id, corridor_key, equipment_type, provider);

CREATE INDEX IF NOT EXISTS idx_spot_benchmarks_company_load 
  ON spot_rate_benchmarks (company_id, load_id);

CREATE INDEX IF NOT EXISTS idx_spot_benchmarks_expires 
  ON spot_rate_benchmarks (expires_at);

-- Extend Loads collection schema with rate intelligence summary attributes
CREATE OR REPLACE FUNCTION spot_rate_intelligence_schema_additions(collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE lower(collection_name)
    WHEN 'loads' THEN '[
      {"id":"spot_rate_avg_eur","name":"Spot Benchmark Avg (€)","type":"number"},
      {"id":"spot_margin_pct","name":"Spot Margin (%)","type":"number"},
      {"id":"spot_arbitrage_delta_eur","name":"Carrier Arbitrage (€)","type":"number"},
      {"id":"spot_semaphore","name":"Spot Status","type":"select","options":["favorable","neutral","unfavorable"]},
      {"id":"spot_recommended_rate_eur","name":"Recommended Post Rate (€)","type":"number"},
      {"id":"spot_is_simulated","name":"Spot Simulated","type":"checkbox"},
      {"id":"spot_benchmark_updated_at","name":"Spot Updated At","type":"date"}
    ]'::jsonb
    ELSE '[]'::jsonb END;
$$;

CREATE OR REPLACE FUNCTION merge_spot_rate_schema(existing_schema JSONB, collection_name TEXT)
RETURNS JSONB LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  new_fields JSONB;
  elem JSONB;
  res JSONB := COALESCE(existing_schema, '[]'::jsonb);
BEGIN
  new_fields := spot_rate_intelligence_schema_additions(collection_name);
  FOR elem IN SELECT * FROM jsonb_array_elements(new_fields)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(res) x WHERE x->>'id' = elem->>'id'
    ) THEN
      res := res || jsonb_build_array(elem);
    END IF;
  END LOOP;
  RETURN res;
END;
$$;

UPDATE data_collections
SET schema = merge_spot_rate_schema(schema, name),
    updated_at = NOW()
WHERE lower(name) = 'loads';
```

---

## 6. TypeScript Types & API Contracts

### 6.1 Domain Types (`apps/api/src/domains/spot-market/spot-market.types.ts`)

```ts
export type SpotBenchmarkResolution = 'exact_postal' | 'postal_region' | 'country';
export type RateComparisonSemaphore = 'favorable' | 'neutral' | 'unfavorable';

export interface SpotRateBenchmarkRow {
  id: string;
  company_id: string;
  load_id?: string | null;
  provider: string;
  corridor_key: string;
  origin_country: string;
  origin_postal?: string | null;
  origin_city?: string | null;
  destination_country: string;
  destination_postal?: string | null;
  destination_city?: string | null;
  equipment_type: string;
  distance_km: number;
  min_eur: number;
  avg_eur: number;
  max_eur: number;
  rate_per_km_eur: number;
  currency: 'EUR';
  sample_count: number;
  confidence_score: number;
  resolution: SpotBenchmarkResolution;
  is_simulated: boolean;
  raw_payload: Record<string, unknown>;
  cached_at: Date;
  expires_at: Date;
  created_at: Date;
}

export interface SpotRateIntelligence {
  corridor: {
    origin: {
      country: string;
      postalCode?: string;
      city?: string;
    };
    destination: {
      country: string;
      postalCode?: string;
      city?: string;
    };
    corridorKey: string;
    distanceKm: number;
    equipmentType: string;
    resolution: SpotBenchmarkResolution;
  };
  benchmark: {
    minEur: number;
    avgEur: number;
    maxEur: number;
    ratePerKmEur: number;
    currency: 'EUR';
    sampleCount: number;
    confidence: number;
    providers: Array<{
      provider: string;
      minEur: number;
      avgEur: number;
      maxEur: number;
      ratePerKmEur: number;
      sampleCount?: number;
      isSimulated: boolean;
    }>;
  };
  comparison: {
    shipperRevenueEur: number;
    spotMarginEur: number;
    spotMarginPct: number;
    lowestInternalQuoteEur?: number;
    arbitrageDeltaEur?: number;
    semaphore: RateComparisonSemaphore;
    recommendedPostRateEur: number;
    maxTenderCapEur: number;
    ceilingBreached: boolean;
  };
  metadata: {
    isSimulated: boolean;
    isStale: boolean;
    staleReason?: string;
    cachedAt: string;
    expiresAt: string;
    simulationNotice?: string;
  };
}
```

---

## 7. REST Endpoints Specification

All endpoints mount under `/api/v1/spot-market/rate-intelligence` and require standard bearer token authentication (`authenticateToken`).

### 1. `GET /api/v1/spot-market/rate-intelligence/corridor`
Ad-hoc or pre-planning benchmark lookup for arbitrary corridor parameters.
- **Query Parameters:**
  - `originCountry` (string, 2 chars, e.g. `DE`)
  - `originPostal` (string, e.g. `80331`)
  - `originCity` (string, optional)
  - `destCountry` (string, 2 chars, e.g. `FR`)
  - `destPostal` (string, e.g. `75002`)
  - `destCity` (string, optional)
  - `equipmentType` (string, default `curtainsider`)
  - `adrRequired` (boolean, optional)
  - `shipperRevenue` (number, optional)
  - `internalQuote` (number, optional)
  - `force` (boolean, optional default `false`)
  - `baseRatePerKm` (number, optional slider override)
  - `volatilityPct` (number, optional slider override)
- **Response `200 OK`:** `{ intelligence: SpotRateIntelligence }`

### 2. `GET /api/v1/spot-market/rate-intelligence/loads/:loadId`
Direct rate intelligence evaluation for an existing load in the system.
- Reads load coordinates, postal codes, equipment, ADR flags, shipper revenue, and carrier costs.
- Queries `tenderingRepository` / `carrierRankingService` for internal carrier quotes.
- Updates load record props with benchmark summary for Control Tower consumption.
- Accepts `?force=true` and interactive slider params (`baseRatePerKm`, `volatilityPct`).
- **Response `200 OK`:** `{ intelligence: SpotRateIntelligence }`

### 3. `POST /api/v1/spot-market/rate-intelligence/loads/:loadId/refresh`
Forces an immediate cache bypass and provider re-query for a specific load.
- Equivalent to `GET ...?force=true`, but provides semantic REST mutation semantics for frontend action buttons.
- **Response `200 OK`:** `{ intelligence: SpotRateIntelligence }`

### 4. `GET /api/v1/spot-market/rate-intelligence/history`
Retrieves historical snapshots from `spot_rate_benchmarks` for lane volatility trend charts.
- **Query Parameters:** `corridorKey`, `equipmentType`, `limit` (default 50)
- **Response `200 OK`:** `{ history: SpotRateBenchmarkRow[] }`

---

## 8. Frontend Integration Architecture

### 8.1 Spot Market Settings Drawer (`SpotExchangeModal.tsx`) (D-13, D-16)
In `apps/workspaces/src/components/integrations/SpotExchangeModal.tsx`:
- Add a new "Rate Simulation Defaults" configuration card/section.
- **Base Rate Slider:** Range `€1.20` to `€2.50 / km` (step `0.05`, default `€1.60`).
- **Variance Slider:** Range `±2%` to `±15%` (step `1%`, default `±5%`).
- Saved inside provider configuration `settings_json: { simulation: { baseRatePerKm, volatilityPct } }`.

### 8.2 Control Tower Rate Intelligence Drawer & Popover (D-14, D-16)
- **Interactive Rate Popover / Card Component:** Embedded in `TenderDetailDrawer.tsx` (and load cards in Phase 86).
- Displays:
  - **Status Semaphore Badge:** `Favorable` (Green), `Neutral` (Yellow), `Unfavorable` (Red) with tooltip explanation.
  - **Spot Market Spread:** Min / Avg / Max (€ and €/km).
  - **Dual Delta Breakdown:** Spot Margin (€ and %) vs Shipper Revenue; Arbitrage Delta (€) vs Lowest Internal Carrier Quote.
  - **Posting Cap Indicator:** Target posting rate (€) vs Margin Ceiling Cap (€) with warning if breached.
  - **'Simulated' Badge:** Prominently badges simulated rates when exchanges are in mock/unconfigured mode with a 1-click shortcut to exchange settings.
  - **Interactive Sensitivity Slider:** Inline slider allowing dispatchers to adjust base rate/km on the fly to test price sensitivity before tendering.

---

## 9. Downstream Coupling & Future Phase Readiness

- **Phase 85 (Automated Waterfall Cascade to Spot Market - SPOT-03):**
  - When internal carrier waterfall exhausts (`WaterfallTenderingService`), it will import `RateIntelligenceService.getRateIntelligenceForLoad(companyId, loadId)`.
  - Auto-publish workflow checks:
    1. Is `semaphore !== 'unfavorable'` and `ceilingBreached === false`?
    2. If viable, publish to exchange at `recommendedPostRateEur` capped at `maxTenderCapEur`.
- **Phase 86 (Control Tower UI Extension & Spot Market Lane - SPOT-04):**
  - The Control Tower Kanban board will read `spot_rate_avg_eur`, `spot_margin_pct`, `spot_semaphore`, and `spot_is_simulated` from load props directly without requiring separate queries per card.

---

## 10. Validation Architecture & Testing Strategy

```mermaid
flowchart LR
    subgraph UnitTests["Unit Tests (Fast, In-Memory)"]
        UT1["Haversine & 1.28 Winding"]
        UT2["Tariff Curve Bands"]
        UT3["Equipment Multipliers"]
        UT4["Corridor Hash Variance"]
        UT5["Dual Deltas & Semaphore"]
        UT6["Ceiling Cap Calculation"]
    end

    subgraph ServiceTests["Service & Integration Tests"]
        ST1["Hierarchical Fallback (Exact -> Region -> Country)"]
        ST2["Parallel Aggregation (Promise.allSettled)"]
        ST3["Dual Caching (Redis 4h TTL + Postgres Mock)"]
        ST4["Graceful Stale Fallback on 503"]
        ST5["Tenant Isolation (Multi-tenant)"]
    end

    subgraph ControllerTests["API & Route Tests"]
        CT1["GET /corridor"]
        CT2["GET /loads/:loadId"]
        CT3["POST /loads/:loadId/refresh"]
    end

    UnitTests --> ServiceTests --> ControllerTests
```

### 10.1 Test Execution Harness
In accordance with Vectra's testing framework:
```bash
node --require ts-node/register --test src/domains/spot-market/rate-intelligence.service.test.ts
```
The test suite runs with Node's native test runner (`node:test`) and strict assertions (`node:assert/strict`), mocking PostgreSQL via `mockRepo` and Redis via the memory cache fallback pattern.

### 10.2 Mandatory Test Cases

1. **Distance & Winding Factor Verification (D-15):**
   - Munich (lat: 48.137, lng: 11.576) to Paris (lat: 48.868, lng: 2.342).
   - Haversine great circle $\approx 684\text{ km}$.
   - Road distance with 1.28 winding factor $\approx 875\text{ km} \pm 10\text{ km}$.
2. **Pricing Model & Distance Bands (D-13):**
   - Short distance (150 km) yields base rate around €1.85/km.
   - Long distance (1,000 km) yields base rate around €1.42/km.
3. **Equipment Multipliers & Compounding (D-02):**
   - Curtainsider: baseline ($1.0$).
   - Reefer: baseline $\times 1.25$.
   - ADR: baseline $\times 1.15$.
   - Reefer + ADR: baseline $\times (1.25 \times 1.15) = 1.4375$.
4. **Hierarchical Matching Resolution (D-01):**
   - Level 1 match returns `resolution: 'exact_postal'`.
   - When exact postal data unavailable, falls back to `resolution: 'postal_region'` (`DE-80:FR-75`).
   - When region unavailable, falls back to `resolution: 'country'` (`DE:FR`).
5. **Strict Directionality (D-03):**
   - Route `DE -> FR` and route `FR -> DE` yield independent directional corridor keys.
6. **Parallel Provider Aggregation (D-04):**
   - Timocom (avg €1,200) + Transporeon (avg €1,300) returns combined avg €1,250 with min €1,200 and max €1,300.
   - One provider throws network error: service succeeds open with available provider.
7. **Dual Margin Delta & Arbitrage (D-05, D-07):**
   - Shipper Revenue = €1,500, Spot Rate = €1,200 $\implies$ Spot Margin = €300 (20.0%).
   - Internal quote = €1,400 (base €1,300 + BAF €70 + accessorials €30) $\implies$ Arbitrage = +€200 (Spot is €200 cheaper).
8. **Semaphore Classification Rules (D-06):**
   - High margin (20%) + positive arbitrage $\implies$ `'favorable'`.
   - Moderate margin (12%) $\implies$ `'neutral'`.
   - Low margin (6%) or negative arbitrage $\implies$ `'unfavorable'`.
9. **Target Posting Rate & Margin Ceiling Cap (D-08):**
   - Revenue €1,500, threshold 15% $\implies$ Cap is €1,275.
   - If spot rate is €1,350, `ceilingBreached === true`.
10. **4-Hour Caching & Force Refresh (D-09, D-10):**
    - First call fetches live and writes to Redis + Postgres.
    - Subsequent call within 4 hours returns cached response (`cachedAt` matches).
    - `force=true` bypasses cache and regenerates fresh timestamp.
11. **Tenant Isolation (D-11):**
    - Cache key for company A (`company_A:corridor`) is isolated from company B (`company_B:corridor`).
12. **Graceful Stale Fallback on Provider Failure (D-12):**
    - Mock external provider outage (503).
    - Service retrieves previous snapshot from PostgreSQL, returning `is_stale: true`.
13. **Deterministic Simulation & Badge (D-14):**
    - Provider in `mock` mode returns `is_simulated: true` with stable rates across calls.

---

## 11. Implementation Plan & File Checklist

### 11.1 Backend Deliverables
- [ ] `database/migrations/084_spot_rate_benchmarks.sql`
- [ ] `apps/api/src/domains/spot-market/spot-market.types.ts` (Extend with rate intelligence models)
- [ ] `apps/api/src/domains/spot-market/adapters/spot-provider.adapter.ts` (Add `fetchRateBenchmark`)
- [ ] `apps/api/src/domains/spot-market/adapters/timocom.adapter.ts` (Implement `fetchRateBenchmark`)
- [ ] `apps/api/src/domains/spot-market/adapters/transporeon.adapter.ts` (Implement `fetchRateBenchmark`)
- [ ] `apps/api/src/domains/spot-market/simulation/pricing-model.ts` (Haversine 1.28x, tariff curve, hash variance)
- [ ] `apps/api/src/domains/spot-market/spot-market.repository.ts` (Snapshot persistence methods)
- [ ] `apps/api/src/domains/spot-market/rate-intelligence.service.ts` (Core orchestration engine)
- [ ] `apps/api/src/domains/spot-market/dto/query-rate-intelligence.dto.ts` (Zod schemas)
- [ ] `apps/api/src/domains/spot-market/spot-market.controller.ts` (Add rate intelligence actions)
- [ ] `apps/api/src/domains/spot-market/spot-market.routes.ts` (Mount `/rate-intelligence` routes)
- [ ] `apps/api/src/domains/spot-market/rate-intelligence.service.test.ts` (Comprehensive test suite)

### 11.2 Frontend Deliverables
- [ ] `apps/workspaces/src/lib/api/spot-market.api.ts` (Add rate intelligence endpoints)
- [ ] `apps/workspaces/src/lib/hooks/useSpotMarket.ts` (Add `useRateIntelligence` hooks)
- [ ] `apps/workspaces/src/components/integrations/SpotExchangeModal.tsx` (Add simulation default sliders)
- [ ] `apps/workspaces/src/components/dispatch/control-tower/RateIntelligenceCard.tsx` (Drawer & popover rate component)
- [ ] `apps/workspaces/src/components/dispatch/control-tower/TenderDetailDrawer.tsx` (Embed rate intelligence card)

---

## RESEARCH COMPLETE
