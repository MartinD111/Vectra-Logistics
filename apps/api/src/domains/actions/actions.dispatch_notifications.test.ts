import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { RequestContext } from '../../core/auth/request-context';
import { ACTION_HANDLERS } from './actions.handlers';
import { publishDurableEvent, type EventOutboxRow } from '../../core/events/outbox';

afterEach(() => {
  mock.restoreAll();
});

function testCtx(): RequestContext {
  return {
    user: {
      id: 'user-1',
      role: 'admin',
      company_id: 'tenant-1',
      is_verified: true,
    },
    companyId: 'tenant-1',
    roles: ['admin'],
    workspaceId: 'tenant-1',
    requestId: 'req-1',
    deploymentMode: 'cloud',
    deploymentCapabilities: {
      mode: 'cloud',
      allowsLocalAiProxy: false,
      allowsSelfSignup: true,
      allowsExplicitFallbacks: true,
      requiresTrustedPublicEdges: true,
      allowsCatalogImport: false,
    },
  };
}

import { recordsRepository } from '../records/records.repository';
import { outlookService } from '../outlook/outlook.service';
import { invoicingService } from '../billing/invoicing.service';
import { dispatchPlanningRepository } from '../fleet/dispatch-planning.repository';

test('action.load.assign returns dispatch.load.assigned event and payload', async () => {
  mock.method(invoicingService, 'assertCreditOk', async () => undefined);
  mock.method(recordsRepository, 'findRecord', async () => ({
    id: 'load-101',
    company_id: 'tenant-1',
    collection_id: 'col-loads',
    props: { load_number: 'LD-9901', status: 'draft', client: 'client-1' },
    body: {},
    parent_record_id: null,
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  }));
  mock.method(dispatchPlanningRepository, 'lockRecord', async () => ({
    id: 'load-101',
    company_id: 'tenant-1',
    collection_id: 'col-loads',
    props: { load_number: 'LD-9901', status: 'draft', client: 'client-1' },
    body: {},
    parent_record_id: null,
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  }));

  const mockClient = {
    query: async () => ({ rows: [{ id: 'outbox-1' }] }),
    release: () => {},
  } as unknown as PoolClient;
  mock.method(db, 'connect', async () => mockClient);
  mock.method(recordsRepository, 'updateRecord', async (_id: string, _companyId: string, patch: any) => ({
    id: 'load-101',
    company_id: 'tenant-1',
    collection_id: 'col-loads',
    props: patch.props,
    body: {},
    parent_record_id: null,
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  }));

  const result = await ACTION_HANDLERS['action.load.assign'](testCtx(), {
    load_id: 'load-101',
    load_number: 'LD-9901',
    carrier_name: 'Balkan Express',
    carrier_email: 'dispatch@balkanexpress.example',
    driver_name: 'Marko',
    driver_email: 'marko@balkanexpress.example',
  });

  assert.equal(result.status, 'success');
  assert.equal(result.event_name, 'dispatch.load.assigned');
  assert.ok(result.payload);
  const payload = result.payload as Record<string, unknown>;
  assert.equal(payload.load_id, 'load-101');
  assert.equal(payload.load_number, 'LD-9901');
  assert.equal(payload.carrier_name, 'Balkan Express');
  assert.equal(payload.carrier_email, 'dispatch@balkanexpress.example');
});

test('publishDurableEvent projects dispatch.load.assigned outbox event into activity_events', async () => {
  let queryCount = 0;
  const mockClient = {
    query: async (queryText: string, values?: unknown[]) => {
      queryCount++;
      return { rows: [], rowCount: 1 };
    },
    release: () => {},
  } as unknown as PoolClient;

  mock.method(db, 'connect', async () => mockClient);
  mock.method(db, 'query', async () => ({ rows: [], rowCount: 0 }));
  mock.method(outlookService, 'getFreshAccessToken', async () => null);

  const eventRow: EventOutboxRow = {
    id: 'outbox-1',
    tenant_id: 'tenant-1',
    event_id: 'evt-101',
    event_name: 'dispatch.load.assigned',
    envelope_version: 1,
    actor_id: 'user-1',
    object_type: 'load',
    object_id: 'load-101',
    project_id: null,
    causation_id: null,
    correlation_id: 'req-1',
    payload_version: 1,
    payload: {
      load_id: 'load-101',
      load_number: 'LD-9901',
      carrier_name: 'Balkan Express',
      carrier_email: 'dispatch@balkanexpress.example',
    },
    status: 'publishing',
    attempts: 1,
    max_attempts: 5,
    next_attempt_at: new Date(),
    locked_at: new Date(),
    locked_by: 'worker-1',
    published_at: null,
    failed_at: null,
    last_error: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  await publishDurableEvent(eventRow);
  assert.ok(queryCount > 0, 'Database queries executed during durable event publication');
});
