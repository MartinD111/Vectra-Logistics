import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

import { SpotPublishingService } from './spot-publishing.service';
import {
  SpotMarketConfigRow,
  SpotMarketPostingRow,
  SpotRateIntelligence,
  SpotPublishResult,
  SpotWithdrawResult,
  SpotOfferStatusResult,
} from './spot-market.types';
import { ISpotProviderAdapter } from './adapters/spot-provider.adapter';

describe('Spot Publishing Service (SPOT-03)', () => {
  const companyId = 'c1111111-1111-1111-1111-111111111111';
  const loadId = 'l1111111-1111-1111-1111-111111111111';

  let inMemoryConfigs: Map<string, SpotMarketConfigRow[]>;
  let inMemoryPostings: Map<string, SpotMarketPostingRow[]>;
  let inMemoryRecords: Map<string, any>;

  let mockRepo: any;
  let mockRecordsRepo: any;
  let mockRateService: any;
  let mockTimocomAdapter: ISpotProviderAdapter;
  let mockTransporeonAdapter: ISpotProviderAdapter;
  let service: SpotPublishingService;

  beforeEach(() => {
    inMemoryConfigs = new Map();
    inMemoryPostings = new Map();
    inMemoryRecords = new Map();

    // Default load record
    inMemoryRecords.set(loadId, {
      id: loadId,
      company_id: companyId,
      props: {
        origin_country: 'DE',
        origin_postal: '80331',
        origin_city: 'Munich',
        destination_country: 'FR',
        destination_postal: '75002',
        destination_city: 'Paris',
        equipment_type: 'curtainsider',
        adr_required: false,
        agreed_rate: 1800,
        tender_status: 'unoffered',
      },
    });

    // Default mock spot configs: both timocom and transporeon connected
    inMemoryConfigs.set(companyId, [
      {
        id: 'cfg-timocom-1',
        company_id: companyId,
        provider: 'timocom',
        environment: 'mock',
        credentials_enc: null,
        settings_json: {},
        is_enabled: true,
        status: 'connected',
        last_health_check_at: new Date(),
        last_error: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
      {
        id: 'cfg-transporeon-1',
        company_id: companyId,
        provider: 'transporeon',
        environment: 'mock',
        credentials_enc: null,
        settings_json: {},
        is_enabled: true,
        status: 'connected',
        last_health_check_at: new Date(),
        last_error: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ]);

    mockRepo = {
      listConfigs: async (cid: string) => inMemoryConfigs.get(cid) || [],
      getConfig: async (cid: string, provider: string) => {
        const list = inMemoryConfigs.get(cid) || [];
        return list.find((c) => c.provider === provider) || null;
      },
      createPosting: async (cid: string, data: any) => {
        const row: SpotMarketPostingRow = {
          id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          company_id: cid,
          load_id: data.load_id,
          provider: data.provider,
          external_posting_id: data.external_posting_id,
          posted_rate_eur: data.posted_rate_eur ?? null,
          currency: data.currency || 'EUR',
          status: data.status,
          expires_at: data.expires_at || null,
          payload_snapshot: data.payload_snapshot || {},
          error_message: data.error_message || null,
          created_at: new Date(),
          updated_at: new Date(),
        };
        const list = inMemoryPostings.get(cid) || [];
        list.push(row);
        inMemoryPostings.set(cid, list);
        return row;
      },
      findPostingsByLoad: async (cid: string, lid: string) => {
        const list = inMemoryPostings.get(cid) || [];
        return list.filter((p) => p.load_id === lid);
      },
      findActivePostingsByLoad: async (cid: string, lid: string) => {
        const list = inMemoryPostings.get(cid) || [];
        return list.filter((p) => p.load_id === lid && p.status === 'published');
      },
      withdrawActivePostingsForLoad: async (cid: string, lid: string) => {
        const list = inMemoryPostings.get(cid) || [];
        const affected: SpotMarketPostingRow[] = [];
        for (const p of list) {
          if (p.load_id === lid && p.status === 'published') {
            p.status = 'withdrawn';
            p.updated_at = new Date();
            affected.push(p);
          }
        }
        return affected;
      },
    };

    mockRecordsRepo = {
      findRecord: async (lid: string, cid: string) => {
        const rec = inMemoryRecords.get(lid);
        if (rec && rec.company_id === cid) return rec;
        return null;
      },
      updateRecord: async (lid: string, cid: string, update: any) => {
        const rec = inMemoryRecords.get(lid);
        if (rec && rec.company_id === cid) {
          rec.props = { ...rec.props, ...update.props };
          return rec;
        }
        return null;
      },
    };

    // Default rate intelligence: favorable (spot margin 25%, recommended rate 1350)
    mockRateService = {
      getRateIntelligenceForLoad: async () => ({
        corridor: {
          origin: { country: 'DE', postalCode: '80331' },
          destination: { country: 'FR', postalCode: '75002' },
          corridorKey: 'DE-80:FR-75',
          equipmentType: 'curtainsider',
          resolution: 'postal_region',
          distanceKm: 840,
        },
        benchmark: {
          minEur: 1200,
          avgEur: 1350,
          maxEur: 1500,
          ratePerKmEur: 1.607,
          currency: 'EUR',
          providers: [],
        },
        comparison: {
          shipperRevenueEur: 1800,
          spotMarginEur: 450,
          spotMarginPct: 25.0,
          semaphore: 'favorable',
          recommendedPostRateEur: 1350,
          maxTenderCapEur: 1620,
          ceilingBreached: false,
        },
        metadata: {
          isSimulated: true,
          isStale: false,
          cachedAt: new Date().toISOString(),
          expiresAt: new Date().toISOString(),
        },
      } as unknown as SpotRateIntelligence),
    };

    mockTimocomAdapter = {
      provider: 'timocom',
      validateCredentials: () => true,
      maskCredentials: () => ({}),
      testConnection: async () => ({ success: true, message: 'OK', status: 'connected', latency_ms: 10, provider: 'timocom', environment: 'mock', last_health_check_at: '' }),
      fetchRateBenchmark: async () => ({} as any),
      publishFreightOffer: async (_c, _e, payload) => ({
        success: true,
        externalPostingId: `MOCK-TIMOCOM-${payload.loadId.slice(0, 8)}`,
        provider: 'timocom',
        status: 'published',
        postedRateEur: payload.priceEur,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      }),
      withdrawFreightOffer: async (_c, _e, externalPostingId) => ({
        success: true,
        externalPostingId,
        provider: 'timocom',
        status: 'withdrawn',
      }),
      getFreightOfferStatus: async (_c, _e, externalPostingId) => ({
        status: 'published',
        externalPostingId,
        provider: 'timocom',
      }),
    };

    mockTransporeonAdapter = {
      provider: 'transporeon',
      validateCredentials: () => true,
      maskCredentials: () => ({}),
      testConnection: async () => ({ success: true, message: 'OK', status: 'connected', latency_ms: 10, provider: 'transporeon', environment: 'mock', last_health_check_at: '' }),
      fetchRateBenchmark: async () => ({} as any),
      publishFreightOffer: async (_c, _e, payload) => ({
        success: true,
        externalPostingId: `MOCK-TRANSPOREON-${payload.loadId.slice(0, 8)}`,
        provider: 'transporeon',
        status: 'published',
        postedRateEur: payload.priceEur,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      }),
      withdrawFreightOffer: async (_c, _e, externalPostingId) => ({
        success: true,
        externalPostingId,
        provider: 'transporeon',
        status: 'withdrawn',
      }),
      getFreightOfferStatus: async (_c, _e, externalPostingId) => ({
        status: 'published',
        externalPostingId,
        provider: 'transporeon',
      }),
    };

    service = new SpotPublishingService(mockRepo, mockRecordsRepo, mockRateService);
    (service as any).adapters = {
      timocom: mockTimocomAdapter,
      transporeon: mockTransporeonAdapter,
    };
  });

  it('publishes to all active spot exchanges in parallel (D-02, D-05, D-06)', async () => {
    const res = await service.publishLoadToSpot(companyId, loadId);

    assert.equal(res.success, true);
    assert.equal(res.status, 'published');
    assert.equal(res.postings.length, 2);
    assert.equal(res.spotPostedRateEur, 1350);

    const providers = res.postings.map((p) => p.provider).sort();
    assert.deepEqual(providers, ['timocom', 'transporeon']);

    // Verify load record state update
    const load = inMemoryRecords.get(loadId);
    assert.equal(load.props.tender_status, 'spot_market');
    assert.equal(load.props.approval_reason, 'SPOT_PUBLISHED');
    assert.equal(load.props.spot_active_postings_count, 2);
    assert.equal(load.props.spot_posted_rate_eur, 1350);
  });

  it('blocks publication when live rate semaphore is unfavorable (D-03)', async () => {
    // Override rate intelligence with unfavorable semaphore
    mockRateService.getRateIntelligenceForLoad = async () => ({
      comparison: {
        shipperRevenueEur: 1000,
        spotMarginEur: -200,
        spotMarginPct: -20.0,
        semaphore: 'unfavorable',
        recommendedPostRateEur: 1200,
        maxTenderCapEur: 900,
      },
    });

    const res = await service.publishLoadToSpot(companyId, loadId);

    assert.equal(res.success, false);
    assert.equal(res.status, 'blocked_margin');
    assert.match(res.reason || '', /Unfavorable spot margin/i);
    assert.equal(res.postings.length, 0);

    // Verify load record routed to manual review with SPOT_MARGIN_VIOLATION
    const load = inMemoryRecords.get(loadId);
    assert.equal(load.props.tender_status, 'manual_review');
    assert.equal(load.props.approval_status, 'pending_review');
    assert.equal(load.props.approval_reason, 'SPOT_MARGIN_VIOLATION');
  });

  it('bypasses unfavorable margin check when force flag is set', async () => {
    mockRateService.getRateIntelligenceForLoad = async () => ({
      comparison: {
        shipperRevenueEur: 1000,
        spotMarginEur: 50,
        spotMarginPct: 5.0,
        semaphore: 'unfavorable',
        recommendedPostRateEur: 950,
        maxTenderCapEur: 900,
      },
    });

    const res = await service.publishLoadToSpot(companyId, loadId, { force: true });

    assert.equal(res.success, true);
    assert.equal(res.status, 'published');
    assert.equal(res.postings.length, 2);
  });

  it('caps the posting rate at maxTenderCapEur (D-04)', async () => {
    // Benchmark recommended rate 1700, but ceiling cap is 1620
    mockRateService.getRateIntelligenceForLoad = async () => ({
      comparison: {
        shipperRevenueEur: 1800,
        spotMarginEur: 180,
        spotMarginPct: 10.0,
        semaphore: 'neutral',
        recommendedPostRateEur: 1700,
        maxTenderCapEur: 1620,
      },
    });

    const res = await service.publishLoadToSpot(companyId, loadId);

    assert.equal(res.success, true);
    assert.equal(res.spotPostedRateEur, 1620);
  });

  it('supports overriding the posting price explicitly', async () => {
    const res = await service.publishLoadToSpot(companyId, loadId, { overridePriceEur: 1400 });

    assert.equal(res.success, true);
    assert.equal(res.spotPostedRateEur, 1400);
  });

  it('handles partial provider failure gracefully', async () => {
    // Make Transporeon fail
    mockTransporeonAdapter.publishFreightOffer = async () => ({
      success: false,
      externalPostingId: '',
      provider: 'transporeon',
      status: 'withdrawn',
      error: 'Transporeon API 503 Service Unavailable',
    });

    const res = await service.publishLoadToSpot(companyId, loadId);

    assert.equal(res.success, true);
    assert.equal(res.status, 'published');
    assert.equal(res.postings.length, 1);
    assert.equal(res.postings[0].provider, 'timocom');

    const load = inMemoryRecords.get(loadId);
    assert.equal(load.props.spot_active_postings_count, 1);
  });

  it('withdraws all active postings when load is accepted or cancelled (D-07)', async () => {
    // First publish load
    await service.publishLoadToSpot(companyId, loadId);
    const activeBefore = await mockRepo.findActivePostingsByLoad(companyId, loadId);
    assert.equal(activeBefore.length, 2);

    // Now withdraw
    const withdrawRes = await service.withdrawLoadFromSpot(companyId, loadId, 'LOAD_ACCEPTED');
    assert.equal(withdrawRes.success, true);
    assert.equal(withdrawRes.withdrawnCount, 2);

    const activeAfter = await mockRepo.findActivePostingsByLoad(companyId, loadId);
    assert.equal(activeAfter.length, 0);

    const load = inMemoryRecords.get(loadId);
    assert.equal(load.props.spot_active_postings_count, 0);
  });

  it('evaluates waterfall exhaustion and triggers auto-publishing (D-01)', async () => {
    const res = await service.handleWaterfallExhaustion(companyId, loadId);

    assert.equal(res.eligible, true);
    assert.equal(res.status, 'published');
    assert.equal(res.postings?.length, 2);
  });

  it('respects load-level opt out on waterfall exhaustion', async () => {
    inMemoryRecords.set(loadId, {
      id: loadId,
      company_id: companyId,
      props: {
        auto_spot_publish: false,
      },
    });

    const res = await service.handleWaterfallExhaustion(companyId, loadId);

    assert.equal(res.eligible, false);
    assert.equal(res.status, 'disabled');
  });

  it('returns unconfigured when no active spot providers exist', async () => {
    inMemoryConfigs.set(companyId, []);

    const res = await service.handleWaterfallExhaustion(companyId, loadId);

    assert.equal(res.eligible, false);
    assert.equal(res.status, 'unconfigured');
  });
});
