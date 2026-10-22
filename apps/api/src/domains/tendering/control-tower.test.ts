import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { waterfallTenderingService } from './waterfall.service';
import { recordsRepository } from '../records/records.repository';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import { db } from '../../core/db';
import { CollectionRecordRow } from '../records/records.types';
import { LoadTender } from './tendering.types';
import type { PoolClient } from 'pg';
import * as outbox from '../../core/events/outbox';

describe('Control Tower & Manual Overrides (MONITOR-01)', () => {
  beforeEach(() => {
    mock.method(tenderingWorker, 'scheduleTenderTimeout', async () => ({ id: 'mock-job-1' } as any));
    mock.method(tenderingWorker, 'cancelTenderTimeout', async () => true);
    mock.method(outbox, 'insertDurableEvent', async () => 'outbox-control-test');
    mock.method(db, 'query', async (sql: string) => {
      if (sql.includes('FROM load_tenders')) return { rows: [mockTender] };
      return { rows: [] };
    });
    mock.method(db, 'connect', async () => ({
      query: (sql: string, values: unknown[]) => db.query(sql, values),
      release: () => undefined,
    }) as unknown as PoolClient);
    mock.method(recordsRepository, 'lockRecord', async (client: PoolClient, id: string, companyId: string) => {
      await client.query('SELECT id FROM collection_records WHERE id = $1 AND company_id = $2 FOR UPDATE', [id, companyId]);
      return id === mockLoad.id && companyId === mockLoad.company_id ? mockLoad : null;
    });
    mock.method(recordsRepository, 'updateRecord', async (_id: string, _companyId: string, patch: Parameters<typeof recordsRepository.updateRecord>[2]) => ({ ...mockLoad, props: patch.props ?? mockLoad.props }));
  });

  afterEach(() => {
    mock.restoreAll();
  });

  const mockLoad: CollectionRecordRow = {
    id: 'load-200',
    collection_id: 'col-loads',
    company_id: 'comp-1',
    parent_record_id: null,
    props: {
      load_number: 'LD-8201',
      approval_status: 'approved',
      tender_status: 'tendered',
      equipment_required: 'curtainsider',
      agreed_rate: 2200,
    },
    body: { version: 1, blocks: [] },
    sort_order: 0,
    created_by: 'user-1',
    created_at: new Date('2026-09-28T08:00:00Z'),
    updated_at: new Date('2026-09-28T08:00:00Z'),
  };

  const mockTender: LoadTender = {
    id: 'tender-200',
    company_id: 'comp-1',
    load_id: 'load-200',
    carrier_id: 'carrier-1',
    carrier_scac: 'SCHN',
    rank_order: 1,
    status: 'offered',
    offered_at: new Date('2026-09-28T08:00:00Z').toISOString(),
    expires_at: new Date(Date.now() + 1800000).toISOString(), // 30 min from now
    timeout_minutes: 30,
    created_at: new Date('2026-09-28T08:00:00Z').toISOString(),
    updated_at: new Date('2026-09-28T08:00:00Z').toISOString(),
  };

  describe('forceTimeout', () => {
    it('atomically expires active tender, cancels BullMQ job, and triggers cascade', async () => {
      let canceledJobTenderId: string | null = null;
      mock.method(tenderingWorker, 'cancelTenderTimeout', async (tid: string) => {
        canceledJobTenderId = tid;
        return true;
      });

      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          if (sql.includes('SELECT * FROM load_tenders')) return { rows: [mockTender] };
          if (sql.includes("SET status = 'expired'")) {
            return {
              rows: [
                {
                  ...mockTender,
                  status: 'expired',
                  error_message: 'FORCE_TIMEOUT_DISPATCHER_OVERRIDE',
                },
              ],
            };
          }
          return { rows: [] };
        }),
        release: mock.fn(),
      };
      mock.method(db, 'connect', async () => client as any);

      let cascadeCalled = false;
      mock.method(waterfallTenderingService, 'startWaterfall', async () => {
        cascadeCalled = true;
        return { status: 'offered' };
      });

      const result = await waterfallTenderingService.forceTimeout('comp-1', 'tender-200');

      assert.equal(result.success, true);
      assert.equal(result.expired_tender_id, 'tender-200');
      assert.equal(canceledJobTenderId, 'tender-200');
      assert.equal(cascadeCalled, true);
      assert.ok(executedQueries.includes('BEGIN'));
      assert.ok(executedQueries.some((sql) => sql.includes('FOR UPDATE')));
      assert.ok(executedQueries.some((sql) => sql.includes("SET status = 'expired'")));
      assert.ok(executedQueries.includes('COMMIT'));
    });

    it('throws 409 conflict if tender is not active in offered state', async () => {
      const executedQueries: string[] = [];
      const client = {
        query: mock.fn(async (sql: string) => {
          executedQueries.push(sql);
          return { rows: [] };
        }),
        release: mock.fn(),
      };
      mock.method(db, 'connect', async () => client as any);

      await assert.rejects(
        async () => {
          await waterfallTenderingService.forceTimeout('comp-1', 'tender-stale');
        },
        {
          name: 'AppError',
          message:
          'Tender is no longer offered or active (it may have expired or already been responded to)',
        }
      );
      assert.ok(executedQueries.includes('ROLLBACK'));
    });
  });

  describe('withdrawTender', () => {
    it('cancels active offer and updates load to manual_review', async () => {
      let updatedProps: any = null;
      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, data: any) => {
        updatedProps = data.props;
        return { ...mockLoad, props: data.props };
      });

      let cancelledTender = false;
      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('FROM load_tenders')) return { rows: [mockTender] };
        if (sql.includes('UPDATE load_tenders')) {
          cancelledTender = true;
          return { rows: [{ ...mockTender, status: 'cancelled' }] };
        }
        return { rows: [] };
      });

      const result = await waterfallTenderingService.withdrawTender('comp-1', 'load-200', {
        reason: 'Customer cancelled order',
      });

      assert.equal(result.success, true);
      assert.equal(result.tender_status, 'withdrawn');
      assert.equal(cancelledTender, true);
      assert.equal(updatedProps.tender_status, 'withdrawn');
      assert.equal(updatedProps.approval_status, 'manual_review');
      assert.equal(updatedProps.approval_reason, 'Customer cancelled order');
    });

    it('throws 404 if load not found', async () => {
      mock.method(recordsRepository, 'findRecord', async () => null);

      await assert.rejects(
        async () => {
          await waterfallTenderingService.withdrawTender('comp-1', 'missing-load');
        },
        {
          name: 'AppError',
          message: 'Load missing-load not found',
        }
      );
    });
  });

  describe('extendTimeout', () => {
    it('extends active offer expires_at, reschedules BullMQ job, and returns tender', async () => {
      mock.method(db, 'query', async (sql: string, params: any[]) => {
        if (sql.includes('FROM load_tenders')) {
          return { rows: [mockTender] };
        }
        if (sql.includes('UPDATE load_tenders')) {
          const [newExpiresAt, newTimeoutMinutes] = params;
          return {
            rows: [
              {
                ...mockTender,
                expires_at: newExpiresAt,
                timeout_minutes: newTimeoutMinutes,
              },
            ],
          };
        }
        return { rows: [] };
      });

      let scheduledDelay: number | null = null;
      mock.method(
        tenderingWorker,
        'scheduleTenderTimeout',
        async (_cid: string, _lid: string, _tid: string, delayMs: number) => {
          scheduledDelay = delayMs;
          return { id: 'new-job' } as any;
        }
      );

      const result = await waterfallTenderingService.extendTimeout('comp-1', 'tender-200', {
        extensionMinutes: 15,
      });

      assert.equal(result.timeout_minutes, 45);
      assert.ok(new Date(result.expires_at).getTime() > new Date(mockTender.expires_at).getTime());
      assert.ok(scheduledDelay !== null && scheduledDelay > 0);
    });

    it('throws 409 conflict if tender not active when extending', async () => {
      mock.method(db, 'query', async () => ({ rows: [] }));

      await assert.rejects(
        async () => {
          await waterfallTenderingService.extendTimeout('comp-1', 'tender-none', {
            extensionMinutes: 15,
          });
        },
        {
          name: 'AppError',
          message: 'Tender is not active or has already transitioned',
        }
      );
    });
  });

  describe('getControlTowerFunnel', () => {
    it('partitions loads into 5 funnel stages and calculates summary KPIs', async () => {
      const loads = [
        {
          id: 'l-1',
          created_at: new Date('2026-09-28T07:00:00Z'),
          props: { approval_status: 'pending_review', margin_percent: 8.5 },
        },
        {
          id: 'l-2',
          created_at: new Date('2026-09-28T07:10:00Z'),
          props: { approval_status: 'approved', tender_status: 'unoffered' },
        },
        {
          id: 'l-3',
          created_at: new Date('2026-09-28T07:20:00Z'),
          props: { approval_status: 'approved', tender_status: 'tendered' },
        },
        {
          id: 'l-4',
          created_at: new Date('2026-09-28T07:30:00Z'),
          props: { approval_status: 'approved', tender_status: 'accepted' },
        },
        {
          id: 'l-5',
          created_at: new Date('2026-09-28T07:40:00Z'),
          props: { approval_status: 'manual_review', approval_reason: 'WATERFALL_EXHAUSTED' },
        },
      ];

      const tenders: LoadTender[] = [
        {
          id: 't-3',
          company_id: 'comp-1',
          load_id: 'l-3',
          carrier_id: 'c-1',
          carrier_scac: 'SCHN',
          rank_order: 1,
          status: 'offered',
          offered_at: new Date('2026-09-28T07:20:00Z').toISOString(),
          expires_at: new Date(Date.now() + 900000).toISOString(),
          timeout_minutes: 30,
          created_at: new Date('2026-09-28T07:20:00Z').toISOString(),
          updated_at: new Date('2026-09-28T07:20:00Z').toISOString(),
        },
        {
          id: 't-4',
          company_id: 'comp-1',
          load_id: 'l-4',
          carrier_id: 'c-2',
          carrier_scac: 'FAST',
          rank_order: 1,
          status: 'accepted',
          offered_at: new Date('2026-09-28T07:15:00Z').toISOString(),
          expires_at: new Date('2026-09-28T07:45:00Z').toISOString(),
          responded_at: new Date('2026-09-28T07:25:00Z').toISOString(), // 10 min
          timeout_minutes: 30,
          created_at: new Date('2026-09-28T07:15:00Z').toISOString(),
          updated_at: new Date('2026-09-28T07:25:00Z').toISOString(),
        },
      ];

      mock.method(recordsRepository, 'listCollections', async () => [
        { id: 'col-loads', name: 'Loads', company_id: 'comp-1' } as any,
      ]);
      mock.method(recordsRepository, 'listRecords', async () => loads as any);
      mock.method(db, 'query', async (sql: string) => {
        if (sql.includes('SELECT * FROM load_tenders')) {
          return { rows: tenders };
        }
        return { rows: [] };
      });

      const funnel = await waterfallTenderingService.getControlTowerFunnel('comp-1');

      assert.equal(funnel.stages.pending_review.length, 1);
      assert.equal(funnel.stages.pending_review[0].id, 'l-1');

      assert.equal(funnel.stages.queued.length, 1);
      assert.equal(funnel.stages.queued[0].id, 'l-2');

      assert.equal(funnel.stages.active.length, 1);
      assert.equal(funnel.stages.active[0].id, 'l-3');
      assert.ok(funnel.stages.active[0].active_tender);
      assert.equal(funnel.stages.active[0].active_tender.carrier_scac, 'SCHN');
      assert.ok(funnel.stages.active[0].active_tender.remaining_seconds > 0);

      assert.equal(funnel.stages.booked.length, 1);
      assert.equal(funnel.stages.booked[0].id, 'l-4');

      assert.equal(funnel.stages.exhausted.length, 1);
      assert.equal(funnel.stages.exhausted[0].id, 'l-5');

      // Check metrics
      assert.equal(funnel.metrics.active_tenders_count, 1);
      assert.equal(funnel.metrics.pending_margin_review_count, 1);
      assert.equal(funnel.metrics.avg_acceptance_minutes, 10);
      // 1 booked, 1 exhausted -> 50% win rate
      assert.equal(funnel.metrics.auto_tender_win_rate, 50);
    });
  });
});
