import { describe, it, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { LoadTender, RankingPreset, RankingWeights, RankingProfile } from './tendering.types';
import { RANKING_PRESETS, resolveAndNormalizeWeights } from './tendering.constants';
import { StartWaterfallSchema } from './dto/waterfall.dto';
import { waterfallTenderingService } from './waterfall.service';
import { carrierRankingService } from './carrier-ranking.service';
import { recordsRepository } from '../records/records.repository';
import { edi204Service } from '../edi/edi204.service';
import { db } from '../../core/db';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import type { PoolClient } from 'pg';
import * as outbox from '../../core/events/outbox';
import { dispatchPacketService } from './dispatch-packet.service';

describe('Phase 93: Tendering Schema, Ranking Config & Bridge Suite', () => {
  beforeEach(() => {
    mock.method(tenderingWorker, 'scheduleTenderTimeout', async () => ({ id: 'mock-job-id' }));
    mock.method(db, 'connect', async () => ({
      query: (sql: string, values: unknown[]) => db.query(sql, values),
      release: () => undefined,
    }) as unknown as PoolClient);
    mock.method(recordsRepository, 'lockRecord', async (_client: PoolClient, id: string, companyId: string) => recordsRepository.findRecord(id, companyId));
    mock.method(outbox, 'insertDurableEvent', async () => 'outbox-phase93-test');
    mock.method(dispatchPacketService, 'generateAndTransmitPacket', async () => ({}));
  });
  afterEach(() => mock.restoreAll());
  describe('Task 93-01: Migration & Schema Contract', () => {
    it('verifies 087_tendering_edi_correlation.sql migration file exists and is valid', () => {
      const candidates = [
        path.join(__dirname, '../../../../../database/migrations/087_tendering_edi_correlation.sql'),
        path.join(process.cwd(), 'database/migrations/087_tendering_edi_correlation.sql'),
        path.join(process.cwd(), '../database/migrations/087_tendering_edi_correlation.sql'),
      ];
      const migrationPath = candidates.find((p) => fs.existsSync(p)) || candidates[0];
      assert.ok(fs.existsSync(migrationPath), `Migration 087 must exist on disk (checked ${candidates.join(', ')})`);

      const sqlContent = fs.readFileSync(migrationPath, 'utf8');
      assert.match(
        sqlContent,
        /CREATE TABLE IF NOT EXISTS load_tenders/,
        'Must contain idempotent CREATE TABLE IF NOT EXISTS load_tenders'
      );
      assert.match(
        sqlContent,
        /ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_204_transaction_id UUID REFERENCES edi_transactions\(id\) ON DELETE SET NULL/,
        'Must contain edi_204_transaction_id with FK to edi_transactions'
      );
      assert.match(
        sqlContent,
        /ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_990_transaction_id UUID REFERENCES edi_transactions\(id\) ON DELETE SET NULL/,
        'Must contain edi_990_transaction_id with FK to edi_transactions'
      );
      assert.match(
        sqlContent,
        /ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS dispatch_channel TEXT NOT NULL DEFAULT 'edi'/,
        'Must contain dispatch_channel column'
      );
      assert.match(
        sqlContent,
        /ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_score NUMERIC\(5,2\)/,
        'Must contain ranking_score column'
      );
      assert.match(
        sqlContent,
        /ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_sub_scores JSONB/,
        'Must contain ranking_sub_scores JSONB column'
      );
      assert.match(
        sqlContent,
        /ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_preset TEXT/,
        'Must contain ranking_preset column'
      );
      assert.match(
        sqlContent,
        /CREATE INDEX IF NOT EXISTS idx_load_tenders_edi_204 ON load_tenders \(edi_204_transaction_id\)/,
        'Must contain index for edi_204_transaction_id'
      );
      assert.match(
        sqlContent,
        /CREATE INDEX IF NOT EXISTS idx_load_tenders_edi_990 ON load_tenders \(edi_990_transaction_id\)/,
        'Must contain index for edi_990_transaction_id'
      );
    });

    it('verifies LoadTender and Ranking interfaces contract', () => {
      const mockWeights: RankingWeights = {
        weight_on_time: 0.40,
        weight_acceptance: 0.35,
        weight_cost: 0.25,
      };

      const mockProfile: RankingProfile = {
        preset: 'balanced',
        weights: mockWeights,
      };

      const mockTender: LoadTender = {
        id: 'tender-123',
        company_id: 'company-456',
        load_id: 'load-789',
        rank_order: 1,
        status: 'offered',
        offered_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 30 * 60000).toISOString(),
        timeout_minutes: 30,
        edi_204_transaction_id: 'tx-204-abc',
        edi_990_transaction_id: null,
        dispatch_channel: 'edi',
        ranking_score: 87.5,
        ranking_sub_scores: {
          on_time_score: 90,
          acceptance_score: 85,
          cost_score: 88,
        },
        ranking_preset: mockProfile.preset,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      assert.equal(mockTender.edi_204_transaction_id, 'tx-204-abc');
      assert.equal(mockTender.dispatch_channel, 'edi');
      assert.equal(mockTender.ranking_preset, 'balanced');
      assert.equal(mockTender.ranking_score, 87.5);
      assert.equal(mockTender.ranking_sub_scores?.on_time_score, 90);
    });
  });

  describe('Task 93-02: Ranking Preset Normalizer & Presets', () => {
    it('resolves all standard ranking presets with canonical weights (D-01)', () => {
      const balanced = resolveAndNormalizeWeights('balanced');
      assert.equal(balanced.preset, 'balanced');
      assert.deepEqual(balanced.weights, {
        weight_on_time: 0.40,
        weight_acceptance: 0.35,
        weight_cost: 0.25,
      });

      const cost = resolveAndNormalizeWeights('cost');
      assert.equal(cost.preset, 'cost');
      assert.deepEqual(cost.weights, {
        weight_on_time: 0.20,
        weight_acceptance: 0.20,
        weight_cost: 0.60,
      });

      const reliability = resolveAndNormalizeWeights('reliability');
      assert.equal(reliability.preset, 'reliability');
      assert.deepEqual(reliability.weights, {
        weight_on_time: 0.50,
        weight_acceptance: 0.40,
        weight_cost: 0.10,
      });

      const speed = resolveAndNormalizeWeights('speed');
      assert.equal(speed.preset, 'speed');
      assert.deepEqual(speed.weights, {
        weight_on_time: 0.30,
        weight_acceptance: 0.60,
        weight_cost: 0.10,
      });
    });

    it('normalizes custom slider weights that sum to non-1.0 (D-02)', () => {
      // Inputs summing to 10
      const custom1 = resolveAndNormalizeWeights('custom', {
        weight_on_time: 2,
        weight_acceptance: 2,
        weight_cost: 6,
      });
      assert.equal(custom1.preset, 'custom');
      assert.equal(custom1.weights.weight_on_time, 0.20);
      assert.equal(custom1.weights.weight_acceptance, 0.20);
      assert.equal(custom1.weights.weight_cost, 0.60);

      // CamelCase input summing to 100
      const custom2 = resolveAndNormalizeWeights('custom', {
        weightOnTime: 50,
        weightAcceptance: 25,
        weightCost: 25,
      });
      assert.equal(custom2.preset, 'custom');
      assert.equal(custom2.weights.weight_on_time, 0.50);
      assert.equal(custom2.weights.weight_acceptance, 0.25);
      assert.equal(custom2.weights.weight_cost, 0.25);
    });

    it('falls back to balanced preset when weights sum to zero or are missing', () => {
      const fallbackZero = resolveAndNormalizeWeights('custom', {
        weight_on_time: 0,
        weight_acceptance: 0,
        weight_cost: 0,
      });
      assert.equal(fallbackZero.preset, 'balanced');
      assert.deepEqual(fallbackZero.weights, RANKING_PRESETS.balanced);

      const fallbackUnknown = resolveAndNormalizeWeights('unknown_preset');
      assert.equal(fallbackUnknown.preset, 'balanced');
      assert.deepEqual(fallbackUnknown.weights, RANKING_PRESETS.balanced);
    });

    it('validates StartWaterfallSchema', () => {
      const validPayload = {
        rankingPreset: 'speed',
        timeoutMinutes: 20,
        equipmentRequired: 'curtainsider',
        adrRequired: true,
      };
      const parsed = StartWaterfallSchema.safeParse(validPayload);
      assert.ok(parsed.success);

      const invalidPayload = {
        timeoutMinutes: -5, // Negative timeout
      };
      const invalidParsed = StartWaterfallSchema.safeParse(invalidPayload);
      assert.ok(!invalidParsed.success);
    });
  });

  describe('Task 93-02: startWaterfall Integration & Outbound EDI 204 Bridge', () => {
    it('persists ranking profile, records ranking audit columns, and triggers EDI 204', async () => {
      const companyId = 'co-test-101';
      const loadId = 'load-test-202';
      const carrierId = 'carrier-test-303';
      const carrierScac = 'TEST';

      // Mock Load record
      let savedProps: Record<string, any> = {
        load_number: 'LD-93001',
        status: 'draft',
      };

      const origFindRecord = recordsRepository.findRecord;
      const origUpdateRecord = recordsRepository.updateRecord;
      const origRankCarriers = carrierRankingService.rankCarriersForLoad;
      const origQuery = db.query;
      const origGenerate204 = edi204Service.generateOutbound204;

      try {
        recordsRepository.findRecord = async (id: string, compId: string) => {
          if (id === loadId) {
            return {
              id: loadId,
              company_id: companyId,
              collection_id: 'col-loads',
              parent_record_id: null,
              props: { ...savedProps },
              created_by: null,
              archived_at: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            } as any;
          }
          if (id === carrierId) {
            return {
              id: carrierId,
              company_id: companyId,
              collection_id: 'col-carriers',
              parent_record_id: null,
              props: {
                scac: carrierScac,
                edi_enabled: true,
                preferred_channel: 'edi',
                tender_timeout_minutes: 25,
              },
              created_by: null,
              archived_at: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            } as any;
          }
          return null;
        };

        recordsRepository.updateRecord = async (id: string, compId: string, data: any) => {
          savedProps = { ...savedProps, ...data.props };
          return { id, company_id: compId, props: savedProps } as any;
        };

        carrierRankingService.rankCarriersForLoad = async (compId: string, opts: any) => {
          return {
            load_id: opts.loadId,
            corridor: 'Koper-Munich',
            exploration_triggered: false,
            ranked_carriers: [
              {
                carrier_id: carrierId,
                carrier_name: 'Test Carrier Express',
                scac: carrierScac,
                rank: 1,
                composite_score: 91.5,
                sub_scores: {
                  on_time_score: 95.0,
                  acceptance_score: 90.0,
                  cost_score: 88.0,
                },
                is_exploration: false,
                disqualified: false,
                disqualification_reason: null,
                metrics_summary: {} as any,
              },
            ],
          };
        };

        let insertedTenderData: any = null;
        let updatedTenderEdiId: string | null = null;

        db.query = (async (text: string, params?: any[]) => {
          if (text.includes('SELECT * FROM load_tenders')) {
            return { rows: [] }; // No existing tenders
          }
          if (text.includes('INSERT INTO load_tenders')) {
            insertedTenderData = {
              id: 'tender-phase93-1',
              company_id: params![0],
              load_id: params![1],
              carrier_id: params![2],
              carrier_scac: params![3],
              rank_order: params![4],
              status: 'offered',
              expires_at: params![5],
              timeout_minutes: params![6],
              ranking_score: params![7],
              ranking_sub_scores: JSON.parse(params![8]),
              ranking_preset: params![9],
              dispatch_channel: params![10],
            };
            return { rows: [insertedTenderData] };
          }
          if (text.includes('UPDATE load_tenders SET edi_204_transaction_id')) {
            assert.deepEqual(params?.slice(1), ['tender-phase93-1', companyId]);
            updatedTenderEdiId = params![0];
            insertedTenderData.edi_204_transaction_id = params![0];
            return { rows: [insertedTenderData] };
          }
          if (text.includes('UPDATE load_tenders SET bullmq_job_id')) {
            return { rows: [] };
          }
          return { rows: [] };
        }) as any;

        let ediGeneratedWithScac = '';
        edi204Service.generateOutbound204 = async (compId: string, lId: string, opts: any) => {
          ediGeneratedWithScac = opts.carrierScac;
          return {
            success: true,
            transaction_id: 'tx-edi-204-phase93',
            control_number: '1234',
            raw_edi: 'ISA*...',
            load_id: lId,
            load_number: 'LD-93001',
            carrier_scac: opts.carrierScac,
          } as any;
        };

        // Execute startWaterfall with Cost preset
        const result = await waterfallTenderingService.startWaterfall(companyId, loadId, {
          rankingPreset: 'cost',
        });

        assert.equal(result.status, 'offered');
        assert.ok(result.tender);
        assert.equal(result.tender.id, 'tender-phase93-1');
        assert.equal(result.tender.ranking_preset, 'cost');
        assert.equal(result.tender.ranking_score, 91.5);
        assert.equal(result.tender.dispatch_channel, 'edi');
        assert.equal(result.tender.edi_204_transaction_id, 'tx-edi-204-phase93');
        assert.equal(ediGeneratedWithScac, carrierScac);

        // Verify load props persisted ranking profile (D-03)
        assert.equal(savedProps.ranking_profile.preset, 'cost');
        assert.equal(savedProps.tender_status, 'tendered');
        // Correlation belongs to the tenant-scoped tender row; the load links its active tender.
        assert.equal(updatedTenderEdiId, 'tx-edi-204-phase93');
        assert.equal(savedProps.active_tender_id, result.tender.id);
        assert.equal(savedProps.edi_204_transaction_id, null);
      } finally {
        recordsRepository.findRecord = origFindRecord;
        recordsRepository.updateRecord = origUpdateRecord;
        carrierRankingService.rankCarriersForLoad = origRankCarriers;
        db.query = origQuery;
        edi204Service.generateOutbound204 = origGenerate204;
      }
    });

    it('resiliently catches EDI 204 errors and saves error_message without failing tender creation (D-06)', async () => {
      const companyId = 'co-test-101';
      const loadId = 'load-test-202';
      const carrierId = 'carrier-test-303';
      const carrierScac = 'ERRCARRIER';

      let savedProps: Record<string, any> = {};

      const origFindRecord = recordsRepository.findRecord;
      const origUpdateRecord = recordsRepository.updateRecord;
      const origRankCarriers = carrierRankingService.rankCarriersForLoad;
      const origQuery = db.query;
      const origGenerate204 = edi204Service.generateOutbound204;

      try {
        recordsRepository.findRecord = async (id: string) => {
          if (id === loadId) {
            return { id: loadId, company_id: companyId, props: savedProps } as any;
          }
          if (id === carrierId) {
            return {
              id: carrierId,
              company_id: companyId,
              props: { scac: carrierScac, preferred_channel: 'edi' },
            } as any;
          }
          return null;
        };

        recordsRepository.updateRecord = async (id: string, compId: string, data: any) => {
          savedProps = { ...savedProps, ...data.props };
          return { id, props: savedProps } as any;
        };

        carrierRankingService.rankCarriersForLoad = async () => ({
          load_id: loadId,
          corridor: 'Koper-Munich',
          exploration_triggered: false,
          ranked_carriers: [
            {
              carrier_id: carrierId,
              carrier_name: 'Faulty EDI Carrier',
              scac: carrierScac,
              rank: 1,
              composite_score: 80.0,
              sub_scores: { on_time_score: 80, acceptance_score: 80, cost_score: 80 },
              is_exploration: false,
              disqualified: false,
              disqualification_reason: null,
              metrics_summary: {} as any,
            },
          ],
        });

        let recordedErrorMessage: string | null = null;
        const tenderRecord: any = {
          id: 'tender-err-1',
          company_id: companyId,
          load_id: loadId,
          status: 'offered',
          ranking_preset: 'balanced',
          dispatch_channel: 'edi',
        };

        db.query = (async (text: string, params?: any[]) => {
          if (text.includes('SELECT * FROM load_tenders')) {
            return { rows: [] };
          }
          if (text.includes('INSERT INTO load_tenders')) {
            return { rows: [tenderRecord] };
          }
          if (text.includes('UPDATE load_tenders SET error_message')) {
            recordedErrorMessage = params![0];
            tenderRecord.error_message = params![0];
            return { rows: [tenderRecord] };
          }
          return { rows: [] };
        }) as any;

        // Force EDI failure
        edi204Service.generateOutbound204 = async () => {
          throw new Error('ISA envelope validation failed for test carrier');
        };

        const result = await waterfallTenderingService.startWaterfall(companyId, loadId);

        // Waterfall successfully offered despite EDI generation failure
        assert.equal(result.status, 'offered');
        assert.ok(result.tender);
        assert.match(
          recordedErrorMessage || '',
          /ISA envelope validation failed/,
          'Error message must be recorded on load_tenders'
        );
      } finally {
        recordsRepository.findRecord = origFindRecord;
        recordsRepository.updateRecord = origUpdateRecord;
        carrierRankingService.rankCarriersForLoad = origRankCarriers;
        db.query = origQuery;
        edi204Service.generateOutbound204 = origGenerate204;
      }
    });

    it('routes non-EDI carrier to email dispatch channel without generating EDI 204 (D-05)', async () => {
      const companyId = 'co-test-101';
      const loadId = 'load-test-202';
      const carrierId = 'carrier-non-edi-404';

      let savedProps: Record<string, any> = {};

      const origFindRecord = recordsRepository.findRecord;
      const origUpdateRecord = recordsRepository.updateRecord;
      const origRankCarriers = carrierRankingService.rankCarriersForLoad;
      const origQuery = db.query;
      const origGenerate204 = edi204Service.generateOutbound204;

      try {
        recordsRepository.findRecord = async (id: string) => {
          if (id === loadId) {
            return { id: loadId, company_id: companyId, props: savedProps } as any;
          }
          if (id === carrierId) {
            return {
              id: carrierId,
              company_id: companyId,
              props: {
                preferred_channel: 'email',
                edi_enabled: false,
              },
            } as any;
          }
          return null;
        };

        recordsRepository.updateRecord = async (id: string, compId: string, data: any) => {
          savedProps = { ...savedProps, ...data.props };
          return { id, props: savedProps } as any;
        };

        carrierRankingService.rankCarriersForLoad = async () => ({
          load_id: loadId,
          corridor: 'Koper-Munich',
          exploration_triggered: false,
          ranked_carriers: [
            {
              carrier_id: carrierId,
              carrier_name: 'Email Only Freight',
              scac: null as any,
              rank: 1,
              composite_score: 85.0,
              sub_scores: { on_time_score: 85, acceptance_score: 85, cost_score: 85 },
              is_exploration: false,
              disqualified: false,
              disqualification_reason: null,
              metrics_summary: {} as any,
            },
          ],
        });

        let insertedChannel = '';
        const tenderRecord: any = {
          id: 'tender-email-1',
          company_id: companyId,
          load_id: loadId,
          status: 'offered',
          ranking_preset: 'speed',
          dispatch_channel: 'email',
        };

        db.query = (async (text: string, params?: any[]) => {
          if (text.includes('SELECT * FROM load_tenders')) {
            return { rows: [] };
          }
          if (text.includes('INSERT INTO load_tenders')) {
            insertedChannel = params![10];
            return { rows: [tenderRecord] };
          }
          return { rows: [] };
        }) as any;

        let edi204Called = false;
        edi204Service.generateOutbound204 = async () => {
          edi204Called = true;
          return {} as any;
        };

        const result = await waterfallTenderingService.startWaterfall(companyId, loadId, {
          rankingPreset: 'speed',
        });

        assert.equal(result.status, 'offered');
        assert.equal(insertedChannel, 'email');
        assert.equal(edi204Called, false, 'EDI 204 generator must NOT be called for email carriers');
      } finally {
        recordsRepository.findRecord = origFindRecord;
        recordsRepository.updateRecord = origUpdateRecord;
        carrierRankingService.rankCarriersForLoad = origRankCarriers;
        db.query = origQuery;
        edi204Service.generateOutbound204 = origGenerate204;
      }
    });
  });

  after(async () => { await db.end(); });
});
