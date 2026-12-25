import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { dispatchService } from './dispatch.service';
import { recordsRepository } from '../records/records.repository';
import { invoicingService } from '../billing/invoicing.service';
import { dispatchPlanningRepository } from './dispatch-planning.repository';
import { CollectionRecordRow } from '../records/records.types';

afterEach(() => {
  mock.restoreAll();
});

test('assignEquipmentAndDriver updates load record and inserts dispatch.load.assigned into event_outbox', async () => {
  const mockLoad: CollectionRecordRow = {
    id: 'load-101',
    company_id: 'tenant-1',
    collection_id: 'col-loads',
    props: {
      load_number: 'LD-101',
      status: 'draft',
    },
    body: {},
    parent_record_id: null,
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  mock.method(dispatchPlanningRepository, 'lockRecord', async () => mockLoad);
  mock.method(invoicingService, 'assertCreditOk', async () => {});

  let insertedEventName = '';
  let insertedPayload: Record<string, unknown> = {};
  let updateCalled = false;

  const mockClient = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('INSERT INTO event_outbox')) {
        insertedEventName = (params?.[2] as string) || '';
        insertedPayload = JSON.parse((params?.[11] as string) || '{}');
        return {
          rows: [
            {
              id: 'outbox-1',
              tenant_id: params?.[1],
              event_id: params?.[0],
              event_name: params?.[2],
            },
          ],
        };
      }
      return { rows: [] };
    },
    release: () => {},
  } as unknown as PoolClient;

  mock.method(db, 'connect', async () => mockClient);
  mock.method(recordsRepository, 'updateRecord', async (_id: string, _companyId: string, patch: any) => {
    updateCalled = true;
    return {
      ...mockLoad,
      props: patch.props,
    };
  });

  const result = await dispatchService.assignEquipmentAndDriver('tenant-1', 'load-101', {
    carrier_name: 'Balkan Express',
    carrier_email: 'dispatch@balkanexpress.example',
    driver_name: 'Marko Horvat',
    driver_email: 'marko@balkanexpress.example',
    tractor_plate: 'ZG-1234-AA',
    trailer_plate: 'ZG-5678-BB',
    client_id: '11111111-1111-1111-1111-111111111111',
    agreed_rate: 1500,
  }, 'user-admin');

  assert.ok(updateCalled, 'recordsRepository.updateRecord was called');
  assert.ok(result.load, 'result.load is not null');
  assert.equal(result.load.props.carrier, 'Balkan Express');
  assert.equal(result.load.props.driver, 'Marko Horvat');
  assert.equal(result.load.props.tractor_plate, 'ZG-1234-AA');
  assert.equal(result.load.props.trailer_plate, 'ZG-5678-BB');
  assert.equal(result.load.props.status, 'assigned');
  assert.equal(insertedEventName, 'dispatch.load.assigned');
  assert.equal(insertedPayload.load_number, 'LD-101');
  assert.equal(insertedPayload.carrier_name, 'Balkan Express');
  assert.equal(insertedPayload.tractor_plate, 'ZG-1234-AA');
  assert.equal(insertedPayload.agreed_rate, 1500);
});

test('assignEquipmentAndDriver rejects over-limit client assignments with HTTP 403', async () => {
  const mockLoad: CollectionRecordRow = {
    id: 'load-102',
    company_id: 'tenant-1',
    collection_id: 'col-loads',
    props: {
      load_number: 'LD-102',
      status: 'draft',
    },
    body: {},
    parent_record_id: null,
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  mock.method(dispatchPlanningRepository, 'lockRecord', async () => mockLoad);
  mock.method(invoicingService, 'assertCreditOk', async () => {
    const error = new Error('Client exceeds credit limit');
    (error as any).status = 403;
    throw error;
  });
  mock.method(db, 'connect', async () => ({ query: async () => ({ rows: [] }), release: () => {} } as any));

  await assert.rejects(
    async () => {
      await dispatchService.assignEquipmentAndDriver('tenant-1', 'load-102', {
        carrier_name: 'Speedy Trans',
        client_id: '22222222-2222-2222-2222-222222222222',
        agreed_rate: 4500,
      });
    },
    {
      status: 403,
      message: 'Client exceeds credit limit',
    },
  );
});

for (const [label, rates, input, expected] of [
  ['zero keeps the saved amount', { agreed_rate: 4500 }, 0, 4500],
  ['omitted amount retains a numeric string', { agreed_rate: '3500.25' }, undefined, 3500.25],
  ['blank amount respects the offered rate', { offered_rate_eur: 2500 }, 0, 2500],
  ['a replacement rate is checked before persistence', { agreed_rate: 100 }, 1600, 1600],
] as const) {
  test('assignment credit checks the final load rate: ' + label, async () => {
    const queries: string[] = [];
    const transaction = {
      query: async (sql: string) => { queries.push(sql); return { rows: [] }; },
      release: () => {},
    } as unknown as PoolClient;
    mock.method(db, 'connect', async () => transaction);
    mock.method(dispatchPlanningRepository, 'lockRecord', async () => ({
      props: { status: 'draft', client: 'client-1', ...rates },
    }));
    const write = mock.method(recordsRepository, 'updateRecord', async () => null);
    const guard = mock.method(invoicingService, 'assertCreditOk', async (_id: string, _company: string, amount: number) => {
      if (amount > 1000) throw Object.assign(new Error('Credit limit exceeded'), { status: 403 });
    });
    await assert.rejects(dispatchService.assignEquipmentAndDriver('tenant-1', 'load-1', {
      agreed_rate: input,
    }), { status: 403 });
    assert.deepEqual(guard.mock.calls[0].arguments, ['client-1', 'tenant-1', expected, transaction]);
    assert.equal(write.mock.callCount(), 0);
    assert.deepEqual(queries, ['BEGIN', 'ROLLBACK']);
  });
}

test('transitionLoadStatus to dispatched emits dispatch.load.dispatched outbox event', async () => {
  mock.method(invoicingService, 'assertCreditOk', async () => ({}));
  const mockLoad: CollectionRecordRow = {
    id: 'load-103',
    company_id: 'tenant-1',
    collection_id: 'col-loads',
    props: {
      load_number: 'LD-103',
      status: 'assigned',
      client: 'client-1',
      carrier: 'Fast Haul',
      driver: 'Ivan',
      tractor_plate: 'ST-9988-CC',
    },
    body: {},
    parent_record_id: null,
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  mock.method(dispatchPlanningRepository, 'lockRecord', async () => mockLoad);

  let insertedEventName = '';
  let insertedPayload: Record<string, unknown> = {};

  const mockClient = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('INSERT INTO event_outbox')) {
        insertedEventName = (params?.[2] as string) || '';
        insertedPayload = JSON.parse((params?.[11] as string) || '{}');
        return {
          rows: [
            {
              id: 'outbox-2',
              tenant_id: params?.[1],
              event_id: params?.[0],
            },
          ],
        };
      }
      return { rows: [] };
    },
    release: () => {},
  } as unknown as PoolClient;

  mock.method(db, 'connect', async () => mockClient);
  mock.method(recordsRepository, 'updateRecord', async (_id: string, _companyId: string, patch: any) => {
    return {
      ...mockLoad,
      props: patch.props,
    };
  });

  const updated = await dispatchService.transitionLoadStatus('tenant-1', 'load-103', 'dispatched', 'Driver departed yard');
  assert.equal(updated?.props.status, 'dispatched');
  assert.ok(updated?.props.dispatched_at, 'dispatched_at timestamp populated');
  assert.equal(insertedEventName, 'dispatch.load.dispatched');
  assert.equal(insertedPayload.load_number, 'LD-103');
  assert.equal(insertedPayload.note, 'Driver departed yard');
});

test('transitionLoadStatus to completed emits dispatch.load.completed outbox event', async () => {
  const mockLoad: CollectionRecordRow = {
    id: 'load-104',
    company_id: 'tenant-1',
    collection_id: 'col-loads',
    props: {
      load_number: 'LD-104',
      status: 'delivered',
      carrier: 'Fast Haul',
      invoice_number: 'INV-2026-0042',
    },
    body: {},
    parent_record_id: null,
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  mock.method(dispatchPlanningRepository, 'lockRecord', async () => mockLoad);

  let insertedEventName = '';
  let insertedPayload: Record<string, unknown> = {};

  const mockClient = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('INSERT INTO event_outbox')) {
        insertedEventName = (params?.[2] as string) || '';
        insertedPayload = JSON.parse((params?.[11] as string) || '{}');
        return { rows: [{ id: 'outbox-3' }] };
      }
      return { rows: [] };
    },
    release: () => {},
  } as unknown as PoolClient;

  mock.method(db, 'connect', async () => mockClient);
  mock.method(recordsRepository, 'updateRecord', async (_id: string, _companyId: string, patch: any) => {
    return {
      ...mockLoad,
      props: patch.props,
    };
  });

  const updated = await dispatchService.transitionLoadStatus('tenant-1', 'load-104', 'completed', 'Final signoff');
  assert.equal(updated?.props.status, 'completed');
  assert.ok(updated?.props.completed_at, 'completed_at timestamp populated');
  assert.equal(insertedEventName, 'dispatch.load.completed');
  assert.equal(insertedPayload.invoice_number, 'INV-2026-0042');
});

test('reportException records exception on load and emits dispatch.exception.alert event', async () => {
  const mockLoad: CollectionRecordRow = {
    id: 'load-105',
    company_id: 'tenant-1',
    collection_id: 'col-loads',
    props: {
      load_number: 'LD-105',
      status: 'in_transit',
    },
    body: {},
    parent_record_id: null,
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  mock.method(recordsRepository, 'findRecord', async () => mockLoad);

  let insertedEventName = '';
  let insertedPayload: Record<string, unknown> = {};

  const mockClient = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('INSERT INTO event_outbox')) {
        insertedEventName = (params?.[2] as string) || '';
        insertedPayload = JSON.parse((params?.[11] as string) || '{}');
        return { rows: [{ id: 'outbox-4' }] };
      }
      return { rows: [] };
    },
    release: () => {},
  } as unknown as PoolClient;

  mock.method(db, 'connect', async () => mockClient);
  mock.method(recordsRepository, 'updateRecord', async () => mockLoad);

  const result = await dispatchService.reportException('tenant-1', 'load-105', {
    exception_type: 'breakdown',
    severity: 'critical',
    description: 'Flat tire on highway A1 km 142',
    location: 'A1 km 142',
  }, 'user-dispatcher');

  assert.equal(result.success, true);
  assert.equal(insertedEventName, 'dispatch.exception.alert');
  assert.equal(insertedPayload.exception_type, 'breakdown');
  assert.equal(insertedPayload.severity, 'critical');
  assert.equal(insertedPayload.description, 'Flat tire on highway A1 km 142');
  assert.equal(insertedPayload.location, 'A1 km 142');
});
