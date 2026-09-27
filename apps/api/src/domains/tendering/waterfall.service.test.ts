import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { waterfallTenderingService } from './waterfall.service';
import { recordsRepository } from '../records/records.repository';
import { carrierRankingService } from './carrier-ranking.service';
import { dispatchPacketService } from './dispatch-packet.service';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import { db } from '../../core/db';
import { CollectionRecordRow } from '../records/records.types';
import { LoadTender } from './tendering.types';

describe('WaterfallTenderingService (TENDER-03)', () => {
  beforeEach(() => {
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
    },
    body: { version: 1, blocks: [] },
    sort_order: 0,
    created_by: 'user-1',
    created_at: new Date('2026-09-27T10:00:00Z'),
    updated_at: new Date('2026-09-27T10:00:00Z'),
  };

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

      const updateRecordCalls: any[] = [];
      mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        updateRecordCalls.push(patch);
        return { ...mockLoad, props: { ...mockLoad.props, ...patch.props } };
      });

      const res = await waterfallTenderingService.startWaterfall('comp-1', 'load-100');

      assert.equal(res.status, 'offered');
      assert.equal(res.carrier.carrier_id, 'carrier-1');
      assert.equal(res.tender?.timeout_minutes, 45); // Carrier custom timeout respected (D-02)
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

      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('UPDATE load_tenders') && sql.includes('status = \'expired\'')) {
          return { rows: [expiredTender] };
        }
        return { rows: [] };
      });

      let startWaterfallCalled = false;
      mock.method(waterfallTenderingService, 'startWaterfall', async () => {
        startWaterfallCalled = true;
        return { status: 'offered' };
      });

      const res = await waterfallTenderingService.handleTimeout('tender-1', 'comp-1', 'load-100');
      assert.equal(res?.status, 'expired');
      assert.equal(startWaterfallCalled, true);
    });

    it('returns null if tender was already answered or non-offered', async () => {
      mock.method(db, 'query', async () => ({ rows: [] }));
      const res = await waterfallTenderingService.handleTimeout('tender-already-done');
      assert.equal(res, null);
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
        expires_at: new Date().toISOString(),
        timeout_minutes: 30,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('UPDATE load_tenders') && sql.includes('status = \'accepted\'')) {
          return { rows: [acceptedTender] };
        }
        return { rows: [] };
      });

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      const updateCalls: any[] = [];
      mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        updateCalls.push(patch);
        return { ...mockLoad, props: { ...mockLoad.props, ...patch.props } };
      });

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
    });

    it('throws 409 conflict when tender is not in offered status (D-04)', async () => {
      mock.method(db, 'query', async () => ({ rows: [] }));

      await assert.rejects(
        async () => {
          await waterfallTenderingService.acceptTender('comp-1', 'tender-expired');
        },
        {
          name: 'AppError',
          message: 'Tender is no longer available to accept (it may have expired or already been responded to)',
        }
      );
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

      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('UPDATE load_tenders') && sql.includes('status = \'rejected\'')) {
          return { rows: [rejectedTender] };
        }
        return { rows: [] };
      });

      let advanceCalled = false;
      mock.method(waterfallTenderingService, 'startWaterfall', async () => {
        advanceCalled = true;
        return { status: 'offered' };
      });

      const res = await waterfallTenderingService.rejectTender('comp-1', 'tender-1', 'Carrier busy');
      assert.equal(res.status, 'rejected');
      assert.equal(advanceCalled, true);
    });
  });
});
