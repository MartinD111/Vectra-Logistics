# Phase 84: Live Rate Intelligence - Discussion Log

**Date:** 2026-09-28
**Participants:** User & Antigravity GSD Agent
**Phase:** 84 - Live Rate Intelligence (SPOT-02)

---

## Gray Areas Selected for Discussion
1. Route matching & lane granularity
2. Margin delta & comparison metrics
3. Rate caching & TTL lifecycle
4. Simulation & fallback rate estimation

---

## Area 1: Route matching & lane granularity

### Q1: How should route corridors be matched when querying spot market benchmarks?
- **Options presented:**
  1. (Recommended) Hierarchical fallback: Match exact postal codes first; if missing, broaden to 2-digit postal regions, then country-to-country
  2. 2-digit postal regions: Standardize all queries to 2-digit postal zones (e.g. DE-80 -> FR-75) to maximize benchmark coverage and cache hits
  3. Radius corridor: Match origin and destination within a 50km geographical radius
- **User's choice:** Hierarchical fallback: Match exact postal codes first; if missing, broaden to 2-digit postal regions, then country-to-country
- **Rationale:** Ensures maximum precision when dense data exists, while guaranteeing coverage across secondary European corridors without returning zero benchmarks.

### Q2: How should equipment types (Reefer, Box, ADR, Mega) factor into the rate lookup?
- **Options presented:**
  1. (Recommended) Equipment-specific lookup with calibrated fallback: Query exact equipment; if sparse, apply standard multipliers to dry-van baseline (e.g. Reefer +25%, ADR +15%)
  2. Strict exact equipment: Only return a spot rate if the exchange has data for that specific equipment type; otherwise return unavailable
  3. Single baseline rate: Query general lane rate and display raw corridor average without equipment-specific adjustments
- **User's choice:** Equipment-specific lookup with calibrated fallback: Query exact equipment; if sparse, apply standard multipliers to dry-van baseline (e.g. Reefer +25%, ADR +15%)
- **Rationale:** Reflects real freight operational costs where specialized equipment commands premiums, preventing underpricing on specialized loads.

### Q3: How should corridor directionality (origin -> destination) be handled?
- **Options presented:**
  1. (Recommended) Strict directional (A -> B only): Only use rates matching the exact transit direction to reflect true market imbalances (e.g. backhaul vs headhaul)
  2. Directional with reverse fallback: Use A -> B first; if missing, use B -> A with an asymmetry warning indicator
  3. Bi-directional average: Average rates across both directions for broader market smoothing
- **User's choice:** Strict directional (A -> B only): Only use rates matching the exact transit direction to reflect true market imbalances (e.g. backhaul vs headhaul)
- **Rationale:** European transport lanes exhibit sharp directional asymmetry (e.g. outbound Germany to Spain vs return Spain to Germany); averaging them would distort market reality.

### Q4: When multiple spot exchanges (Timocom & Transporeon) are active, how should rates be queried?
- **Options presented:**
  1. (Recommended) Multi-exchange aggregation: Query all active providers in parallel and present combined market spread (min, avg, max) with provider breakdown
  2. Primary with fallback: Designate a preferred provider per tenant; fall back to secondary only if the primary has no data for the corridor
  3. Single provider per query: Only query the default enabled exchange without blending rates across providers
- **User's choice:** Multi-exchange aggregation: Query all active providers in parallel and present combined market spread (min, avg, max) with provider breakdown
- **Rationale:** Gives dispatchers a panoramic view of the spot market across exchanges, identifying arbitrage opportunities between Timocom and Transporeon.

---

## Area 2: Margin delta & comparison metrics

### Q1: Which benchmark deltas should the rate intelligence service compute for a load?
- **Options presented:**
  1. (Recommended) Dual comparison: Calculate both potential spot margin (Revenue vs Spot Rate) and carrier arbitrage delta (Internal Carrier Quotes vs Spot Rate)
  2. Shipper margin focus: Only calculate margin if covered on spot (Revenue - Spot Rate) and check against the 15% threshold
  3. Internal cost arbitrage only: Focus strictly on cost difference between contracted carrier quotes and spot market index
- **User's choice:** Dual comparison: Calculate both potential spot margin (Revenue vs Spot Rate) and carrier arbitrage delta (Internal Carrier Quotes vs Spot Rate)
- **Rationale:** Dual perspective allows answering both "Can we cover this on the spot market and stay profitable?" and "Is the spot market cheaper than our contracted carriers today?".

### Q2: How should spot rate margin comparisons be classified or flagged for dispatchers?
- **Options presented:**
  1. (Recommended) Three-tier status semaphore: 'favorable' (healthy margin / arbitrage savings), 'neutral' (acceptable/close), and 'unfavorable' (margin erosion / high spot cost)
  2. Binary pass/fail flag: Simple 'profitable' or 'unprofitable' status based on the company's minimum margin threshold (e.g. 15%)
  3. Raw metrics only: Expose net EUR delta and percentage variance without prescriptive status tags
- **User's choice:** Three-tier status semaphore: 'favorable' (healthy margin / arbitrage savings), 'neutral' (acceptable/close), and 'unfavorable' (margin erosion / high spot cost)
- **Rationale:** Matches Vectra's visual risk semaphore UX patterns established across dispatching and credit risk.

### Q3: How should fuel surcharges (BAF) and accessorial fees be handled in rate comparisons?
- **Options presented:**
  1. (Recommended) All-in normalized: Include internal fuel surcharges (BAF) and known accessorials into total cost before comparing with all-in spot market rates
  2. Dual breakdown: Compute and display both base-only and all-in normalized comparisons in the rate intelligence payload
  3. Base freight only: Compare base linehaul rates only, omitting fuel and accessorial add-ons
- **User's choice:** All-in normalized: Include internal fuel surcharges (BAF) and known accessorials into total cost before comparing with all-in spot market rates
- **Rationale:** Spot market quotes are almost universally all-in linehaul figures; true cost comparison requires all-in parity.

### Q4: Should the service calculate a recommended spot target rate and margin ceiling for publishing?
- **Options presented:**
  1. (Recommended) Include target posting rate & margin ceiling: Calculate both recommended spot posting rate (market average) and max buy rate cap (preserving tenant's min margin)
  2. Market average target only: Provide suggested posting rate based strictly on exchange average without computing a margin cap
  3. No rate suggestions: Provide raw benchmark range (min/avg/max) only and leave target pricing to dispatcher judgment
- **User's choice:** Include target posting rate & margin ceiling: Calculate both recommended spot posting rate (market average) and max buy rate cap (preserving tenant's min margin)
- **Rationale:** Directly feeds Phase 85 auto-publishing by providing the exact posting price and safety ceiling.

---

## Area 3: Rate caching & TTL lifecycle

### Q1: What should be the standard cache duration (TTL) for fetched spot rates?
- **Options presented:**
  1. (Recommended) 4-hour cache with force-refresh: Cache corridor rates for 4 hours to balance API quotas with intraday accuracy, plus allow manual force-refresh
  2. 1-hour high-frequency cache: Refresh hourly to capture rapid intraday spot price movements
  3. 24-hour daily cache: Treat rates as daily corridor benchmarks, invalidating at midnight UTC
- **User's choice:** 4-hour cache with force-refresh: Cache corridor rates for 4 hours to balance API quotas with intraday accuracy, plus allow manual force-refresh
- **Rationale:** Balances cost/quota conservation on commercial freight exchange APIs while maintaining accurate intraday spot visibility with an escape hatch.

### Q2: Where should cached spot market rates and benchmarks be stored?
- **Options presented:**
  1. (Recommended) Redis + PostgreSQL dual storage: Redis for sub-ms fast retrieval, PostgreSQL table for historical lane trends and audit logs
  2. Redis cache only: Ephemeral in-memory caching with Redis fallback to memory; no historical SQL persistence
  3. PostgreSQL table only: Simple database table with indexed expiration timestamps without adding Redis keys
- **User's choice:** Redis + PostgreSQL dual storage: Redis for sub-ms fast retrieval, PostgreSQL table for historical lane trends and audit logs
- **Rationale:** Combines real-time performance with long-term analytics and audit trails.

### Q3: Should cached spot market corridor rates be tenant-isolated or shared across workspaces?
- **Options presented:**
  1. (Recommended) Tenant-isolated cache: Scope cache strictly per company (tenant-isolated keys) to ensure tenant data boundaries and respect individualized exchange rate tiers
  2. Shared global corridor cache: Share anonymous corridor benchmarks across workspaces to minimize redundant external API calls and rate-limiting
  3. Hybrid: Tenant-isolated cache for tenant credentials, but fallback to shared anonymous corridor cache if another tenant recently queried the same lane
- **User's choice:** Tenant-isolated cache: Scope cache strictly per company (tenant-isolated keys) to ensure tenant data boundaries and respect individualized exchange rate tiers
- **Rationale:** Strict multi-tenant compliance; tenant enterprise agreements with exchanges may have negotiated index access.

### Q4: What should happen if cache is expired and external exchange API call fails?
- **Options presented:**
  1. (Recommended) Return stale cache with warning: Serve expired cached benchmark annotated with 'is_stale: true' and 'cached_at' timestamp rather than failing
  2. Fail fast: Return rate unavailable / error if external provider request fails after cache expiry
  3. Fallback to algorithmic estimator: Drop expired cache and immediately calculate an estimated rate from route distance
- **User's choice:** Return stale cache with warning: Serve expired cached benchmark annotated with 'is_stale: true' and 'cached_at' timestamp rather than failing
- **Rationale:** Graceful degradation prevents operational blocking for dispatchers while signaling data staleness transparently.

---

## Area 4: Simulation & fallback rate estimation

### Q1: How should simulated spot rates be generated in mock/simulation mode?
- **Options presented:**
  1. (Recommended) Distance + equipment pricing model: Calculate route km, apply standard EU tariff curve (€1.40–€1.80/km), equipment factor, and deterministic route-seeded variance (±5%)
  2. Corridor lookup table: Hardcode realistic benchmark rates for top 20 European freight corridors with flat fallback for others
  3. Derived from load rate: Simulate spot rates by offsetting the load's revenue/carrier quote by a realistic percentage delta (-10% to +15%)
- **User's choice:** Option 1 (Distance + equipment pricing model) + customizable via an adjustment slider
- **Rationale:** Provides realistic pricing across any arbitrary European lane with interactive user calibration.

### Q2: How should the system behave when a workspace has not configured any exchange credentials?
- **Options presented:**
  1. (Recommended) Seamless simulation with 'Simulated' badge: Generate simulated rate with a clear 'Simulated Benchmark' indicator and a prompt to configure live credentials
  2. Strict unconfigured state: Return null / unconfigured status with a link to /integrations/spot-market
  3. Require explicit mock mode toggle: Only provide simulated rates if the workspace has explicitly enabled 'mock' environment in settings
- **User's choice:** Seamless simulation with 'Simulated' badge: Generate simulated rate with a clear 'Simulated Benchmark' indicator and a prompt to configure live credentials
- **Rationale:** Allows out-of-the-box evaluation and complete platform functionality even before commercial API agreements are finalized.

### Q3: How should route distance (km) be calculated when estimating spot rates in simulation?
- **Options presented:**
  1. (Recommended) Haversine with road winding factor (1.28x): Fast, self-contained coordinate distance with European road geometry multiplier, with postal centroid fallback
  2. Routing engine call: Query an external or internal routing service (OSRM / matching engine) for exact highway driving distance
  3. Pre-computed postal region distance matrix: Rely on fixed tabular distances between European 2-digit postal zones
- **User's choice:** Haversine with road winding factor (1.28x): Fast, self-contained coordinate distance with European road geometry multiplier, with postal centroid fallback
- **Rationale:** Extremely fast, dependency-free, and mathematically proven within 2-4% of European highway route distances.

### Q4: Where should the simulation customization slider be accessible?
- **Options presented:**
  1. (Recommended) Both: Configure default base €/km and variance in Spot Market settings, with an interactive slider/tester in the rate drawer/popover for sensitivity testing
  2. In Spot Market settings only: Add the simulation tariff slider (€1.20 - €2.50/km) inside the exchange config modal (settings_json)
  3. Directly on the UI widget: Place the simulation adjustment slider directly on the Control Tower rate panel
- **User's choice:** Both: Configure default base €/km and variance in Spot Market settings, with an interactive slider/tester in the rate drawer/popover for sensitivity testing
- **Rationale:** Provides both workspace-level persistence and instant interactive scenario testing for dispatchers.
