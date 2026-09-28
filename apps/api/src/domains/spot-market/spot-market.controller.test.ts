import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCorridorIntelligence,
  getLoadIntelligence,
  refreshLoadIntelligence,
  getBenchmarkHistory,
  publishLoadToSpot,
  withdrawLoadFromSpot,
  getLoadSpotPostings,
} from './spot-market.controller';
import { rateIntelligenceService } from './rate-intelligence.service';
import { spotMarketRepository } from './spot-market.repository';
import { spotPublishingService } from './spot-publishing.service';

test('Spot Market Controller - Rate Intelligence Endpoints', async (t) => {
  const originalGetCorridor = rateIntelligenceService.getCorridorRateIntelligence;
  const originalGetForLoad = rateIntelligenceService.getRateIntelligenceForLoad;
  const originalListHistory = spotMarketRepository.listBenchmarkHistory;
  const originalPublishLoad = spotPublishingService.publishLoadToSpot;
  const originalWithdrawLoad = spotPublishingService.withdrawLoadFromSpot;
  const originalFindPostings = spotMarketRepository.findPostingsByLoad;

  t.after(() => {
    rateIntelligenceService.getCorridorRateIntelligence = originalGetCorridor;
    rateIntelligenceService.getRateIntelligenceForLoad = originalGetForLoad;
    spotMarketRepository.listBenchmarkHistory = originalListHistory;
    spotPublishingService.publishLoadToSpot = originalPublishLoad;
    spotPublishingService.withdrawLoadFromSpot = originalWithdrawLoad;
    spotMarketRepository.findPostingsByLoad = originalFindPostings;
  });

  await t.test('1. getCorridorIntelligence validates query and normalizes ISO country codes', async () => {
    let capturedCompanyId = '';
    let capturedOptions: any = null;

    rateIntelligenceService.getCorridorRateIntelligence = async (companyId, opts) => {
      capturedCompanyId = companyId;
      capturedOptions = opts;
      return {
        corridor: {
          origin: opts.origin,
          destination: opts.destination,
          corridorKey: 'DE:FR',
          distanceKm: 800,
          equipmentType: opts.equipmentType || 'curtainsider',
          resolution: 'country',
        },
        benchmark: {
          minEur: 1100,
          avgEur: 1200,
          maxEur: 1300,
          ratePerKmEur: 1.5,
          currency: 'EUR',
          sampleCount: 1,
          confidence: 0.85,
          providers: [],
        },
        comparison: {
          shipperRevenueEur: 1500,
          spotMarginEur: 300,
          spotMarginPct: 20,
          semaphore: 'favorable',
          recommendedPostRateEur: 1200,
          maxTenderCapEur: 1275,
          ceilingBreached: false,
        },
        metadata: {
          isSimulated: true,
          isStale: false,
          cachedAt: new Date().toISOString(),
          expiresAt: new Date().toISOString(),
        },
      };
    };

    const req: any = {
      user: { company_id: 'test-company-1' },
      query: {
        originCountry: 'de',
        destCountry: 'fr',
        equipmentType: 'reefer',
        shipperRevenue: '1500',
        baseRatePerKm: '1.65',
      },
    };

    let status = 0;
    let jsonBody: any = null;
    const res: any = {
      status: (s: number) => {
        status = s;
        return res;
      },
      json: (b: any) => {
        jsonBody = b;
        return res;
      },
    };

    await getCorridorIntelligence(req, res, () => {});

    assert.equal(status, 200);
    assert.equal(capturedCompanyId, 'test-company-1');
    assert.equal(capturedOptions.origin.country, 'DE');
    assert.equal(capturedOptions.destination.country, 'FR');
    assert.equal(capturedOptions.equipmentType, 'reefer');
    assert.equal(capturedOptions.shipperRevenueEur, 1500);
    assert.equal(capturedOptions.baseRateOverride, 1.65);
    assert.ok(jsonBody.intelligence);
  });

  await t.test('2. getLoadIntelligence calls service for load with query parameters', async () => {
    let capturedLoadId = '';
    let capturedOpts: any = null;

    rateIntelligenceService.getRateIntelligenceForLoad = async (companyId, loadId, opts) => {
      capturedLoadId = loadId;
      capturedOpts = opts;
      return {
        corridor: {
          origin: { country: 'DE' },
          destination: { country: 'PL' },
          corridorKey: 'DE:PL',
          distanceKm: 600,
          equipmentType: 'curtainsider',
          resolution: 'country',
        },
        benchmark: {
          minEur: 900,
          avgEur: 950,
          maxEur: 1000,
          ratePerKmEur: 1.58,
          currency: 'EUR',
          sampleCount: 1,
          confidence: 0.9,
          providers: [],
        },
        comparison: {
          shipperRevenueEur: 1200,
          spotMarginEur: 250,
          spotMarginPct: 20.83,
          semaphore: 'favorable',
          recommendedPostRateEur: 950,
          maxTenderCapEur: 1020,
          ceilingBreached: false,
        },
        metadata: {
          isSimulated: true,
          isStale: false,
          cachedAt: new Date().toISOString(),
          expiresAt: new Date().toISOString(),
        },
      };
    };

    const req: any = {
      user: { company_id: 'test-company-1' },
      params: { loadId: 'load-xyz-123' },
      query: {
        force: 'true',
        baseRatePerKm: '1.75',
      },
    };

    let status = 0;
    let jsonBody: any = null;
    const res: any = {
      status: (s: number) => {
        status = s;
        return res;
      },
      json: (b: any) => {
        jsonBody = b;
        return res;
      },
    };

    await getLoadIntelligence(req, res, () => {});

    assert.equal(status, 200);
    assert.equal(capturedLoadId, 'load-xyz-123');
    assert.equal(capturedOpts.force, true);
    assert.equal(capturedOpts.baseRateOverride, 1.75);
    assert.ok(jsonBody.intelligence);
  });

  await t.test('3. refreshLoadIntelligence forces force: true', async () => {
    let capturedOpts: any = null;

    rateIntelligenceService.getRateIntelligenceForLoad = async (companyId, loadId, opts) => {
      capturedOpts = opts;
      return {
        corridor: {
          origin: { country: 'DE' },
          destination: { country: 'PL' },
          corridorKey: 'DE:PL',
          distanceKm: 600,
          equipmentType: 'curtainsider',
          resolution: 'country',
        },
        benchmark: {
          minEur: 900,
          avgEur: 950,
          maxEur: 1000,
          ratePerKmEur: 1.58,
          currency: 'EUR',
          sampleCount: 1,
          confidence: 0.9,
          providers: [],
        },
        comparison: {
          shipperRevenueEur: 1200,
          spotMarginEur: 250,
          spotMarginPct: 20.83,
          semaphore: 'favorable',
          recommendedPostRateEur: 950,
          maxTenderCapEur: 1020,
          ceilingBreached: false,
        },
        metadata: {
          isSimulated: true,
          isStale: false,
          cachedAt: new Date().toISOString(),
          expiresAt: new Date().toISOString(),
        },
      };
    };

    const req: any = {
      user: { company_id: 'test-company-1' },
      params: { loadId: 'load-xyz-123' },
      body: {},
      query: {},
    };

    let status = 0;
    let jsonBody: any = null;
    const res: any = {
      status: (s: number) => {
        status = s;
        return res;
      },
      json: (b: any) => {
        jsonBody = b;
        return res;
      },
    };

    await refreshLoadIntelligence(req, res, () => {});

    assert.equal(status, 200);
    assert.equal(capturedOpts.force, true);
    assert.ok(jsonBody.intelligence);
  });

  await t.test('4. getBenchmarkHistory validates query and calls repository', async () => {
    let capturedKey = '';
    let capturedEquip = '';
    let capturedLimit = 0;

    spotMarketRepository.listBenchmarkHistory = async (companyId, key, equip, limit) => {
      capturedKey = key;
      capturedEquip = equip || '';
      capturedLimit = limit ?? 50;
      return [
        {
          id: 'bench-1',
          company_id: companyId,
          load_id: null,
          provider: 'simulated',
          corridor_key: key,
          origin_country: 'DE',
          origin_postal: null,
          origin_city: null,
          destination_country: 'FR',
          destination_postal: null,
          destination_city: null,
          equipment_type: equip || 'curtainsider',
          distance_km: 800,
          min_eur: 1100,
          avg_eur: 1200,
          max_eur: 1300,
          rate_per_km_eur: 1.5,
          currency: 'EUR',
          sample_count: 1,
          confidence_score: 0.85,
          resolution: 'country',
          is_simulated: true,
          raw_payload: {},
          cached_at: new Date(),
          expires_at: new Date(),
          created_at: new Date(),
        },
      ];
    };

    const req: any = {
      user: { company_id: 'test-company-1' },
      query: {
        corridorKey: 'DE:FR',
        equipmentType: 'box',
        limit: '25',
      },
    };

    let status = 0;
    let jsonBody: any = null;
    const res: any = {
      status: (s: number) => {
        status = s;
        return res;
      },
      json: (b: any) => {
        jsonBody = b;
        return res;
      },
    };

    await getBenchmarkHistory(req, res, () => {});

    assert.equal(status, 200);
    assert.equal(capturedKey, 'DE:FR');
    assert.equal(capturedEquip, 'box');
    assert.equal(capturedLimit, 25);
    assert.equal(jsonBody.history.length, 1);
  });

  await t.test('5. publishLoadToSpot validates payload and calls publishing service', async () => {
    let capturedCompanyId = '';
    let capturedLoadId = '';
    let capturedPayload: any = null;

    spotPublishingService.publishLoadToSpot = async (companyId, loadId, payload) => {
      capturedCompanyId = companyId;
      capturedLoadId = loadId;
      capturedPayload = payload;
      return {
        success: true,
        status: 'published',
        postings: [
          {
            id: 'post-1',
            companyId,
            loadId,
            provider: 'timocom',
            externalOfferId: 'tim-123',
            status: 'active',
            offerRateEur: 1200,
            currency: 'EUR',
            publishedAt: new Date().toISOString(),
          } as any,
        ],
        spotPostedRateEur: 1200,
      };
    };

    const req: any = {
      user: { company_id: 'test-company-1' },
      params: { loadId: 'load-abc-999' },
      body: {
        providers: ['timocom'],
        overridePriceEur: 1250,
      },
    };

    let status = 0;
    let jsonBody: any = null;
    const res: any = {
      status: (s: number) => {
        status = s;
        return res;
      },
      json: (b: any) => {
        jsonBody = b;
        return res;
      },
    };

    await publishLoadToSpot(req, res, () => {});

    assert.equal(status, 200);
    assert.equal(capturedCompanyId, 'test-company-1');
    assert.equal(capturedLoadId, 'load-abc-999');
    assert.deepEqual(capturedPayload.providers, ['timocom']);
    assert.equal(capturedPayload.overridePriceEur, 1250);
    assert.equal(jsonBody.result.success, true);
    assert.equal(jsonBody.result.postings.length, 1);
  });

  await t.test('6. withdrawLoadFromSpot validates payload and calls service to withdraw', async () => {
    let capturedCompanyId = '';
    let capturedLoadId = '';
    let capturedReason: string | undefined = '';

    spotPublishingService.withdrawLoadFromSpot = async (companyId, loadId, reason) => {
      capturedCompanyId = companyId;
      capturedLoadId = loadId;
      capturedReason = reason;
      return {
        success: true,
        withdrawnCount: 2,
      };
    };

    const req: any = {
      user: { company_id: 'test-company-1' },
      params: { loadId: 'load-abc-999' },
      body: {
        reason: 'tender_accepted_internally',
      },
    };

    let status = 0;
    let jsonBody: any = null;
    const res: any = {
      status: (s: number) => {
        status = s;
        return res;
      },
      json: (b: any) => {
        jsonBody = b;
        return res;
      },
    };

    await withdrawLoadFromSpot(req, res, () => {});

    assert.equal(status, 200);
    assert.equal(capturedCompanyId, 'test-company-1');
    assert.equal(capturedLoadId, 'load-abc-999');
    assert.equal(capturedReason, 'tender_accepted_internally');
    assert.equal(jsonBody.result.withdrawnCount, 2);
  });

  await t.test('7. getLoadSpotPostings returns active postings from repository', async () => {
    let capturedCompanyId = '';
    let capturedLoadId = '';

    spotMarketRepository.findPostingsByLoad = async (companyId, loadId) => {
      capturedCompanyId = companyId;
      capturedLoadId = loadId;
      return [
        {
          id: 'post-1',
          company_id: companyId,
          load_id: loadId,
          provider: 'timocom',
          external_offer_id: 'tim-1',
          status: 'active',
          offer_rate_eur: 1200,
          currency: 'EUR',
          published_at: new Date(),
          withdrawn_at: null,
          created_at: new Date(),
          updated_at: new Date(),
        } as any,
      ];
    };

    const req: any = {
      user: { company_id: 'test-company-1' },
      params: { loadId: 'load-abc-999' },
    };

    let status = 0;
    let jsonBody: any = null;
    const res: any = {
      status: (s: number) => {
        status = s;
        return res;
      },
      json: (b: any) => {
        jsonBody = b;
        return res;
      },
    };

    await getLoadSpotPostings(req, res, () => {});

    assert.equal(status, 200);
    assert.equal(capturedCompanyId, 'test-company-1');
    assert.equal(capturedLoadId, 'load-abc-999');
    assert.equal(jsonBody.postings.length, 1);
    assert.equal(jsonBody.postings[0].id, 'post-1');
  });
});

