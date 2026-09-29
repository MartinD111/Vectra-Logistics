import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { invoicingService } from '../billing/invoicing.service';
import { dispatchPlanningRepository } from './dispatch-planning.repository';
import { dispatchPlanningService } from './dispatch-planning.service';
import type { CollectionRecordRow } from '../records/records.types';

function record(id: string, props: Record<string, unknown>): CollectionRecordRow {
  return { id, company_id: 'tenant-1', collection_id: 'collection-1', props, body: {}, parent_record_id: null,
    sort_order: 0, created_by: null, created_at: new Date(), updated_at: new Date() };
}
function setup(loadProps: Record<string, unknown> = {}) {
  const statements: string[] = [];
  const writes: { id: string; props?: Record<string, unknown>; client?: PoolClient }[] = [];
  const client = { query: async (sql: string) => { statements.push(sql); return { rows: [{ id: 'event-1' }] }; }, release: () => {} } as unknown as PoolClient;
  mock.method(db, 'connect', async () => client);
  const load = record('load-1', { status: 'draft', client: 'client-1', ...loadProps });
  const shipment = record('shipment-1', { status: 'draft', client: 'client-1', offered_rate_eur: 100 });
  mock.method(dispatchPlanningRepository, 'lockRecord', async (_client: PoolClient, _companyId: string, id: string) => id === load.id ? load : id === shipment.id ? shipment : null);
  mock.method(dispatchPlanningRepository, 'relatedRecords', async () => []);
  mock.method(invoicingService, 'assertCreditOk', async () => ({}));
  mock.method(recordsRepository, 'updateRecord', async (id: string, _companyId: string, patch: { props?: Record<string, unknown> }, executor?: PoolClient) => {
    writes.push({ id, props: patch.props, client: executor }); return record(id, patch.props ?? {});
  });
  return { statements, writes, client, load, shipment };
}
afterEach(() => mock.restoreAll());

test('attach persists both sides with the same transaction and a durable event', async () => {
  const { statements, writes, client } = setup();
  await dispatchPlanningService.attachShipment('tenant-1', 'load-1', 'shipment-1');
  assert.deepEqual(writes.map((write) => [write.id, write.props?.load, write.props?.shipments]), [
    ['shipment-1', 'load-1', undefined], ['load-1', undefined, ['shipment-1']],
  ]);
  assert.ok(writes.every((write) => write.client === client));
  assert.ok(statements.some((sql) => sql.includes('INSERT INTO event_outbox')));
  assert.equal(statements.at(-1), 'COMMIT');
});

test('credit rejection rolls back attachment before either side changes', async () => {
  const { statements, writes } = setup();
  mock.method(invoicingService, 'assertCreditOk', async () => { throw new AppError(403, 'Credit exceeded'); });
  await assert.rejects(dispatchPlanningService.attachShipment('tenant-1', 'load-1', 'shipment-1'), { status: 403 });
  assert.equal(writes.length, 0);
  assert.equal(statements.at(-1), 'ROLLBACK');
});

test('attachment cannot steal a shipment from another load', async () => {
  const { shipment, writes } = setup();
  shipment.props.load = ['load-2'];
  await assert.rejects(dispatchPlanningService.attachShipment('tenant-1', 'load-1', 'shipment-1'), { status: 409 });
  assert.equal(writes.length, 0);
});

test('detach clears the reverse relationship and preserves remaining shipment links', async () => {
  const { shipment, writes } = setup({ shipments: ['shipment-1', 'shipment-2'] });
  shipment.props.load = ['load-1'];
  mock.method(dispatchPlanningRepository, 'relatedRecords', async () => [shipment, record('shipment-2', { load: 'load-1' })]);
  await dispatchPlanningService.detachShipment('tenant-1', 'load-1', 'shipment-1');
  assert.equal(writes[0].props?.load, null);
  assert.equal(writes[0].props?.status, 'draft');
  assert.deepEqual(writes[1].props?.shipments, ['shipment-2']);
});

test('reordering cannot move stops from another load or omit existing stops', async () => {
  const { writes } = setup({ stops: ['stop-1', 'stop-2'] });
  mock.method(dispatchPlanningRepository, 'relatedRecords', async () => [record('stop-1', { load: 'load-1' }), record('stop-2', { load: 'load-1' })]);
  await assert.rejects(dispatchPlanningService.reorderStops('tenant-1', 'load-1', ['stop-1']), { status: 400 });
  await assert.rejects(dispatchPlanningService.reorderStops('tenant-1', 'load-1', ['stop-1', 'foreign-stop']), { status: 400 });
  assert.equal(writes.length, 0);
});

test('deleting a stop compacts the sequence and updates load membership atomically', async () => {
  const { writes, client, statements } = setup({ stops: ['stop-1', 'stop-2'] });
  const first = record('stop-1', { load: 'load-1', sequence_index: 1 });
  const second = record('stop-2', { load: 'load-1', sequence_index: 2 });
  mock.method(dispatchPlanningRepository, 'relatedRecords', async () => [first, second]);
  const removed = mock.method(recordsRepository, 'deleteRecord', async () => first);
  await dispatchPlanningService.deleteStop('tenant-1', 'load-1', 'stop-1');
  assert.deepEqual(removed.mock.calls[0].arguments, ['stop-1', 'tenant-1', client]);
  assert.equal(writes[0].props?.sequence_index, 1);
  assert.deepEqual(writes[1].props?.stops, ['stop-2']);
  assert.equal(statements.at(-1), 'COMMIT');
});

test('delivered loads cannot be silently changed by planning actions', async () => {
  const { writes } = setup({ status: 'delivered' });
  await assert.rejects(dispatchPlanningService.attachShipment('tenant-1', 'load-1', 'shipment-1'), { status: 409 });
  assert.equal(writes.length, 0);
});
