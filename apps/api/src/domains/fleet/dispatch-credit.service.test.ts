import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { recordsService } from '../records/records.service';
import { invoicingService } from '../billing/invoicing.service';
import { db } from '../../core/db';
import { dispatchService } from './dispatch.service';
import { assertLoadCredit } from './dispatch-credit.service';
import { dispatchPlanningRepository } from './dispatch-planning.repository';
import type { CollectionRecordRow, DataCollectionRow } from '../records/records.types';

const companyId = 'tenant-1';
const collectionId = '11111111-1111-4111-8111-111111111111';
function record(props: Record<string, unknown>, id = 'record-1'): CollectionRecordRow {
  return { id, company_id: companyId, collection_id: collectionId, props, body: {}, parent_record_id: null,
    sort_order: 0, created_by: null, created_at: new Date(), updated_at: new Date() };
}
function collection(name: string): DataCollectionRow {
  return { id: collectionId, company_id: companyId, name, project_id: null, folder_id: null, created_by: null,
    created_at: new Date(), updated_at: new Date(), archived_at: null,
    schema: [{ id: 'status', name: 'Status', type: 'select' }, { id: 'client', name: 'Client', type: 'relation' },
      { id: 'agreed_rate', name: 'Rate', type: 'number' }, { id: 'load', name: 'Load', type: 'relation' }] };
}
afterEach(() => mock.restoreAll());

test('status activation uses the existing credit assertion and never writes on rejection', async () => {
  const load = record({ status: 'draft', client: ['client-1'], agreed_rate: 900 });
  const transactionClient = { query: async () => ({ rows: [] }), release: () => {} };
  mock.method(dispatchPlanningRepository, 'lockRecord', async () => load);
  mock.method(db, 'connect', async () => transactionClient as any);
  const guard = mock.method(invoicingService, 'assertCreditOk', async () => { throw new AppError(403, 'Credit exceeded'); });
  const write = mock.method(recordsRepository, 'updateRecord', async () => record({}));
  await assert.rejects(dispatchService.transitionLoadStatus(companyId, 'record-1', 'assigned'), { status: 403 });
  assert.deepEqual(guard.mock.calls[0].arguments, ['client-1', companyId, 900, transactionClient]);
  assert.equal(write.mock.calls.length, 0);
});

test('generic record create and update cannot bypass the credit guard', async () => {
  mock.method(recordsRepository, 'findCollection', async () => collection('Loads'));
  mock.method(recordsRepository, 'findRecord', async () => record({ status: 'draft' }));
  const write = mock.method(recordsRepository, 'updateRecord', async () => record({}));
  const create = mock.method(recordsRepository, 'createRecord', async () => record({}));
  mock.method(invoicingService, 'assertCreditOk', async () => { throw new AppError(403, 'Credit exceeded'); });
  const props = { status: 'assigned', client: ['client-1'], agreed_rate: 900 };
  await assert.rejects(recordsService.createRecord(companyId, { collection_id: collectionId, props }), { status: 403 });
  await assert.rejects(recordsService.updateRecord('record-1', companyId, { props }), { status: 403 });
  assert.equal(write.mock.calls.length, 0);
  assert.equal(create.mock.calls.length, 0);
});

test('removing the client cannot turn an assigned load into unchecked freight', async () => {
  mock.method(recordsRepository, 'findCollection', async () => collection('Loads'));
  mock.method(recordsRepository, 'findRecord', async () => record({ status: 'assigned', client: ['client-1'] }));
  await assert.rejects(
    recordsService.updateRecord('record-1', companyId, { props: { status: 'assigned', client: null } }),
    { status: 403, code: 'credit_data_unavailable' },
  );
});

test('all participating clients are checked, combining charges for the same client', async () => {
  const guard = mock.method(invoicingService, 'assertCreditOk', async () => ({}));
  await assertLoadCredit(companyId, { client: 'client-a', agreed_rate: 300 }, { extraShipments: [
    record({ client: ['client-a'], offered_rate_eur: 400 }, 'shipment-1'),
    record({ client: 'client-a', offered_rate_eur: 500 }, 'shipment-2'),
    record({ client: ['client-b'], offered_rate_eur: 600 }, 'shipment-3'),
  ] });
  assert.deepEqual(guard.mock.calls.map((call) => call.arguments), [
    ['client-a', companyId, 900, undefined],
    ['client-b', companyId, 600, undefined],
  ]);
});

test('cross-tenant related shipments fail closed', async () => {
  mock.method(recordsRepository, 'findRecord', async () => null);
  const guard = mock.method(invoicingService, 'assertCreditOk', async () => ({}));
  await assert.rejects(assertLoadCredit(companyId, { client: 'client-1', shipments: ['foreign-id'] }), { status: 404 });
  assert.equal(guard.mock.calls.length, 0);
});

test('empty optional fields and legacy scalar relationships remain usable for drafts', async () => {
  mock.method(recordsRepository, 'findCollection', async () => collection('Loads'));
  mock.method(recordsRepository, 'createRecord', async (_companyId: string, input: { props?: Record<string, unknown> }) => record(input.props ?? {}));
  const result = await recordsService.createRecord(companyId, {
    collection_id: collectionId, props: { status: 'draft', client: null, agreed_rate: null },
  });
  assert.equal(result.props.client, null);
});

test('updating a shipment attached to a load includes existing shipments on that load without double-counting', async () => {
  const loadsCollectionId = '22222222-2222-4222-8222-222222222222';
  const loadRecord: CollectionRecordRow = {
    ...record({
      status: 'assigned',
      client: ['client-a'],
      agreed_rate: 300,
      shipments: ['shipment-1', 'shipment-2'],
    }, 'load-1'),
    collection_id: loadsCollectionId,
  };
  const existingShipment1 = record({ client: ['client-a'], agreed_rate: 100, load: 'load-1' }, 'shipment-1');
  const existingShipment2 = record({ client: ['client-a'], agreed_rate: 400, load: 'load-1' }, 'shipment-2');

  mock.method(recordsRepository, 'findCollection', async (id: string) =>
    id === loadsCollectionId ? collection('Loads') : collection('Shipments'),
  );
  mock.method(recordsRepository, 'findRecord', async (id: string) => {
    if (id === 'shipment-1') return existingShipment1;
    if (id === 'shipment-2') return existingShipment2;
    if (id === 'load-1') return loadRecord;
    return null;
  });

  const guard = mock.method(invoicingService, 'assertCreditOk', async () => {
    throw new AppError(403, 'Credit limit exceeded');
  });
  const write = mock.method(recordsRepository, 'updateRecord', async () => existingShipment1);

  await assert.rejects(
    recordsService.updateRecord('shipment-1', companyId, {
      props: { status: 'assigned', client: ['client-a'], agreed_rate: 700, load: 'load-1' },
    }),
    { status: 403 },
  );

  // Combined charge: updated shipment-1 (700) + existing shipment-2 (400) = 1100 (NOT 700 + 100 + 400)
  assert.deepEqual(guard.mock.calls.map((call) => call.arguments), [
    ['client-a', companyId, 1100, undefined],
  ]);
  assert.equal(write.mock.calls.length, 0);
});
