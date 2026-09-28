import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

import {
  RateIntelligenceService,
  resolveCorridorHierarchy,
  evaluateSemaphore,
  calculateCeilingCap,
} from './rate-intelligence.service';
import {
  calculateRoadDistanceKm,
  getTariffBaseRate,
  getEquipmentMultiplier,
} from './simulation/pricing-model';
import {
  SpotMarketConfigRow,
  SpotRateBenchmarkRow,
  ProviderBenchmarkResponse,
} from './spot-market.types';
import { ISpotProviderAdapter } from './adapters/spot-provider.adapter';

describe('Live Rate Intelligence Service (SPOT-02)', () => {
  const companyA = 'c1111111-1111-1111-1111-111111111111';
  const companyB = 'c2222222-2222-2222-2222-222222222222';

  let inMemoryConfigs: Map<string, SpotMarketConfigRow[]>;
  let inMemoryBenchmarks: Map<string, SpotRateBenchmarkRow[]>;
  let inMemoryRecords: Map<string, any>;

  let mockRepo: any;
  let mockRecordsRepo: any;
  let mockTimocomAdapter: ISpotProviderAdapter;
  let mockTransporeonAdapter: ISpotProviderAdapter;
  let service: RateIntelligenceService;

  beforeEach(() => {
    inMemoryConfigs = new Map();
    inMemoryBenchmarks = new Map();
    inMemoryRecords = new Map();

    mockRepo = {
      listConfigs: async (cid: string) => inMemoryConfigs.get(cid) || [],
      getConfig: async (cid: string, provider: string) => {
        const list = inMemoryConfigs.get(cid) || [];
        return list.find((c) => c.provider === provider) || null;
      },
      saveBenchmark: async (row: any) => {
        const saved: SpotRateBenchmarkRow = {
          ...row,
          id: 'bench-' + Math.random().toString(36).substring(7),
          created_at: new Date(),
        };
        const list = inMemoryBenchmarks.get(row.company_id) || [];
        list.unshift(saved);
        inMemoryBenchmarks.set(row.company_id, list);
        return saved;
      },
      findLatestBenchmark: async (
        cid: string,
        corridorKey: string,
        equipmentType: string,
        provider?: string
      ) => {
        const list = inMemoryBenchmarks.get(cid) || [];
        return (
          list.find(
            (b) =>
              b.corridor_key === corridorKey &&
              b.equipment_type === equipmentType &&
              (!provider || b.provider === provider)
          ) || null
        );
      },
      listBenchmarkHistory: async (cid: string, corridorKey: string, equipmentType?: string) => {
        const list = inMemoryBenchmarks.get(cid) || [];
        return list.filter(
          (b) =>
            b.corridor_key === corridorKey && (!equipmentType || b.equipment_type === equipmentType)
        );
      },
    };

    mockRecordsRepo = {
      findRecord: async (id: string, cid: string) => {
        const record = inMemoryRecords.get(`${cid}:${id}`);
        return record || null;
      },
      updateRecord: async (id: string, cid: string, patch: any) => {
        const key = `${cid}:${id}`;
        const existing = inMemoryRecords.get(key) || { id, company_id: cid, props: {} };
        const updated = {
          ...existing,
          props: {
            ...existing.props,
            ...patch.props,
          },
          updated_at: new Date(),
        };
        inMemoryRecords.set(key, updated);
        return updated;
      },
    };

    mockTimocomAdapter = {
      provider: 'timocom',
      validateCredentials: () => true,
      maskCredentials: () => ({}),
      testConnection: async () => ({
        success: true,
        message: 'ok',
        status: 'connected',
        latency_ms: 50,
        provider: 'timocom',
        environment: 'mock',
      }),
      fetchRateBenchmark: async (_creds, _env, options): Promise<ProviderBenchmarkResponse> => ({
        provider: 'timocom',
        minEur: 1100,
        avgEur: 1200,
        maxEur: 1300,
        ratePerKmEur: options.distanceKm > 0 ? 1200 / options.distanceKm : 1.45,
        currency: 'EUR',
        sampleCount: 20,
        confidence: 0.95,
        isSimulated: false,
      }),
      publishFreightOffer: async () => ({} as any),
      withdrawFreightOffer: async () => ({} as any),
      getFreightOfferStatus: async () => ({} as any),
    };

    mockTransporeonAdapter = {
      provider: 'transporeon',
      validateCredentials: () => true,
      maskCredentials: () => ({}),
      testConnection: async () => ({
        success: true,
        message: 'ok',
        status: 'connected',
        latency_ms: 50,
        provider: 'transporeon',
        environment: 'mock',
      }),
      fetchRateBenchmark: async (_creds, _env, options): Promise<ProviderBenchmarkResponse> => ({
        provider: 'transporeon',
        minEur: 1200,
        avgEur: 1300,
        maxEur: 1400,
        ratePerKmEur: options.distanceKm > 0 ? 1300 / options.distanceKm : 1.55,
        currency: 'EUR',
        sampleCount: 15,
        confidence: 0.94,
        isSimulated: false,
      }),
      publishFreightOffer: async () => ({} as any),
      withdrawFreightOffer: async () => ({} as any),
      getFreightOfferStatus: async () => ({} as any),
    };

    service = new RateIntelligenceService(
      mockRepo,
      { timocom: mockTimocomAdapter, transporeon: mockTransporeonAdapter },
      undefined,
      mockRecordsRepo
    );
  });

  // 1. Distance & Winding Factor Verification (D-15)
  it('1. calculates Munich to Paris distance as ~875 km (±15 km) with 1.28x winding factor', () => {
    // Munich: lat 48.137, lon 11.576; Paris: lat 48.868, lon 2.342
    const roadKm = calculateRoadDistanceKm(48.137, 11.576, 48.868, 2.342);
    assert.ok(
      Math.abs(roadKm - 875) <= 15,
      `Expected roadKm to be within 875 ± 15 km, got ${roadKm}`
    );
  });

  // 2. Distance Band Tariffs (D-13)
  it('2. evaluates European tariff curve distance bands and allows slider override', () => {
    const shortHaul = getTariffBaseRate(150); // < 250 km
    assert.equal(shortHaul, 1.85);

    const mediumHaul = getTariffBaseRate(500); // 250 – 750 km
    assert.equal(mediumHaul, 1.6);

    const longHaul = getTariffBaseRate(900); // > 750 km
    assert.equal(longHaul, 1.42);

    const customOverride = getTariffBaseRate(500, 2.25);
    assert.equal(customOverride, 2.25);
  });

  // 3. Equipment Multipliers & Compounding (D-02)
  it('3. applies equipment multipliers and compounds Reefer + ADR correctly to 1.4375', () => {
    const curtain = getEquipmentMultiplier('curtainsider');
    assert.equal(curtain, 1.0);

    const box = getEquipmentMultiplier('box');
    assert.equal(box, 1.05);

    const mega = getEquipmentMultiplier('mega');
    assert.equal(mega, 1.08);

    const adr = getEquipmentMultiplier('curtainsider', true);
    assert.equal(adr, 1.15);

    const reefer = getEquipmentMultiplier('reefer');
    assert.equal(reefer, 1.25);

    // Compounding: Reefer (1.25) * ADR (1.15) = 1.4375
    const reeferAdr = getEquipmentMultiplier('reefer', true);
    assert.equal(reeferAdr, 1.4375);
  });

  // 4. Hierarchical Corridor Matching (D-01)
  it('4. matches exact postal pairs first, falling back to postal region then country', () => {
    const exact = resolveCorridorHierarchy(
      { country: 'DE', postalCode: '80331' },
      { country: 'FR', postalCode: '75002' }
    );
    assert.equal(exact.resolution, 'exact_postal');
    assert.equal(exact.corridorKey, 'DE-80331:FR-75002');

    const region = resolveCorridorHierarchy(
      { country: 'DE', postalCode: '80' },
      { country: 'FR', postalCode: '75' }
    );
    assert.equal(region.resolution, 'postal_region');
    assert.equal(region.corridorKey, 'DE-80:FR-75');

    const countryFallback = resolveCorridorHierarchy(
      { country: 'DE' },
      { country: 'FR' }
    );
    assert.equal(countryFallback.resolution, 'country');
    assert.equal(countryFallback.corridorKey, 'DE:FR');

    const partialPostal = resolveCorridorHierarchy(
      { country: 'DE', postalCode: '80331' },
      { country: 'FR' }
    );
    assert.equal(partialPostal.resolution, 'country');
    assert.equal(partialPostal.corridorKey, 'DE:FR');
  });

  // 5. Strict Corridor Directionality (D-03)
  it('5. ensures strict directional corridor ordering (A -> B != B -> A)', () => {
    const forward = resolveCorridorHierarchy(
      { country: 'DE', postalCode: '80331' },
      { country: 'FR', postalCode: '75002' }
    );
    const backward = resolveCorridorHierarchy(
      { country: 'FR', postalCode: '75002' },
      { country: 'DE', postalCode: '80331' }
    );

    assert.equal(forward.corridorKey, 'DE-80331:FR-75002');
    assert.equal(backward.corridorKey, 'FR-75002:DE-80331');
    assert.notEqual(forward.corridorKey, backward.corridorKey);
  });

  // 6. Parallel Multi-Exchange Aggregation (D-04)
  it('6. aggregates Timocom (€1,200) and Transporeon (€1,300) in parallel to min €1,100, max €1,400, avg €1,250', async () => {
    inMemoryConfigs.set(companyA, [
      {
        id: 'cfg-1',
        company_id: companyA,
        provider: 'timocom',
        environment: 'sandbox',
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
        id: 'cfg-2',
        company_id: companyA,
        provider: 'transporeon',
        environment: 'sandbox',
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

    const res = await service.getCorridorRateIntelligence(companyA, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
    });

    assert.equal(res.benchmark.minEur, 1100);
    assert.equal(res.benchmark.maxEur, 1400);
    assert.equal(res.benchmark.avgEur, 1250);
    assert.equal(res.benchmark.providers.length, 2);
    assert.equal(res.metadata.isSimulated, false);
    assert.equal(res.metadata.isStale, false);
  });

  // 7. Partial Provider Fail-Open (D-04)
  it('7. fails open when one provider throws an error, returning available provider rates', async () => {
    inMemoryConfigs.set(companyA, [
      {
        id: 'cfg-1',
        company_id: companyA,
        provider: 'timocom',
        environment: 'sandbox',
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
        id: 'cfg-2',
        company_id: companyA,
        provider: 'transporeon',
        environment: 'sandbox',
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

    // Timocom throws 500
    mockTimocomAdapter.fetchRateBenchmark = async () => {
      throw new Error('Timocom API rate limit 429');
    };

    const res = await service.getCorridorRateIntelligence(companyA, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
    });

    // Should return Transporeon benchmark without failing
    assert.equal(res.benchmark.avgEur, 1300);
    assert.equal(res.benchmark.providers.length, 1);
    assert.equal(res.benchmark.providers[0].provider, 'transporeon');
    assert.equal(res.metadata.isStale, false);
  });

  // 8. Dual Delta & Normalized Arbitrage (D-05, D-07)
  it('8. computes spot margin (20%) and normalized cost arbitrage (+€200) vs internal carrier', async () => {
    // Spot avg is €1,200 (Timocom only)
    inMemoryConfigs.set(companyA, [
      {
        id: 'cfg-1',
        company_id: companyA,
        provider: 'timocom',
        environment: 'sandbox',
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

    const res = await service.getCorridorRateIntelligence(companyA, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
      shipperRevenueEur: 1500,
      internalQuoteComponents: {
        baseRateEur: 1300,
        bafEur: 70,
        accessorialsEur: 30, // Total internal all-in = 1400
      },
    });

    // Spot Margin vs Revenue: ((1500 - 1200) / 1500) * 100 = 20%
    assert.equal(res.comparison.shipperRevenueEur, 1500);
    assert.equal(res.comparison.spotMarginEur, 300);
    assert.equal(res.comparison.spotMarginPct, 20.0);

    // Arbitrage vs Internal: 1400 - 1200 = +€200 (Spot is €200 cheaper)
    assert.equal(res.comparison.lowestInternalQuoteEur, 1400);
    assert.equal(res.comparison.arbitrageDeltaEur, 200);
  });

  // 9. Three-Tier Semaphore Rules (D-06)
  it('9. evaluates three-tier operational semaphore (favorable, neutral, unfavorable)', () => {
    // Favorable: margin >= 15% and positive arbitrage
    assert.equal(evaluateSemaphore(20.0, 200), 'favorable');
    // Favorable: large arbitrage (>= €100) even with 12% margin
    assert.equal(evaluateSemaphore(12.0, 150), 'favorable');
    // Favorable: margin >= 15% without internal quote
    assert.equal(evaluateSemaphore(18.0, undefined), 'favorable');

    // Neutral: margin 12% with small arbitrage
    assert.equal(evaluateSemaphore(12.0, 10), 'neutral');
    assert.equal(evaluateSemaphore(14.0, undefined), 'neutral');

    // Unfavorable: margin < 10%
    assert.equal(evaluateSemaphore(8.0, 200), 'unfavorable');
    // Unfavorable: internal carrier is significantly cheaper (arbitrage < -€50)
    assert.equal(evaluateSemaphore(20.0, -80), 'unfavorable');
  });

  // 10. Target Posting Rate & Margin Ceiling Cap (D-08)
  it('10. calculates target posting rate and flags margin ceiling breach', () => {
    const revenue = 1500;
    const thresholdPct = 15.0; // 15% min margin
    const cap = calculateCeilingCap(revenue, thresholdPct);
    assert.equal(cap, 1275); // 1500 * 0.85 = 1275

    // Within cap: spot rate 1200 <= 1275
    const withinCap = 1200 > cap;
    assert.equal(withinCap, false);

    // Exceeds cap: spot rate 1350 > 1275
    const exceedsCap = 1350 > cap;
    assert.equal(exceedsCap, true);
  });

  // 11. 4-Hour Caching & Force Refresh (D-09, D-10)
  it('11. caches corridor benchmarks for 4 hours and refreshes on force=true', async () => {
    inMemoryConfigs.set(companyA, [
      {
        id: 'cfg-1',
        company_id: companyA,
        provider: 'timocom',
        environment: 'sandbox',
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

    let fetchCount = 0;
    mockTimocomAdapter.fetchRateBenchmark = async (_creds, _env, options) => {
      fetchCount++;
      return {
        provider: 'timocom',
        minEur: 1100 + fetchCount * 10,
        avgEur: 1200 + fetchCount * 10,
        maxEur: 1300 + fetchCount * 10,
        ratePerKmEur: 1.5,
        currency: 'EUR',
        sampleCount: 10,
        confidence: 0.95,
        isSimulated: false,
      };
    };

    // First call: populates cache
    const first = await service.getCorridorRateIntelligence(companyA, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
    });
    assert.equal(fetchCount, 1);
    assert.equal(first.benchmark.avgEur, 1210);

    // Second call without force: returns cached response
    const second = await service.getCorridorRateIntelligence(companyA, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
    });
    assert.equal(fetchCount, 1);
    assert.equal(second.benchmark.avgEur, 1210);
    assert.equal(second.metadata.cachedAt, first.metadata.cachedAt);

    // Third call with force=true: triggers fresh provider query
    const third = await service.getCorridorRateIntelligence(companyA, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
      force: true,
    });
    assert.equal(fetchCount, 2);
    assert.equal(third.benchmark.avgEur, 1220);
  });

  // 12. Multi-Tenant Isolation (D-11)
  it('12. isolates benchmarks and caches strictly by company_id', async () => {
    // Configure Company A with Timocom
    inMemoryConfigs.set(companyA, [
      {
        id: 'cfg-A',
        company_id: companyA,
        provider: 'timocom',
        environment: 'sandbox',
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

    // Company B has no providers configured (falls back to simulation)
    inMemoryConfigs.set(companyB, []);

    const resA = await service.getCorridorRateIntelligence(companyA, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
    });
    assert.equal(resA.metadata.isSimulated, false);

    const resB = await service.getCorridorRateIntelligence(companyB, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
    });
    assert.equal(resB.metadata.isSimulated, true);
    assert.ok(resB.metadata.simulationNotice);

    // Verify benchmarks saved under company A are not accessible by company B
    const bBenches = inMemoryBenchmarks.get(companyB) || [];
    assert.equal(bBenches.some((b) => b.company_id === companyA), false);
  });

  // 13. Graceful Stale Fallback on Provider Failure (D-12)
  it('13. retrieves historical PostgreSQL snapshot tagged is_stale: true when external providers fail', async () => {
    inMemoryConfigs.set(companyA, [
      {
        id: 'cfg-1',
        company_id: companyA,
        provider: 'timocom',
        environment: 'production',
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

    // Seed historical benchmark snapshot in PostgreSQL mock
    const pastDate = new Date(Date.now() - 24 * 3600 * 1000);
    const expiresDate = new Date(Date.now() - 20 * 3600 * 1000);
    await mockRepo.saveBenchmark({
      company_id: companyA,
      provider: 'timocom',
      corridor_key: 'DE-80331:FR-75002',
      origin_country: 'DE',
      origin_postal: '80331',
      destination_country: 'FR',
      destination_postal: '75002',
      equipment_type: 'curtainsider',
      distance_km: 875,
      min_eur: 1150,
      avg_eur: 1220,
      max_eur: 1310,
      rate_per_km_eur: 1.3943,
      currency: 'EUR',
      sample_count: 32,
      confidence_score: 0.92,
      resolution: 'exact_postal',
      is_simulated: false,
      raw_payload: {},
      cached_at: pastDate,
      expires_at: expiresDate,
    });

    // Provider experiences full outage (503)
    mockTimocomAdapter.fetchRateBenchmark = async () => {
      throw new Error('503 Service Unavailable: Timocom Gateway Down');
    };

    const res = await service.getCorridorRateIntelligence(companyA, {
      origin: { country: 'DE', postalCode: '80331' },
      destination: { country: 'FR', postalCode: '75002' },
      equipmentType: 'curtainsider',
      force: true, // Force live fetch that fails
    });

    assert.equal(res.metadata.isStale, true);
    assert.ok(res.metadata.staleReason?.includes('historical snapshot'));
    assert.equal(res.benchmark.avgEur, 1220);
    assert.equal(res.benchmark.minEur, 1150);
    assert.equal(res.benchmark.maxEur, 1310);
  });

  // Integration Test: getRateIntelligenceForLoad
  it('14. evaluates load rate intelligence and updates collection record props', async () => {
    const loadId = 'load-999';
    inMemoryRecords.set(`${companyA}:${loadId}`, {
      id: loadId,
      company_id: companyA,
      props: {
        origin_country: 'DE',
        origin_postal: '80331',
        destination_country: 'FR',
        destination_postal: '75002',
        equipment_type: 'curtainsider',
        agreed_rate: 1500,
        carrier_rate: 1300,
        baf_eur: 50,
        accessorials_eur: 50, // All-in internal = 1400
      },
    });

    inMemoryConfigs.set(companyA, [
      {
        id: 'cfg-1',
        company_id: companyA,
        provider: 'timocom',
        environment: 'sandbox',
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

    const res = await service.getRateIntelligenceForLoad(companyA, loadId);
    assert.equal(res.benchmark.avgEur, 1200);
    assert.equal(res.comparison.shipperRevenueEur, 1500);
    assert.equal(res.comparison.lowestInternalQuoteEur, 1400);
    assert.equal(res.comparison.arbitrageDeltaEur, 200);
    assert.equal(res.comparison.semaphore, 'favorable');

    // Verify record props were updated
    const updatedLoad = inMemoryRecords.get(`${companyA}:${loadId}`);
    assert.equal(updatedLoad.props.spot_rate_avg_eur, 1200);
    assert.equal(updatedLoad.props.spot_margin_pct, 20.0);
    assert.equal(updatedLoad.props.spot_arbitrage_delta_eur, 200);
    assert.equal(updatedLoad.props.spot_semaphore, 'favorable');
    assert.equal(updatedLoad.props.spot_recommended_rate_eur, 1200);
    assert.ok(updatedLoad.props.spot_benchmark_updated_at);
  });
});
