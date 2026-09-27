import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { marginService } from './margin.service';
import { recordsRepository } from '../records/records.repository';
import { CollectionRecordRow } from '../records/records.types';

describe('MarginService (TENDER-01)', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  describe('calculateMargin', () => {
    it('calculates 20.0% net margin for €2,000 revenue and €1,600 cost', () => {
      const res = marginService.calculateMargin(2000, 1600);
      assert.equal(res.netMarginEur, 400);
      assert.equal(res.marginPct, 20.0);
    });

    it('calculates 10.0% net margin for €2,000 revenue and €1,800 cost', () => {
      const res = marginService.calculateMargin(2000, 1800);
      assert.equal(res.netMarginEur, 200);
      assert.equal(res.marginPct, 10.0);
    });

    it('returns 0 net margin and 0.0% margin when revenue is <= 0', () => {
      const resZero = marginService.calculateMargin(0, 500);
      assert.equal(resZero.netMarginEur, 0);
      assert.equal(resZero.marginPct, 0);

      const resNegative = marginService.calculateMargin(-100, 500);
      assert.equal(resNegative.netMarginEur, 0);
      assert.equal(resNegative.marginPct, 0);
    });
  });

  describe('evaluateLoadMargin', () => {
    it('automatically marks load as approved when margin >= 15% threshold', async () => {
      const mockLoad: CollectionRecordRow = {
        id: 'load-1',
        collection_id: 'col-loads',
        company_id: 'comp-1',
        parent_record_id: null,
        props: {
          load_number: 'LD-1001',
          agreed_rate: 2000,
          target_rate: 1600, // 20% margin
        },
        body: { version: 1, blocks: [] },
        sort_order: 0,
        created_by: 'user-1',
        created_at: new Date('2026-09-27T10:00:00Z'),
        updated_at: new Date('2026-09-27T10:00:00Z'),
      };

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      const updateMock = mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        return {
          ...mockLoad,
          props: { ...mockLoad.props, ...patch.props },
        };
      });

      const result = await marginService.evaluateLoadMargin('comp-1', 'load-1');

      assert.equal(result.approved, true);
      assert.equal(result.approvalStatus, 'approved');
      assert.equal(result.marginPct, 20.0);
      assert.equal(result.threshold, 15.0);

      assert.equal(updateMock.mock.calls.length, 1);
      const updatedProps = updateMock.mock.calls[0].arguments[2].props;
      assert.equal(updatedProps.approval_status, 'approved');
      assert.equal(updatedProps.approval_reason, 'MEETS_MARGIN_THRESHOLD');
      assert.equal(updatedProps.margin_pct, 20.0);
    });

    it('routes load to pending_review when margin < 15% threshold', async () => {
      const mockLoad: CollectionRecordRow = {
        id: 'load-2',
        collection_id: 'col-loads',
        company_id: 'comp-1',
        parent_record_id: null,
        props: {
          load_number: 'LD-1002',
          agreed_rate: 2000,
          target_rate: 1760, // 12% margin
        },
        body: { version: 1, blocks: [] },
        sort_order: 0,
        created_by: 'user-1',
        created_at: new Date('2026-09-27T10:00:00Z'),
        updated_at: new Date('2026-09-27T10:00:00Z'),
      };

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      const updateMock = mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        return {
          ...mockLoad,
          props: { ...mockLoad.props, ...patch.props },
        };
      });

      const result = await marginService.evaluateLoadMargin('comp-1', 'load-2');

      assert.equal(result.approved, false);
      assert.equal(result.approvalStatus, 'pending_review');
      assert.equal(result.marginPct, 12.0);

      assert.equal(updateMock.mock.calls.length, 1);
      const updatedProps = updateMock.mock.calls[0].arguments[2].props;
      assert.equal(updatedProps.approval_status, 'pending_review');
      assert.equal(updatedProps.approval_reason, 'LOW_MARGIN');
      assert.equal(updatedProps.margin_pct, 12.0);
    });

    it('honors custom margin threshold override', async () => {
      const mockLoad: CollectionRecordRow = {
        id: 'load-3',
        collection_id: 'col-loads',
        company_id: 'comp-1',
        parent_record_id: null,
        props: {
          load_number: 'LD-1003',
          agreed_rate: 2000,
          target_rate: 1760, // 12% margin
        },
        body: { version: 1, blocks: [] },
        sort_order: 0,
        created_by: 'user-1',
        created_at: new Date('2026-09-27T10:00:00Z'),
        updated_at: new Date('2026-09-27T10:00:00Z'),
      };

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        return {
          ...mockLoad,
          props: { ...mockLoad.props, ...patch.props },
        };
      });

      // With custom threshold 10.0%, 12.0% should be approved
      const result = await marginService.evaluateLoadMargin('comp-1', 'load-3', 10.0);
      assert.equal(result.approved, true);
      assert.equal(result.approvalStatus, 'approved');
      assert.equal(result.threshold, 10.0);
    });
  });

  describe('approveLoadMargin', () => {
    it('manually approves load with user attribution and override reason', async () => {
      const mockLoad: CollectionRecordRow = {
        id: 'load-pending',
        collection_id: 'col-loads',
        company_id: 'comp-1',
        parent_record_id: null,
        props: {
          load_number: 'LD-1004',
          approval_status: 'pending_review',
          approval_reason: 'LOW_MARGIN',
          margin_pct: 8.5,
        },
        body: { version: 1, blocks: [] },
        sort_order: 0,
        created_by: 'user-1',
        created_at: new Date('2026-09-27T10:00:00Z'),
        updated_at: new Date('2026-09-27T10:00:00Z'),
      };

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      const updateMock = mock.method(recordsRepository, 'updateRecord', async (_id: string, _cid: string, patch: any) => {
        return {
          ...mockLoad,
          props: { ...mockLoad.props, ...patch.props },
        };
      });

      const updated = await marginService.approveLoadMargin(
        'comp-1',
        'load-pending',
        'dispatcher-42',
        'Approved by VP of Logistics for strategic customer account'
      );

      assert.equal(updateMock.mock.calls.length, 1);
      const updatedProps = updateMock.mock.calls[0].arguments[2].props;
      assert.equal(updatedProps.approval_status, 'approved');
      assert.equal(
        updatedProps.approval_reason,
        'Approved by VP of Logistics for strategic customer account'
      );
      assert.equal(updatedProps.approved_by, 'dispatcher-42');
      assert.ok(updatedProps.approved_at);
      assert.equal(updated.props.approval_status, 'approved');
    });
  });

  describe('listReviewQueue', () => {
    it('filters loads collection and returns only loads pending review sorted by date', async () => {
      const mockCollections = [
        { id: 'col-loads', name: 'Loads', company_id: 'comp-1' },
      ];
      const mockRecords: CollectionRecordRow[] = [
        {
          id: 'load-pending-older',
          collection_id: 'col-loads',
          company_id: 'comp-1',
          parent_record_id: null,
          props: { load_number: 'LD-1', approval_status: 'pending_review', margin_pct: 11 },
          body: { version: 1, blocks: [] },
          sort_order: 0,
            created_by: 'user-1',
          created_at: new Date('2026-09-27T08:00:00Z'),
          updated_at: new Date('2026-09-27T08:00:00Z'),
        },
        {
          id: 'load-approved',
          collection_id: 'col-loads',
          company_id: 'comp-1',
          parent_record_id: null,
          props: { load_number: 'LD-2', approval_status: 'approved', margin_pct: 22 },
          body: { version: 1, blocks: [] },
          sort_order: 0,
            created_by: 'user-1',
          created_at: new Date('2026-09-27T09:00:00Z'),
          updated_at: new Date('2026-09-27T09:00:00Z'),
        },
        {
          id: 'load-pending-newer',
          collection_id: 'col-loads',
          company_id: 'comp-1',
          parent_record_id: null,
          props: { load_number: 'LD-3', approval_status: 'pending_review', margin_pct: 9 },
          body: { version: 1, blocks: [] },
          sort_order: 0,
            created_by: 'user-1',
          created_at: new Date('2026-09-27T10:00:00Z'),
          updated_at: new Date('2026-09-27T10:00:00Z'),
        },
      ];

      mock.method(recordsRepository, 'listCollections', async () => mockCollections as any);
      mock.method(recordsRepository, 'listRecords', async () => mockRecords);

      const queue = await marginService.listReviewQueue('comp-1');

      assert.equal(queue.length, 2);
      assert.equal(queue[0].id, 'load-pending-newer');
      assert.equal(queue[1].id, 'load-pending-older');
      assert.equal(queue.some((l) => l.id === 'load-approved'), false);
    });
  });
});
