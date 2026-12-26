import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { waterfallTenderingService } from './waterfall.service';
import { recordsRepository } from '../records/records.repository';
import { carrierRankingService } from './carrier-ranking.service';
import { dispatchPacketService } from './dispatch-packet.service';
import { edi204Service } from '../edi/edi204.service';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import { db } from '../../core/db';
import * as outbox from '../../core/events/outbox';
import { invoicingService } from '../billing/invoicing.service';
import { CollectionRecordRow } from '../records/records.types';
import { LoadTender } from './tendering.types';
import { spotPublishingService } from '../spot-market/spot-publishing.service';

describe('WaterfallTenderingService (TENDER-03)', () => {
  beforeEach(() => {
    mock.method(recordsRepository, 'lockRecord', async () => mockLoad);
    mock.method(invoicingService, 'assertCreditOk', async () => undefined);
    mock.method(outbox, 'insertDurableEvent', async () => ({ id: 'outbox-1' } as any));
    mock.method(tenderingWorker, 'scheduleTenderTimeout', async () => ({ id: 'mock-job-1' } as any));
    mock.method(tenderingWorker, 'cancelTenderTimeout', async () => true);
  });

  afterEach(() => {
    mock.restoreAll();
  });

  const mockLoad: CollectionRecordRow = {
    id: 'load-100',
    collection_id: 'col-loads',
    company_id: 'comp-1',
    parent_record_id: null,
    props: {
      load_number: 'LD-9901',
      approval_status: 'approved',
      equipment_required: 'curtainsider',
      agreed_rate: 2500,
      client: 'client-1',
    },
    body: { version: 1, blocks: [] },
    sort_order: 0,
    created_by: 'user-1',
    created_at: new Date('2026-09-27T10:00:00Z'),
    updated_at: new Date('2026-09-27T10:00:00Z'),
  };

  function mockTransactionClient(
    query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> = async () => ({ rows: [] }),
  ): string[] {
    const executedQueries: string[] = [];
    const client = {
      query: mock.fn(async (sql: string, params?: unknown[]) => {
        executedQueries.push(sql);
        const result = await query(sql, params);
        if (sql.includes('UPDATE collection_records') && result.rows.length === 0) {
          return { rows: [mockLoad] };
        }
        return result;
      }),
      release: mock.fn(),
    };
    mock.method(db, 'connect', async () => client as any);
    return executedQueries;
  }

  function mockTenderReference(): void {
    mock.method(db, 'query', async () => ({
      rows: [{ company_id: 'comp-1', load_id: 'load-100' }],
    }));
  }

  describe('startWaterfall', () => {
    it('blocks starting waterfall if load margin is pending_review', async () => {
      mock.method(recordsRepository, 'findRecord', async () => ({
        ...mockLoad,
        props: { ...mockLoad.props, approval_status: 'pending_review' },
      }));

      await assert.rejects(
        async () => {
          await waterfallTenderingService.startWaterfall('comp-1', 'load-100');
        },
        {
          name: 'AppError',
          message: 'Cannot start waterfall tendering for load load-100: load margin is pending review',
        }
      );
    });

    it('offers load to top ranked carrier on initial start', async () => {
      mock.method(recordsRepository, 'findRecord', async (id: string) => {
        if (id === 'carrier-1') {
          return {
            id: 'carrier-1',
            collection_id: 'col-carriers',
            company_id: 'comp-1',
            props: { name: 'Acme Freight', tender_timeout_minutes: 45 },
          } as any;
        }
        return mockLoad;
      });

      // No existing tenders in DB
      mock.method(db, 'query', async (sql: string, params?: any[]) => {
        if (sql.includes('SELECT * FROM load_tenders')) {
          return { rows: [] };
        }
        if (sql.includes('INSERT INTO load_tenders')) {
          const newTender: LoadTender = {
            id: 'tender-1',
            company_id: params![0],
            load_id: params![1],
            carrier_id: params![2],
            carrier_scac: params![3],
            rank_order: params![4],
            status: 'offered',
            offered_at: new Date().toISOString(),
            expires_at: params![5],
            timeout_minutes: params![6],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          return { rows: [newTender] };
        }
        return { rows: [] };
      });

      mockTransactionClient(async (sql, params) => {
        if (sql.includes('SELECT * FROM load_tenders')) return { rows: [] };
        if (sql.includes('INSERT INTO load_tenders')) {
          const values = params as any[];
          return {
            rows: [{
              id: 'tender-1',
              company_id: values[0],
              load_id: values[1],
              carrier_id: values[2],
              carrier_scac: values[3],
              rank_order: values[4],
              status: 'offered',
              expires_at: values[5],
              timeout_minutes: values[6],
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }],
          };
        }
        return { rows: [] };
      });

      mock.method(carrierRankingService, 'rankCarriersForLoad', async () => ({
        load_id: 'load-100',
        exploration_triggered: false,
        ranked_carriers: [
          {
            carrier_id: 'carrier-1',
            carrier_name: 'Acme Freight',
            scac: 'ACME',
            rank: 1,
            disqualified: false,
            composite_score: 95,
            sub_scores: { on_time_score: 90, acceptance_score: 95, cost_score: 90 },
            is_exploration: false,
            disqualification_reason: null,
            metrics_summary: {} as any,
          },
          {
            carrier_id: 'carrier-2',
            carrier_name: 'Beta Transport',
            scac: 'BETA',
            rank: 2,
            disqualified: false,
            composite_score: 85,
            sub_scores: { on_time_score: 85, acceptance_score: 85, cost_score: 85 },
            is_exploration: false,
            disqualification_reason: null,
            metrics_summary: {} as any,
          },
        ],
      }));

      let outbound204Request: { companyId: string; loadId: string; carrierScac?: string } | null = null;
      mock.method(
        edi204Service,
        'generateOutbound204',
        async (companyId: string, loadId: string, options: { carrierScac?: string } = {}) => {
        outbound204Request = { companyId, loadId, carrierScac: options.carrierScac };
        return {
          success: true,
          transaction_id: 'edi-204-1',
          control_number: '0001',
          raw_edi: 'EDI 204 fixture',
          load_id: loadId,
          load_number: 'LD-9901',
          carrier_scac: options.carrierScac || 'ACME',
        };
        }
      );

      const updateRecordCalls: any[] = [];
      mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        updateRecordCalls.push(patch);
        return { ...mockLoad, props: { ...mockLoad.props, ...patch.props } };
      });

      const res = await waterfallTenderingService.startWaterfall('comp-1', 'load-100');

      assert.equal(res.status, 'offered');
      assert.equal(res.carrier.carrier_id, 'carrier-1');
      assert.equal(res.tender?.timeout_minutes, 45); // Carrier custom timeout respected (D-02)
      assert.deepEqual(outbound204Request, {
        companyId: 'comp-1',
        loadId: 'load-100',
        carrierScac: 'ACME',
      });
      assert.equal(updateRecordCalls.length, 1);
      assert.equal(updateRecordCalls[0].props.tender_status, 'tendered');
      assert.equal(updateRecordCalls[0].props.active_tender_id, 'tender-1');
    });

    it('returns active tender if one is already in offered status (idempotency)', async () => {
      mock.method(recordsRepository, 'findRecord', async () => mockLoad);

      const existingActiveTender: LoadTender = {
        id: 'tender-active',
        company_id: 'comp-1',
        load_id: 'load-100',
        carrier_id: 'carrier-1',
        carrier_scac: 'ACME',
        rank_order: 1,
        status: 'offered',
        offered_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 1800000).toISOString(),
        timeout_minutes: 30,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('SELECT * FROM load_tenders')) {
          return { rows: [existingActiveTender] };
        }
        return { rows: [] };
      });

      mockTransactionClient(async (sql) =>
        sql.includes('SELECT * FROM load_tenders') ? { rows: [existingActiveTender] } : { rows: [] },
      );

      const res = await waterfallTenderingService.startWaterfall('comp-1', 'load-100');
      assert.equal(res.status, 'offered');
      assert.equal(res.tender?.id, 'tender-active');
      assert.equal(res.message, 'An offer is already active for this load');
    });

    it('routes load to manual review queue when all candidate carriers are exhausted (D-03)', async () => {
      mock.method(recordsRepository, 'findRecord', async () => mockLoad);

      // Carrier 1 and Carrier 2 were already attempted
      const pastTenders: LoadTender[] = [
        {
          id: 'tender-1',
          company_id: 'comp-1',
          load_id: 'load-100',
          carrier_id: 'carrier-1',
          carrier_scac: 'ACME',
          rank_order: 1,
          status: 'expired',
          offered_at: new Date().toISOString(),
          expires_at: new Date().toISOString(),
          timeout_minutes: 30,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('SELECT * FROM load_tenders')) {
          return { rows: pastTenders };
        }
        return { rows: [] };
      });

      mockTransactionClient(async (sql) =>
        sql.includes('SELECT * FROM load_tenders') ? { rows: pastTenders } : { rows: [] },
      );

      // Ranking returns only carrier-1
      mock.method(carrierRankingService, 'rankCarriersForLoad', async () => ({
        load_id: 'load-100',
        exploration_triggered: false,
        ranked_carriers: [
          {
            carrier_id: 'carrier-1',
            carrier_name: 'Acme Freight',
            scac: 'ACME',
            rank: 1,
            disqualified: false,
            composite_score: 95,
            sub_scores: {} as any,
            is_exploration: false,
            disqualification_reason: null,
            metrics_summary: {} as any,
          },
        ],
      }));

      const updateRecordCalls: any[] = [];
      mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        updateRecordCalls.push(patch);
        return { ...mockLoad, props: { ...mockLoad.props, ...patch.props } };
      });

      const res = await waterfallTenderingService.startWaterfall('comp-1', 'load-100');
      assert.equal(res.status, 'exhausted');
      assert.equal(updateRecordCalls.length, 1);
      assert.equal(updateRecordCalls[0].props.approval_status, 'pending_review');
      assert.equal(updateRecordCalls[0].props.approval_reason, 'WATERFALL_EXHAUSTED');
      assert.equal(updateRecordCalls[0].props.tender_status, 'manual_review');
    });

    it('auto-publishes to spot market exchanges when waterfall exhausts and spot market is enabled (SPOT-03)', async () => {
      mock.method(recordsRepository, 'findRecord', async () => mockLoad);

      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('SELECT * FROM load_tenders')) {
          return { rows: [] };
        }
        return { rows: [] };
      });

      mockTransactionClient(async (sql) =>
        sql.includes('SELECT * FROM load_tenders') ? { rows: [] } : { rows: [] },
      );

      // No eligible carriers available
      mock.method(carrierRankingService, 'rankCarriersForLoad', async () => ({
        load_id: 'load-100',
        exploration_triggered: false,
        ranked_carriers: [],
      }));

      // Mock spotPublishingService.handleWaterfallExhaustion
      mock.method(spotPublishingService, 'handleWaterfallExhaustion', async () => ({
        eligible: true,
        status: 'published',
        postings: [
          {
            id: 'post-1',
            load_id: 'load-100',
            provider: 'timocom',
            external_posting_id: 'MOCK-TIMOCOM-1',
            status: 'published',
          },
          {
            id: 'post-2',
            load_id: 'load-100',
            provider: 'transporeon',
            external_posting_id: 'MOCK-TRANSPOREON-1',
            status: 'published',
          },
        ] as any,
        spotPostedRateEur: 1350,
      }));

      const res = await waterfallTenderingService.startWaterfall('comp-1', 'load-100');
      assert.equal(res.status, 'spot_market');
      assert.match(res.message || '', /published to spot market exchanges/i);
      assert.equal((res as any).postings?.length, 2);
    });

    it('halts spot auto-publishing and flags margin violation when rate semaphore is unfavorable (D-03)', async () => {
      mock.method(recordsRepository, 'findRecord', async () => mockLoad);

      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('SELECT * FROM load_tenders')) {
          return { rows: [] };
        }
        return { rows: [] };
      });

      mockTransactionClient(async (sql) =>
        sql.includes('SELECT * FROM load_tenders') ? { rows: [] } : { rows: [] },
      );

      mock.method(carrierRankingService, 'rankCarriersForLoad', async () => ({
        load_id: 'load-100',
        exploration_triggered: false,
        ranked_carriers: [],
      }));

      mock.method(spotPublishingService, 'handleWaterfallExhaustion', async () => ({
        eligible: false,
        status: 'blocked_margin',
        reason: 'Unfavorable spot margin semaphore',
      }));

      const res = await waterfallTenderingService.startWaterfall('comp-1', 'load-100');
      assert.equal(res.status, 'margin_violation');
      assert.match(res.message || '', /blocked due to unfavorable margin/i);
    });
  });

  describe('handleTimeout', () => {
    it('atomically expires offered tender and advances to next ranked carrier', async () => {
      const expiredTender: LoadTender = {
        id: 'tender-1',
        company_id: 'comp-1',
        load_id: 'load-100',
        carrier_id: 'carrier-1',
        carrier_scac: 'ACME',
        rank_order: 1,
        status: 'expired',
        offered_at: new Date().toISOString(),
        expires_at: new Date().toISOString(),
        timeout_minutes: 30,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const offeredTender = { ...expiredTender, status: 'offered' as const };
      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          if (sql.includes('SELECT * FROM load_tenders')) return { rows: [offeredTender] };
          if (sql.includes("SET status = 'expired'")) return { rows: [expiredTender] };
          return { rows: [] };
        }),
        release: mock.fn(),
      };
      mockTenderReference();
      mock.method(db, 'connect', async () => client as any);
      mock.method(recordsRepository, 'updateRecord', async () => mockLoad);

      let startWaterfallCalled = false;
      mock.method(waterfallTenderingService, 'startWaterfall', async () => {
        startWaterfallCalled = true;
        return { status: 'offered' };
      });

      const res = await waterfallTenderingService.handleTimeout('tender-1', 'comp-1', 'load-100');
      assert.equal(res?.status, 'expired');
      assert.equal(startWaterfallCalled, true);
      assert.ok(executedQueries.includes('BEGIN'));
      assert.ok(executedQueries.some((sql) => sql.includes('FOR UPDATE')));
      assert.ok(executedQueries.some((sql) => sql.includes("SET status = 'expired'")));
      assert.ok(executedQueries.includes('COMMIT'));
    });

    it('returns null if tender was already answered or non-offered', async () => {
      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          return { rows: [] };
        }),
        release: mock.fn(),
      };
      mockTenderReference();
      mock.method(db, 'connect', async () => client as any);
      const startWaterfall = mock.method(waterfallTenderingService, 'startWaterfall', async () => ({
        status: 'offered',
      }));

      const res = await waterfallTenderingService.handleTimeout('tender-already-done');

      assert.equal(res, null);
      assert.ok(executedQueries.includes('BEGIN'));
      assert.ok(executedQueries.includes('COMMIT'));
      assert.ok(!executedQueries.includes('ROLLBACK'));
      assert.equal(startWaterfall.mock.callCount(), 0);
    });
  });

  describe('acceptTender', () => {
    it('atomically accepts offered tender and auto-transmits dispatch packet', async () => {
      const acceptedTender: LoadTender = {
        id: 'tender-2',
        company_id: 'comp-1',
        load_id: 'load-100',
        carrier_id: 'carrier-2',
        carrier_scac: 'BETA',
        rank_order: 2,
        status: 'accepted',
        offered_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 1800000).toISOString(),
        timeout_minutes: 30,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const offeredTender = { ...acceptedTender, status: 'offered' as const };
      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          if (sql.includes('SELECT * FROM load_tenders')) return { rows: [offeredTender] };
          if (sql.includes("SET status = 'accepted'")) return { rows: [acceptedTender] };
          return { rows: [] };
        }),
        release: mock.fn(),
      };
      mockTenderReference();
      mock.method(db, 'connect', async () => client as any);

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      const updateCalls: any[] = [];
      mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        updateCalls.push(patch);
        return { ...mockLoad, props: { ...mockLoad.props, ...patch.props } };
      });

      mock.method(spotPublishingService, 'withdrawLoadFromSpot', async () => ({
        success: true,
        withdrawnCount: 0,
      }));
      let packetTransmitted = false;
      mock.method(dispatchPacketService, 'generateAndTransmitPacket', async () => {
        packetTransmitted = true;
        return {} as any;
      });

      const res = await waterfallTenderingService.acceptTender('comp-1', 'tender-2');
      assert.equal(res.status, 'accepted');
      assert.equal(updateCalls.length, 1);
      assert.equal(updateCalls[0].props.tender_status, 'accepted');
      assert.equal(updateCalls[0].props.carrier, 'carrier-2');
      assert.equal(packetTransmitted, true);
      assert.ok(executedQueries.includes('BEGIN'));
      assert.ok(executedQueries.some((sql) => sql.includes('FOR UPDATE')));
      assert.ok(executedQueries.some((sql) => sql.includes("SET status = 'accepted'")));
      assert.ok(executedQueries.includes('COMMIT'));
    });

    it('throws 409 conflict when tender is not in offered status (D-04)', async () => {
      const expiredTender: LoadTender = {
        id: 'tender-expired',
        company_id: 'comp-1',
        load_id: 'load-100',
        carrier_id: 'carrier-2',
        carrier_scac: 'BETA',
        rank_order: 2,
        status: 'expired',
        offered_at: new Date().toISOString(),
        expires_at: new Date().toISOString(),
        timeout_minutes: 30,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          return sql.includes('SELECT * FROM load_tenders')
            ? { rows: [expiredTender] }
            : { rows: [] };
        }),
        release: mock.fn(),
      };
      mockTenderReference();
      mock.method(db, 'connect', async () => client as any);

      await assert.rejects(
        async () => {
          await waterfallTenderingService.acceptTender('comp-1', 'tender-expired');
        },
        {
          name: 'AppError',
          message: 'Tender is no longer available to accept (it may have expired or already been responded to)',
        }
      );
      assert.ok(executedQueries.includes('BEGIN'));
      assert.ok(executedQueries.includes('ROLLBACK'));
      assert.ok(!executedQueries.some((sql) => sql.includes('UPDATE load_tenders')));
      assert.ok(!executedQueries.includes('COMMIT'));
    });

    it('automatically withdraws active spot market postings upon tender acceptance (D-07)', async () => {
      const offeredTender: LoadTender = {
        id: 'tender-1',
        company_id: 'comp-1',
        load_id: 'load-100',
        carrier_id: 'carrier-1',
        carrier_scac: 'ACME',
        rank_order: 1,
        status: 'offered',
        offered_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 1800000).toISOString(),
        timeout_minutes: 30,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const acceptedTender: LoadTender = { ...offeredTender, status: 'accepted' };

      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          if (sql.includes('SELECT * FROM load_tenders')) return { rows: [offeredTender] };
          if (sql.includes("SET status = 'accepted'")) return { rows: [acceptedTender] };
          return { rows: [] };
        }),
        release: mock.fn(),
      };
      mockTenderReference();
      mock.method(db, 'connect', async () => client as any);

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      mock.method(recordsRepository, 'updateRecord', async () => mockLoad);
      mock.method(dispatchPacketService, 'generateAndTransmitPacket', async () => ({ success: true } as any));

      let spotWithdrawn = false;
      mock.method(spotPublishingService, 'withdrawLoadFromSpot', async (cid: string, lid: string) => {
        if (cid === 'comp-1' && lid === 'load-100') {
          spotWithdrawn = true;
          return { success: true, withdrawnCount: 2 };
        }
        return { success: false, withdrawnCount: 0 };
      });

      const res = await waterfallTenderingService.acceptTender('comp-1', 'tender-1');
      assert.equal(res.id, 'tender-1');
      assert.equal(spotWithdrawn, true);
      assert.equal(res.status, 'accepted');
      assert.ok(executedQueries.includes('BEGIN'));
      assert.ok(executedQueries.some((sql) => sql.includes('FOR UPDATE')));
      assert.ok(executedQueries.some((sql) => sql.includes("SET status = 'accepted'")));
      assert.ok(executedQueries.includes('COMMIT'));
    });

    it('throws 409 conflict when offered tender expires_at has passed', async () => {
      const timedOutTender: LoadTender = {
        id: 'tender-timed-out',
        company_id: 'comp-1',
        load_id: 'load-100',
        carrier_id: 'carrier-2',
        carrier_scac: 'BETA',
        rank_order: 2,
        status: 'offered',
        offered_at: new Date(Date.now() - 3600_000).toISOString(),
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        timeout_minutes: 30,
        created_at: new Date(Date.now() - 3600_000).toISOString(),
        updated_at: new Date(Date.now() - 3600_000).toISOString(),
      };
      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          return sql.includes('SELECT * FROM load_tenders')
            ? { rows: [timedOutTender] }
            : { rows: [] };
        }),
        release: mock.fn(),
      };
      mockTenderReference();
      mock.method(db, 'connect', async () => client as any);

      await assert.rejects(
        async () => {
          await waterfallTenderingService.acceptTender('comp-1', 'tender-timed-out');
        },
        {
          name: 'AppError',
          status: 409,
          message: 'Tender is no longer available to accept (it may have expired or already been responded to)',
        },
      );
      assert.ok(executedQueries.includes('BEGIN'));
      assert.ok(executedQueries.includes('ROLLBACK'));
      assert.ok(!executedQueries.some((sql) => sql.includes('UPDATE load_tenders')));
      assert.ok(!executedQueries.includes('COMMIT'));
    });
  });

  describe('rejectTender', () => {
    it('atomically rejects tender and immediately advances waterfall to next carrier', async () => {
      const rejectedTender: LoadTender = {
        id: 'tender-1',
        company_id: 'comp-1',
        load_id: 'load-100',
        carrier_id: 'carrier-1',
        carrier_scac: 'ACME',
        rank_order: 1,
        status: 'rejected',
        offered_at: new Date().toISOString(),
        expires_at: new Date().toISOString(),
        timeout_minutes: 30,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const offeredTender: LoadTender = { ...rejectedTender, status: 'offered' };

      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          if (sql.includes('SELECT * FROM load_tenders')) return { rows: [offeredTender] };
          if (sql.includes("SET status = 'rejected'")) return { rows: [rejectedTender] };
          return { rows: [] };
        }),
        release: mock.fn(),
      };
      mockTenderReference();
      mock.method(db, 'connect', async () => client as any);
      mock.method(recordsRepository, 'updateRecord', async () => mockLoad);

      let advanceCalled = false;
      mock.method(waterfallTenderingService, 'startWaterfall', async () => {
        advanceCalled = true;
        return { status: 'offered' };
      });

      const res = await waterfallTenderingService.rejectTender('comp-1', 'tender-1', 'Carrier busy');
      assert.equal(res.status, 'rejected');
      assert.equal(advanceCalled, true);
      assert.ok(executedQueries.includes('BEGIN'));
      assert.ok(executedQueries.some((sql) => sql.includes('FOR UPDATE')));
      assert.ok(executedQueries.some((sql) => sql.includes("SET status = 'rejected'")));
      assert.ok(executedQueries.includes('COMMIT'));
    });
  });
});
