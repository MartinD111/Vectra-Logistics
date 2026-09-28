# Phase 85: Auto-Publishing Workflow - Context

**Gathered:** 2026-09-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Implement the automated spot market publishing pipeline when the internal carrier waterfall cascade exhausts (SPOT-03). Extends Phase 81's `WaterfallTenderingService` to evaluate workspace auto-publishing eligibility, verify rate margins against Phase 84's live rate intelligence semaphore, publish to all configured spot exchanges (Timocom, Transporeon) simultaneously, persist posting lifecycle in a new `spot_market_postings` table, synchronize load `tender_status` to `'spot_market'`, and automatically withdraw external postings upon manual load assignment or cancellation. Provides the foundational backend workflow and state transitions required for Phase 86's Control Tower "Spot Market" Kanban lane.

</domain>

<decisions>
## Implementation Decisions

### Trigger & Auto-Publishing Eligibility (D-01)
- Hook into `WaterfallTenderingService.startWaterfall` when internal carrier candidates are exhausted (`eligibleCarriers.length === 0`).
- Check if spot market auto-publishing is enabled for the workspace via tenant settings (stored in `company_settings` or `spot_market_configs.settings_json.auto_publish`) and not explicitly disabled on the load record (`props.auto_spot_publish !== false`).
- If spot publishing is unconfigured, disabled, or no active providers are connected, maintain existing Phase 81 fallback (D-03): update load record `approval_status: 'pending_review'`, `approval_reason: 'WATERFALL_EXHAUSTED'`, `tender_status: 'manual_review'`, and emit `tendering:exhausted`.
- If enabled, advance load to the spot publishing workflow.

### Multi-Exchange Simultaneous Publishing (D-02)
- Query all active and enabled spot market providers for the workspace (`timocom`, `transporeon`).
- Publish to all connected exchanges in parallel to maximize corridor visibility and reduce time-to-cover for exhausted loads.
- Maintain separate external posting records for each exchange, tracking provider-specific posting IDs and status independently.

### Strict Margin Semaphore Gate (D-03)
- Before publishing to external freight exchanges, query `RateIntelligenceService.queryRateIntelligenceForLoad(companyId, loadId)`.
- If the rate semaphore is `'unfavorable'` (spot margin < 10% or negative margin), block auto-publishing to protect business margins.
- Set load record `approval_status: 'pending_review'`, `approval_reason: 'SPOT_MARGIN_VIOLATION'`, `tender_status: 'manual_review'`, and emit `tendering:margin_violation` with details on the unprofitable rate delta.
- If semaphore is `'favorable'` or `'neutral'`, proceed with auto-publishing.

### Target Posting Pricing & Margin Ceiling (D-04)
- Calculate posting freight price using Phase 84's `recommendedPostRateEur` (market benchmark average), strictly capped by `maxTenderCapEur` (`shipperRevenueEur * (1 - minMarginThreshold)`).
- Posted rate is recorded on the posting record (`posted_rate_eur`) and load record props (`props.spot_posted_rate_eur`).
- If load does not have fixed agreed revenue or is unpriced, support open quotation mode (`quote_requested: true`).

### Data Persistence & Schema: `spot_market_postings` (D-05)
- Idempotent migration `085_spot_market_postings.sql` introducing dedicated table:
  - `id`: UUID PRIMARY KEY DEFAULT `gen_random_uuid()`
  - `company_id`: UUID NOT NULL REFERENCES `companies(id)` ON DELETE CASCADE
  - `load_id`: UUID NOT NULL REFERENCES `records(id)` ON DELETE CASCADE
  - `provider`: TEXT NOT NULL CHECK (`provider IN ('timocom', 'transporeon')`)
  - `external_posting_id`: TEXT NOT NULL
  - `posted_rate_eur`: NUMERIC(12, 2)
  - `currency`: TEXT NOT NULL DEFAULT 'EUR'
  - `status`: TEXT NOT NULL CHECK (`status IN ('published', 'withdrawn', 'expired', 'booked')`)
  - `expires_at`: TIMESTAMPTZ
  - `payload_snapshot`: JSONB NOT NULL DEFAULT '{}'::jsonb
  - `error_message`: TEXT
  - `created_at`, `updated_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- Indexes on `(company_id, load_id)`, `(company_id, status)`, and `(provider, external_posting_id)`.
- Extend Loads collection schema with `tender_status` option `'spot_market'`.

### Load State Synchronization & Realtime Events (D-06)
- Upon successful publication to at least one exchange, update load record:
  - `tender_status = 'spot_market'`
  - `approval_status = 'approved'` (or current active status)
  - `approval_reason = 'SPOT_PUBLISHED'`
  - `spot_published_at = NOW()`
  - `spot_postings_count = activePostings.length`
- Emit WebSocket event `tendering:spot_published` to `company:${companyId}` room with load ID, posting references, and rate details.

### Automated Withdrawal & Cancellation Sync (D-07)
- If a load with active spot market postings is manually booked, accepted by an internal carrier, or cancelled/voided by a dispatcher, trigger automated withdrawal (`withdrawFreightOffer`) across all active postings for that load.
- Mark database postings as `'withdrawn'` with `updated_at = NOW()`.
- Emit WebSocket event `tendering:spot_withdrawn` to update Control Tower clients immediately.

### Provider Adapter Contract & Emulation (D-08)
- Extend `ISpotProviderAdapter` with freight posting operations:
  - `publishFreightOffer(credentials: unknown, environment: SpotEnvironment, payload: SpotFreightOfferPayload): Promise<SpotPublishResult>`
  - `withdrawFreightOffer(credentials: unknown, environment: SpotEnvironment, externalPostingId: string): Promise<SpotWithdrawResult>`
  - `getFreightOfferStatus(credentials: unknown, environment: SpotEnvironment, externalPostingId: string): Promise<SpotOfferStatusResult>`
- Both `TimocomAdapter` and `TransporeonAdapter` implement these methods.
- In `mock` environment mode: generate deterministic simulated posting IDs (e.g., `MOCK-TIMOCOM-${loadId.slice(0, 8)}`), simulate 150-250ms network latency, and return successful creation and withdrawal responses.
- In `sandbox` / `production`: build payload according to provider API schemas (pickup/delivery dates, postal codes, equipment specs, ADR flags, price).

### Manual Dispatcher Publishing & Withdrawal Endpoints (D-09)
- Expose REST endpoints allowing dispatchers to manually trigger or withdraw spot postings from the Control Tower:
  - `POST /api/v1/spot-market/loads/:loadId/publish`: On-demand publish to selected or all providers.
  - `POST /api/v1/spot-market/loads/:loadId/withdraw`: On-demand withdraw all active postings.
  - `GET /api/v1/spot-market/loads/:loadId/postings`: List posting history and live status per provider.

### The Agent's Discretion
- Create `SpotPublishingService` in `apps/api/src/domains/spot-market/` or integrate directly with `WaterfallTenderingService` via clean dependency injection.
- Ensure error resilience: if one provider fails (e.g. Timocom 500), the other provider (Transporeon) still proceeds and partial success is reported.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Architecture & Requirements
- `.planning/PROJECT.md` — Project context, active milestone v13.0, and architectural boundaries.
- `.planning/REQUIREMENTS.md` — Requirement SPOT-03 definition and milestone scope.
- `.planning/ROADMAP.md` — Milestone v13.0 roadmap and Phase 85 boundaries.
- `.planning/phases/81-waterfall-tendering-state-machine/81-CONTEXT.md` — Waterfall tendering state machine, timeout engine, and exhaustion fallback.
- `.planning/phases/83-spot-market-providers-config/83-CONTEXT.md` — Provider configuration, encrypted credentials, and adapter structure.
- `.planning/phases/84-live-rate-intelligence/84-CONTEXT.md` — Rate intelligence benchmarks, margin comparison, and operational status semaphores.

### Backend Services & Domain Architecture
- `apps/api/src/domains/tendering/waterfall.service.ts` — Waterfall tendering sequence, exhaustion logic, and carrier offers.
- `apps/api/src/domains/spot-market/spot-market.service.ts` — Provider configuration and credentials management.
- `apps/api/src/domains/spot-market/rate-intelligence.service.ts` — Live rate benchmark lookup, margin ceiling, and semaphore evaluation.
- `apps/api/src/domains/spot-market/adapters/spot-provider.adapter.ts` — Provider adapter interface to extend with publishing/withdrawal methods.
- `apps/api/src/domains/spot-market/adapters/timocom.adapter.ts` — Timocom adapter implementation.
- `apps/api/src/domains/spot-market/adapters/transporeon.adapter.ts` — Transporeon adapter implementation.
- `apps/api/src/core/realtime/bus.ts` — WebSocket event emitter for realtime updates (`emitToRoom`).

### Database Migrations
- `database/migrations/082_waterfall_tendering_state_machine.sql` — Waterfall tendering schema and `load_tenders` table.
- `database/migrations/083_spot_market_providers.sql` — Spot market provider configurations schema.
- `database/migrations/084_spot_rate_benchmarks.sql` — Spot rate benchmarks persistence and audit trails.

</canonical_refs>

<code_context>
## Existing Code Insights

### Established Patterns
- Waterfall exhaustion in `apps/api/src/domains/tendering/waterfall.service.ts` (lines 94-114) currently updates load record with `approval_reason: 'WATERFALL_EXHAUSTED'`, `tender_status: 'manual_review'` and emits `tendering:exhausted`.
- Rate intelligence service provides `queryRateIntelligenceForLoad(companyId, loadId)` returning `{ comparison: { semaphore, recommendedPostRateEur, maxTenderCapEur } }`.
- Provider adapters have simulated mock mode for testing without enterprise API contracts.
- Database migrations use sequential numbering with additive, idempotent SQL statements.

</code_context>

<specifics>
## Specific Ideas

- Spot Freight Offer Payload structure:
  ```ts
  interface SpotFreightOfferPayload {
    loadId: string;
    origin: { country: string; postalCode?: string; city?: string; address?: string };
    destination: { country: string; postalCode?: string; city?: string; address?: string };
    pickupDate?: string;
    deliveryDate?: string;
    equipmentType: string;
    adrRequired: boolean;
    weightKg?: number;
    volumeM3?: number;
    loadingMeters?: number;
    priceEur?: number;
    notes?: string;
  }
  ```
- Partial failure handling: If Timocom succeeds and Transporeon fails, the load is still transitioned to `'spot_market'` with 1 active posting, and error is recorded in `spot_market_postings` for Transporeon.

</specifics>

<deferred>
## Deferred Ideas

- **SPOT-04**: Control Tower UI cards and dedicated "Spot Market" Kanban lane (Phase 86).
- **SPOT-05**: Reverse auction auto-booking & incoming bids integration (deferred to v14.0+).

</deferred>

---

*Phase: 85-auto-publishing-workflow*
*Context gathered: 2026-09-28*
