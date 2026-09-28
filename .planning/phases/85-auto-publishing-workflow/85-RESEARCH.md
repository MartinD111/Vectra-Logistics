# Phase 85: Auto-Publishing Workflow - Research

## 1. Requirement & Architecture Context
- **Requirement SPOT-03**: When the internal waterfall tendering cascade exhausts, the system automatically publishes the unmatched load to the configured spot market exchange.
- **Core Value**: Zero-gap automated coverage. When contracted fleets and internal carriers decline or time out, high-priority freight immediately pivots to public spot exchanges (Timocom, Transporeon) without stalling in manual dispatch bottlenecks, while strictly preventing unprofitable commitments via Phase 84 margin gates.

## 2. Waterfall State Machine Integration (`waterfall.service.ts`)
- In `WaterfallTenderingService.startWaterfall(companyId, loadId, options)`:
  - Currently, when `eligibleCarriers.length === 0`:
    ```ts
    await recordsRepository.updateRecord(loadId, companyId, {
      props: {
        ...props,
        approval_status: 'pending_review',
        approval_reason: 'WATERFALL_EXHAUSTED',
        tender_status: 'manual_review',
      },
    });
    emitToRoom(`company:${companyId}`, 'tendering:exhausted', { loadId, reason: 'WATERFALL_EXHAUSTED' });
    ```
  - **Phase 85 Workflow Hook**:
    1. Check workspace configuration: Has the workspace enabled spot auto-publishing? Are there active/connected spot providers? Has the load explicitly opted out (`props.auto_spot_publish === false`)?
    2. If NOT enabled or unconfigured: safely fall back to manual review with `'WATERFALL_EXHAUSTED'` (preserving Phase 81 D-03).
    3. If enabled: invoke `SpotPublishingService.handleWaterfallExhaustion(companyId, loadId)`.
    4. Rate Intelligence & Margin Semaphore Check:
       - Query `RateIntelligenceService.queryRateIntelligenceForLoad(companyId, loadId)`.
       - If semaphore is `'unfavorable'` (spot margin < 10% or negative), halt auto-publishing and route to manual review with `approval_reason = 'SPOT_MARGIN_VIOLATION'`, `tender_status = 'manual_review'`, and emit `tendering:margin_violation`.
    5. Multi-Exchange Publishing:
       - For all active providers (`timocom`, `transporeon`), format `SpotFreightOfferPayload`.
       - Price is set to `recommendedPostRateEur` (market benchmark average), capped strictly at `maxTenderCapEur`.
       - Execute `publishFreightOffer` concurrently across providers.
       - Record each posting in new `spot_market_postings` table.
    6. State Synchronization:
       - If at least one provider succeeds, update load record:
         `tender_status = 'spot_market'`, `approval_reason = 'SPOT_PUBLISHED'`, `spot_published_at = NOW()`, `spot_active_postings_count = activeCount`.
       - Emit `tendering:spot_published` via `emitToRoom`.

## 3. Database Schema: `spot_market_postings`
- **Table**: `spot_market_postings`
- **Migration**: `085_spot_market_postings.sql`
- **Columns**:
  - `id`: UUID PRIMARY KEY DEFAULT `gen_random_uuid()`
  - `company_id`: UUID NOT NULL REFERENCES `companies(id)` ON DELETE CASCADE
  - `load_id`: UUID NOT NULL REFERENCES `records(id)` ON DELETE CASCADE
  - `provider`: TEXT NOT NULL CHECK (`provider IN ('timocom', 'transporeon')`)
  - `external_posting_id`: TEXT NOT NULL
  - `posted_rate_eur`: NUMERIC(12, 2)
  - `currency`: TEXT NOT NULL DEFAULT 'EUR'
  - `status`: TEXT NOT NULL CHECK (`status IN ('published', 'withdrawn', 'expired', 'booked')`)
  - `expires_at`: TIMESTAMPTZ
  - `payload_snapshot`: JSONB NOT NULL DEFAULT `'{}'::jsonb`
  - `error_message`: TEXT
  - `created_at`, `updated_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- **Indexes**:
  - `CREATE INDEX IF NOT EXISTS idx_spot_market_postings_load ON spot_market_postings(company_id, load_id);`
  - `CREATE INDEX IF NOT EXISTS idx_spot_market_postings_status ON spot_market_postings(company_id, status);`
  - `CREATE INDEX IF NOT EXISTS idx_spot_market_postings_provider_ext ON spot_market_postings(provider, external_posting_id);`
- **Loads Collection Schema Update**:
  - Extend `tender_status` enum with `'spot_market'`.

## 4. Provider Adapter Extensions (`ISpotProviderAdapter`)
- Extend `ISpotProviderAdapter` interface:
  ```ts
  export interface SpotFreightOfferPayload {
    loadId: string;
    origin: {
      country: string;
      postalCode?: string;
      city?: string;
      address?: string;
      lat?: number;
      lon?: number;
    };
    destination: {
      country: string;
      postalCode?: string;
      city?: string;
      address?: string;
      lat?: number;
      lon?: number;
    };
    pickupDate?: string;
    deliveryDate?: string;
    equipmentType: string;
    adrRequired: boolean;
    weightKg?: number;
    volumeM3?: number;
    loadingMeters?: number;
    priceEur?: number;
    quoteRequested?: boolean;
    notes?: string;
  }

  export interface SpotPublishResult {
    success: boolean;
    externalPostingId: string;
    provider: SpotProvider;
    status: SpotPostingStatus;
    expiresAt?: string;
    details?: Record<string, unknown>;
    error?: string;
  }

  export interface SpotWithdrawResult {
    success: boolean;
    externalPostingId: string;
    provider: SpotProvider;
    status: 'withdrawn';
    details?: Record<string, unknown>;
    error?: string;
  }

  export interface SpotOfferStatusResult {
    status: SpotPostingStatus;
    externalPostingId: string;
    provider: SpotProvider;
    details?: Record<string, unknown>;
  }
  ```
- **Timocom Adapter**:
  - In `mock` mode: generates deterministic ID `MOCK-TIMOCOM-${loadId.slice(0, 8)}`, simulates 120ms latency, returns `{ success: true, status: 'published' }`.
  - In `sandbox`/`production`: POST to `/v1/freight-offers` with Timocom freight schema.
  - Withdrawal: DELETE `/v1/freight-offers/:id`.
- **Transporeon Adapter**:
  - In `mock` mode: generates deterministic ID `MOCK-TRANSPOREON-${loadId.slice(0, 8)}`, simulates 140ms latency, returns `{ success: true, status: 'published' }`.
  - In `sandbox`/`production`: POST to `/v1/transports/spot-tenders` with Ticontract schema.
  - Withdrawal: POST `/v1/transports/spot-tenders/:id/cancel`.

## 5. Automated Withdrawal & Synchronization
- When is a spot posting withdrawn?
  1. A carrier tender is accepted in `WaterfallTenderingService.acceptTender`.
  2. A dispatcher manually assigns a carrier or books the load.
  3. A dispatcher manually withdraws or cancels the load via `withdrawTender` or `withdrawLoadFromSpot`.
- Withdrawal process:
  - Query all active postings for the load (`status = 'published'`).
  - Concurrently call `adapter.withdrawFreightOffer(creds, env, posting.external_posting_id)`.
  - Update `spot_market_postings` table records: `status = 'withdrawn'`, `updated_at = NOW()`.
  - Update load record: `spot_active_postings_count = 0`.
  - Emit WebSocket event `tendering:spot_withdrawn` to `company:${companyId}`.

## 6. Manual Dispatcher Control & REST Endpoints
- `POST /api/v1/spot-market/loads/:loadId/publish`: Allows manual spot publishing (e.g. from manual review queue or Control Tower drawer). Supports optional price override and selective provider array.
- `POST /api/v1/spot-market/loads/:loadId/withdraw`: Allows manual withdrawal of all active spot postings.
- `GET /api/v1/spot-market/loads/:loadId/postings`: Fetches posting history, status, and external IDs for a load.

## 7. Testing Strategy
- Unit tests for `ISpotProviderAdapter` methods in `timocom.adapter.test.ts` and `transporeon.adapter.test.ts`.
- Unit tests for `SpotPublishingService`:
  - Verify auto-publish succeeds when enabled and semaphore is favorable/neutral.
  - Verify strict margin gate blocks auto-publish and routes to manual review with `SPOT_MARGIN_VIOLATION` when semaphore is unfavorable.
  - Verify multi-provider parallel execution.
  - Verify withdrawal execution and state transition to `'withdrawn'`.
- Integration tests in `waterfall.service.test.ts`:
  - When waterfall exhausts with spot auto-publish enabled, load transitions to `'spot_market'` with postings.
  - When waterfall exhausts with spot auto-publish disabled, load falls back to `'manual_review'`.
- Controller tests for `spot-market.controller.test.ts`:
  - Test `/loads/:loadId/publish`, `/loads/:loadId/withdraw`, `/loads/:loadId/postings`.
