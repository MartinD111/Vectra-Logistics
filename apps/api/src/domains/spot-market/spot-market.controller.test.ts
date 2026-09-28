import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCorridorIntelligence,
  getLoadIntelligence,
  refreshLoadIntelligence,
  getBenchmarkHistory,
} from './spot-market.controller';
import { rateIntelligenceService } from './rate-intelligence.service';
import { spotMarketRepository } from './spot-market.repository';

test('Spot Market Controller - Rate Intelligence Endpoints', async (t) => {
  const originalGetCorridor = rateIntelligenceService.getCorridorRateIntelligence;
  const originalGetForLoad = rateIntelligenceService.getRateIntelligenceForLoad;
  const originalListHistory = spotMarketRepository.listBenchmarkHistory;

  t.after(() => {
    rateIntelligenceService.getCorridorRateIntelligence = originalGetCorridor;
    rateIntelligenceService.getRateIntelligenceForLoad = originalGetForLoad;
    spotMarketRepository.listBenchmarkHistory = originalListHistory;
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
});
