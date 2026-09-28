# Phase 84: Live Rate Intelligence - Context

**Gathered:** 2026-09-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Build a live rate intelligence service and API for freight corridors that queries external freight exchanges (Timocom, Transporeon) or simulation engines, caches market rates in Redis and PostgreSQL, and calculates margin deltas against internal carrier quotes and shipper revenue (SPOT-02). Provides the core rate-benchmarking and pricing-ceiling foundation for automated spot tendering (Phase 85) and Control Tower UI overlays (Phase 86).

</domain>

<decisions>
## Implementation Decisions

### Route Matching & Lane Granularity
- **D-01 (Hierarchical Matching Fallback):** Corridors match exact 5-digit postal code pairs first (e.g., DE-80331 -> FR-75002); if benchmark data is sparse or unavailable, fallback to 2-digit postal regions (DE-80 -> FR-75), and finally country-to-country level.
- **D-02 (Equipment-Specific Calibrated Lookup):** Query exact equipment type (Curtainsider, Box, Reefer, Mega, ADR); if external benchmark data is sparse, apply calibrated multipliers to standard dry-van baseline (e.g. Reefer +25%, ADR +15%, Mega +8%).
- **D-03 (Strict Directional Corridors):** Benchmark rates specifically for the pickup -> delivery direction (A -> B only), reflecting European trade flow imbalances (e.g. headhaul vs backhaul).
- **D-04 (Multi-Exchange Aggregation):** When both Timocom and Transporeon are active, query both providers in parallel and present combined market spread (min, avg, max) with provider-specific breakdown.

### Margin Delta & Comparison Metrics
- **D-05 (Dual Delta Comparison):** Calculate both potential spot margin (Shipper Agreed Revenue vs Spot Rate: `((Revenue - SpotRate) / Revenue) * 100`) and carrier cost arbitrage delta (Internal Carrier Quotes vs Spot Rate: `InternalQuote - SpotRate`) to highlight whether spot is cheaper than internal contracted fleet.
- **D-06 (Three-Tier Status Semaphore):** Classify rate comparisons with an operational status:
  - `favorable` (Spot rate is significantly lower than internal carrier quote or produces healthy margin > 15%),
  - `neutral` (Spot rate is close to internal quotes, margin within 10-15%),
  - `unfavorable` (Spot rate exceeds internal quotes or erodes margin below 10%).
- **D-07 (All-In Normalized Comparison):** Normalize internal carrier costs by including fuel surcharge (BAF) and known accessorials into total cost before comparing with all-in freight exchange rates.
- **D-08 (Target Posting Rate & Margin Ceiling):** Calculate both recommended spot posting rate (market average) and maximum buy rate cap (`Shipper Revenue * (1 - Min Margin Threshold)`) to prevent posting unprofitable tenders to exchanges in Phase 85.

### Rate Caching & TTL Lifecycle
- **D-09 (4-Hour Cache Duration with Force Refresh):** Cache corridor benchmarks for 4 hours to balance API rate-limit quotas with intraday accuracy, plus provide an explicit on-demand force-refresh capability (`?force=true` or dedicated refresh endpoint).
- **D-10 (Redis + PostgreSQL Dual Storage):** Sub-millisecond retrieval from Redis (`spot_rate:<companyId>:<corridorKey>:<provider>`), with persistent snapshots in a new PostgreSQL `spot_rate_benchmarks` table for historical audit trails, lane trend analytics, and cache reconstitution.
- **D-11 (Tenant-Isolated Cache):** Scope cache strictly per company (`company_id`) to ensure tenant data boundaries and respect individualized exchange rate tiers and contract agreements.
- **D-12 (Graceful Stale Fallback):** If cache is expired (>4 hours) and external provider fetch fails (timeout, rate limit, provider 503), return the expired cached benchmark annotated with `is_stale: true` and `cached_at` timestamp rather than failing.

### Simulation & Fallback Rate Estimation
- **D-13 (Distance + Equipment Pricing Model with Customizable Slider):** Calculate route km, apply European tariff curve (€1.40–€1.80/km baseline depending on distance band), equipment multipliers, and deterministic route-hash variance (±5%). Workspaces can customize base €/km and variance via a slider in Spot Market provider settings (saved in `settings_json`), plus an interactive sensitivity slider in the UI drawer/popover.
- **D-14 (Seamless Simulation with 'Simulated' Badge):** If a tenant has not configured Timocom/Transporeon credentials or is in `mock` mode, automatically generate simulated rate intelligence annotated with `is_simulated: true` and a badge/prompt informing dispatchers that live exchange integration is available.
- **D-15 (Haversine Distance with Road Winding Factor 1.28x):** Fast, self-contained coordinate distance with European highway geometry multiplier (1.28x), falling back to postal centroids or corridor defaults if coordinates are missing.
- **D-16 (Dual Slider Placement):** Simulation configuration slider lives in Spot Market settings (for tenant-wide defaults), with an interactive slider/tester in the rate drawer/popover for sensitivity testing.

### The Agent's Discretion
- Database migration `084_spot_rate_benchmarks.sql` for PostgreSQL persistence and audit trails.
- Modular `RateIntelligenceService` in `apps/api/src/domains/spot-market/` integrating with `MarginService` and `spot-market.repository.ts`.
- Rate calculation helper / pricing model in backend for deterministic distance-based simulation.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Architecture & Requirements
- `.planning/PROJECT.md` — Project context, active milestone v13.0, and architectural boundaries.
- `.planning/REQUIREMENTS.md` — Requirement SPOT-02 definition and milestone scope.
- `.planning/ROADMAP.md` — Milestone v13.0 roadmap and Phase 84 boundaries.
- `.planning/phases/83-spot-market-providers-config/83-CONTEXT.md` — Provider configuration, encrypted credentials, and adapter structure.

### Backend Services & Domain Architecture
- `apps/api/src/domains/spot-market/` — Spot market domain (adapters, repository, service, routes).
- `apps/api/src/domains/spot-market/adapters/spot-provider.adapter.ts` — Provider adapter contract to extend with rate query methods.
- `apps/api/src/domains/spot-market/adapters/timocom.adapter.ts` — Timocom adapter implementation.
- `apps/api/src/domains/spot-market/adapters/transporeon.adapter.ts` — Transporeon adapter implementation.
- `apps/api/src/domains/tendering/margin.service.ts` — Margin evaluation and threshold comparison (`calculateMargin`).
- `apps/api/src/domains/tendering/carrier-ranking.service.ts` — Internal carrier quotes and ranking evaluation.
- `apps/api/src/core/db/redis.ts` — Redis client for caching.

### Database Migrations
- `database/migrations/083_spot_market_providers.sql` — Spot market provider configurations schema.
- `database/migrations/082_waterfall_tendering_state_machine.sql` — Waterfall tendering schema and tenders table.

</canonical_refs>

<code_context>
## Existing Code Insights

### Established Patterns
- Tenant-isolated database tables with `company_id` foreign keys and strict WHERE clauses.
- Dual caching strategy (Redis with in-memory or Postgres fallback).
- Margin calculations in `apps/api/src/domains/tendering/margin.service.ts` using 15% default threshold.
- `ISpotProviderAdapter` interface in `apps/api/src/domains/spot-market/adapters/spot-provider.adapter.ts` can be extended with `fetchRateBenchmark(origin, destination, equipment, credentials, environment)`.

</code_context>

<specifics>
## Specific Ideas

- Rate response structure:
  ```ts
  interface SpotRateIntelligence {
    corridor: {
      origin: string;
      destination: string;
      distanceKm: number;
      resolution: 'exact_postal' | 'postal_region' | 'country';
    };
    benchmark: {
      minEur: number;
      avgEur: number;
      maxEur: number;
      ratePerKmEur: number;
      currency: 'EUR';
      providers: Array<{ provider: string; avgEur: number; sampleCount?: number }>;
    };
    comparison: {
      shipperRevenueEur: number;
      spotMarginEur: number;
      spotMarginPct: number;
      lowestInternalQuoteEur?: number;
      arbitrageDeltaEur?: number; // Positive = spot is cheaper than internal carrier
      semaphore: 'favorable' | 'neutral' | 'unfavorable';
      recommendedPostRateEur: number;
      maxTenderCapEur: number;
    };
    metadata: {
      isSimulated: boolean;
      isStale: boolean;
      cachedAt: string;
      expiresAt: string;
    };
  }
  ```
- Interactive slider in settings allows adjusting simulation base tariff (€1.20 - €2.50/km, default €1.60/km) and volatility percentage (±2% to ±15%).

</specifics>

<deferred>
## Deferred Ideas

- **SPOT-03**: Auto-publishing waterfall cascade to spot market (Phase 85).
- **SPOT-04**: Control Tower UI cards and dedicated "Spot Market" Kanban lane (Phase 86).
- **SPOT-05**: Reverse auction auto-booking & incoming bids integration (deferred to v14.0+).

</deferred>

---

*Phase: 84-live-rate-intelligence*
*Context gathered: 2026-09-28*
