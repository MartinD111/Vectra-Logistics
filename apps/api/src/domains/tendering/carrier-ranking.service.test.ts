import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { carrierRankingService } from './carrier-ranking.service';
import { tenderingRepository } from './tendering.repository';
import { db } from '../../core/db';
import { CandidateCarrierQuote, RankCarriersResponse } from './tendering.types';

describe('CarrierRankingService', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  const mockCarriers: CandidateCarrierQuote[] = [
    {
      carrierId: 'c-reefer',
      carrierName: 'ColdChain Express',
      scac: 'COLD',
      quotedRateEur: 1200.0,
      equipmentTypes: ['reefer'],
      adrCertified: true,
      lifetimeVolume: 20,
      onboardedAt: '2026-01-10T00:00:00Z',
    },
    {
      carrierId: 'c-dryvan',
      carrierName: 'DryVan Logistics',
      scac: 'DRYV',
      quotedRateEur: 950.0,
      equipmentTypes: ['curtainsider', 'dry_van'],
      adrCertified: false,
      lifetimeVolume: 45,
      onboardedAt: '2026-02-15T00:00:00Z',
    },
  ];

  describe('Pre-filtering (D-15)', () => {
    it('filters carriers by required equipment type and ADR certification in repository', async () => {
      mock.method(db, 'query', async () => {
        return {
          rows: [
            {
              id: 'c-1',
              props: {
                name: 'Reefer Express',
                status: 'active',
                equipment_types: ['reefer'],
                adr_certified: true,
                base_rate_eur: 1300,
              },
              created_at: new Date('2026-01-01'),
            },
            {
              id: 'c-2',
              props: {
                name: 'Standard Curtains',
                status: 'active',
                equipment_types: ['curtainsider'],
                adr_certified: false,
                base_rate_eur: 1000,
              },
              created_at: new Date('2026-01-02'),
            },
            {
              id: 'c-3',
              props: {
                name: 'Suspended Carrier',
                status: 'suspended',
                equipment_types: ['reefer'],
                adr_certified: true,
                base_rate_eur: 1100,
              },
              created_at: new Date('2026-01-03'),
            },
          ],
        };
      });

      // 1. Filter for reefer + ADR
      const reeferAdr = await tenderingRepository.findEligibleCarriers('comp-1', {
        equipmentType: 'reefer',
        adrRequired: true,
      });
      assert.equal(reeferAdr.length, 1);
      assert.equal(reeferAdr[0].carrierId, 'c-1');

      // 2. Filter for curtainsider (no ADR needed)
      const curtains = await tenderingRepository.findEligibleCarriers('comp-1', {
        equipmentType: 'curtainsider',
        adrRequired: false,
      });
      assert.equal(curtains.length, 1);
      assert.equal(curtains[0].carrierId, 'c-2');
    });
  });

  describe('Ranking, Caching & Invalidation (D-12)', () => {
    it('queries engine, caches result for 15 minutes, and invalidates on request', async () => {
      let engineCallCount = 0;

      mock.method(tenderingRepository, 'findEligibleCarriers', async () => mockCarriers);
      mock.method(tenderingRepository, 'getCarrierLifetimeStats', async () => new Map());
      mock.method(tenderingRepository, 'getCarrierHistoricalEvents', async () => []);

      mock.method(axios, 'post', async () => {
        engineCallCount++;
        return {
          data: {
            load_id: 'load-cache-test-01',
            corridor: 'DE-FR',
            exploration_triggered: false,
            ranked_carriers: [
              {
                carrier_id: 'c-dryvan',
                carrier_name: 'DryVan Logistics',
                scac: 'DRYV',
                rank: 1,
                composite_score: 91.5,
                sub_scores: { on_time_score: 88, acceptance_score: 92, cost_score: 96 },
                is_exploration: false,
                disqualified: false,
                disqualification_reason: null,
                metrics_summary: {
                  total_tenders: 12,
                  accepted_tenders: 11,
                  acceptance_rate: 0.917,
                  completed_loads: 10,
                  on_time_deliveries: 9,
                  on_time_rate: 0.9,
                  lane_experience_count: 4,
                },
              },
            ],
          } as RankCarriersResponse,
        };
      });

      // First ranking call: should hit engine
      const res1 = await carrierRankingService.rankCarriersForLoad('comp-cache', {
        loadId: 'load-cache-test-01',
        targetRateEur: 1000.0,
      });

      assert.equal(engineCallCount, 1);
      assert.equal(res1.load_id, 'load-cache-test-01');
      assert.equal(res1.ranked_carriers.length, 1);
      assert.equal(res1.ranked_carriers[0].rank, 1);

      // Second ranking call: should hit cache, NOT engine
      const res2 = await carrierRankingService.rankCarriersForLoad('comp-cache', {
        loadId: 'load-cache-test-01',
        targetRateEur: 1000.0,
      });

      assert.equal(engineCallCount, 1, 'Engine should not be called when cache is fresh');
      assert.equal(res2.load_id, 'load-cache-test-01');

      // Invalidate cache
      await carrierRankingService.invalidateCarrierCache('comp-cache', 'DRYV');

      // Third ranking call: should re-query engine
      const res3 = await carrierRankingService.rankCarriersForLoad('comp-cache', {
        loadId: 'load-cache-test-01',
        targetRateEur: 1000.0,
      });

      assert.equal(engineCallCount, 2, 'Engine should be called after cache invalidation');
      assert.equal(res3.load_id, 'load-cache-test-01');
    });

    it('falls back to resilient heuristic ranking when matching engine is unreachable', async () => {
      mock.method(tenderingRepository, 'findEligibleCarriers', async () => mockCarriers);
      mock.method(tenderingRepository, 'getCarrierLifetimeStats', async () => new Map());
      mock.method(tenderingRepository, 'getCarrierHistoricalEvents', async () => []);

      // Simulate network / 502 error from Python engine
      mock.method(axios, 'post', async () => {
        throw new Error('Connection refused to http://matching-engine:8000');
      });

      const res = await carrierRankingService.rankCarriersForLoad('comp-fallback', {
        loadId: 'load-fallback-test',
        targetRateEur: 1000.0,
      });

      assert.equal(res.load_id, 'load-fallback-test');
      assert.equal(res.ranked_carriers.length, 2);
      // Cheaper rate (c-dryvan at 950 vs c-reefer at 1200) should be rank 1
      assert.equal(res.ranked_carriers[0].carrier_id, 'c-dryvan');
      assert.equal(res.ranked_carriers[0].rank, 1);
      assert.equal(res.ranked_carriers[1].carrier_id, 'c-reefer');
      assert.equal(res.ranked_carriers[1].rank, 2);
    });

    it('merges caller quote overrides and custom candidates cleanly', async () => {
      mock.method(tenderingRepository, 'findEligibleCarriers', async () => [mockCarriers[0]]);
      mock.method(tenderingRepository, 'getCarrierLifetimeStats', async () => new Map());
      mock.method(tenderingRepository, 'getCarrierHistoricalEvents', async () => []);

      let sentPayload: any = null;
      mock.method(axios, 'post', async (url: string, payload: any) => {
        sentPayload = payload;
        return {
          data: {
            load_id: payload.load_id,
            exploration_triggered: false,
            ranked_carriers: [],
          },
        };
      });

      await carrierRankingService.rankCarriersForLoad('comp-quotes', {
        loadId: 'load-quotes-test',
        targetRateEur: 1100.0,
        quotes: [
          {
            carrierId: 'c-reefer',
            quotedRateEur: 1050.0, // Overriding 1200 with 1050
          },
          {
            carrierId: 'c-spot-carrier',
            carrierName: 'Spot Express',
            quotedRateEur: 980.0,
          },
        ],
      });

      assert.ok(sentPayload);
      assert.equal(sentPayload.candidates.length, 2);
      const reefer = sentPayload.candidates.find((c: any) => c.carrier_id === 'c-reefer');
      assert.equal(reefer.quoted_rate_eur, 1050.0);
      const spot = sentPayload.candidates.find((c: any) => c.carrier_id === 'c-spot-carrier');
      assert.equal(spot.quoted_rate_eur, 980.0);
    });
  });
});
