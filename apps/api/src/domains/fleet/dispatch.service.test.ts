import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { dispatchService } from './dispatch.service';
import { recordsRepository } from '../records/records.repository';
import { AppError } from '../../core/errors/AppError';
import { db } from '../../core/db';
import { invoicingService } from '../billing/invoicing.service';
import { dispatchPlanningRepository } from './dispatch-planning.repository';
import type { CollectionRecordRow } from '../records/records.types';

function createMockRecord(id: string, props: Record<string, unknown> = {}): CollectionRecordRow {
  return {
    id,
    company_id: 'comp-1',
    collection_id: 'coll-1',
    parent_record_id: null,
    props,
    body: { version: 1, blocks: [] },
    sort_order: 0,
    created_by: 'user-1',
    created_at: new Date(),
    updated_at: new Date(),
  };
}

describe('DispatchService', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  describe('reorderStops', () => {
    it('reorders stops and updates sequence_index on each stop', async () => {
      const load = createMockRecord('load-1', { load_number: 'LD-100', stops: ['stop-1', 'stop-2'] });
      const stop1 = createMockRecord('stop-1', { sequence_index: 1, location_name: 'Origin' });
      const stop2 = createMockRecord('stop-2', { sequence_index: 2, location_name: 'Destination' });

      mock.method(recordsRepository, 'findRecord', async (id: string) => {
        if (id === 'load-1') return load;
        if (id === 'stop-1') return stop1;
        if (id === 'stop-2') return stop2;
        return null;
      });

      const updateCalls: { id: string; props: Record<string, unknown> }[] = [];
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updateCalls.push({ id, props: patch.props });
        return createMockRecord(id, patch.props);
      });

      // Reverse order: stop-2 first, stop-1 second
      const result = await dispatchService.reorderStops('comp-1', 'load-1', ['stop-2', 'stop-1']);

      assert.equal(result.success, true);
      assert.equal(result.reordered_count, 2);
      assert.deepEqual(result.stop_ids, ['stop-2', 'stop-1']);

      // 2 stop updates + 1 load update
      assert.equal(updateCalls.length, 3);
      assert.equal(updateCalls[0].id, 'stop-2');
      assert.equal(updateCalls[0].props.sequence_index, 1);
      assert.equal(updateCalls[1].id, 'stop-1');
      assert.equal(updateCalls[1].props.sequence_index, 2);
      assert.equal(updateCalls[2].id, 'load-1');
      assert.deepEqual(updateCalls[2].props.stops, ['stop-2', 'stop-1']);
    });

    it('rejects empty stop_ids array', async () => {
      await assert.rejects(
        () => dispatchService.reorderStops('comp-1', 'load-1', []),
        (err: AppError) => err.status === 400 && err.message.includes('non-empty array')
      );
    });

    it('throws 404 when load does not exist', async () => {
      mock.method(recordsRepository, 'findRecord', async () => null);

      await assert.rejects(
        () => dispatchService.reorderStops('comp-1', 'nonexistent-load', ['stop-1']),
        (err: AppError) => err.status === 404
      );
    });
  });

  describe('updateStopStatus', () => {
    it('updates stop status and flags manual_override', async () => {
      const stop = createMockRecord('stop-1', { status: 'pending', manual_override: false });
      mock.method(recordsRepository, 'findRecord', async () => stop);

      let savedPatch: any = null;
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        savedPatch = patch;
        return createMockRecord(id, patch.props);
      });

      const updated = await dispatchService.updateStopStatus('comp-1', 'stop-1', 'arrived', true);
      assert.ok(updated);
      assert.equal(savedPatch.props.status, 'arrived');
      assert.equal(savedPatch.props.manual_override, true);
      assert.ok(savedPatch.props.status_updated_at);
    });

    it('rejects invalid status', async () => {
      await assert.rejects(
        () => dispatchService.updateStopStatus('comp-1', 'stop-1', 'invalid_status' as any),
        (err: AppError) => err.status === 400
      );
    });

    it('throws 404 when stop not found', async () => {
      mock.method(recordsRepository, 'findRecord', async () => null);

      await assert.rejects(
        () => dispatchService.updateStopStatus('comp-1', 'unknown-stop', 'departed'),
        (err: AppError) => err.status === 404
      );
    });
  });

  describe('transitionLoadStatus', () => {
    it('allows valid lifecycle progression', async () => {
      const draftLoad = createMockRecord('load-1', { load_number: 'LD-1', status: 'draft', client: 'client-1' });
      mock.method(invoicingService, 'assertCreditOk', async () => ({}));
      mock.method(dispatchPlanningRepository, 'lockRecord', async () => draftLoad);

      const mockClient = {
        query: async () => ({ rows: [] }),
        release: () => {},
      };
      mock.method(db, 'connect', async () => mockClient as any);

      let savedPatch: any = null;
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        savedPatch = patch;
        return createMockRecord(id, patch.props);
      });

      const assigned = await dispatchService.transitionLoadStatus('comp-1', 'load-1', 'assigned');
      assert.ok(assigned);
      assert.equal(savedPatch.props.status, 'assigned');
    });

    it('rejects illegal status transition', async () => {
      const draftLoad = createMockRecord('load-1', { load_number: 'LD-1', status: 'draft' });
      mock.method(dispatchPlanningRepository, 'lockRecord', async () => draftLoad);
      mock.method(db, 'connect', async () => ({ query: async () => ({ rows: [] }), release: () => {} } as any));

      await assert.rejects(
        () => dispatchService.transitionLoadStatus('comp-1', 'load-1', 'delivered'),
        (err: AppError) => err.status === 400 && err.message.includes('Invalid status transition')
      );
    });

    it('succeeds idempotently when transition targets current status', async () => {
      const load = createMockRecord('load-1', { status: 'in_transit' });
      mock.method(dispatchPlanningRepository, 'lockRecord', async () => load);
      mock.method(db, 'connect', async () => ({ query: async () => ({ rows: [] }), release: () => {} } as any));

      const result = await dispatchService.transitionLoadStatus('comp-1', 'load-1', 'in_transit');
      assert.ok(result);
      assert.equal(result.id, 'load-1');
    });
  });
});
