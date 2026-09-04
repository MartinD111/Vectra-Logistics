import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { projectDispatchEvent } from './dispatch-events.projector';
import { notificationsService } from '../notifications/notifications.service';
import { workflowsService } from '../workflows/workflows.service';
import { outlookService } from '../outlook/outlook.service';
import type { EventOutboxRow } from '../../core/events/outbox';

afterEach(() => {
  mock.restoreAll();
});

test('projectDispatchEvent projects dispatch.load.assigned into activity_events and creates in-app notification', async () => {
  const queryLog: Array<{ sql: string; params: unknown[] }> = [];

  const mockClient = {
    query: async (sql: string, params?: unknown[]) => {
      queryLog.push({ sql, params: params || [] });
      if (sql.includes('SELECT id FROM users')) {
        return { rows: [{ id: 'user-dispatcher-1' }] };
      }
      if (sql.includes('SELECT * FROM webhook_subscriptions')) {
        return { rows: [] };
      }
      return { rows: [] };
    },
    release: () => {},
  } as unknown as PoolClient;

  let createdNotification: any = null;
  mock.method(notificationsService, 'create', async (input: any) => {
    createdNotification = input;
    return { id: 'notif-1', ...input };
  });

  let triggeredWorkflowEvent: any = null;
  mock.method(workflowsService, 'triggerEventRun', async (_tenantId: string, event: any) => {
    triggeredWorkflowEvent = event;
    return [];
  });

  mock.method(outlookService, 'getFreshAccessToken', async () => null);

  const event: EventOutboxRow = {
    id: 'outbox-1',
    tenant_id: 'tenant-1',
    event_id: 'evt-101',
    event_name: 'dispatch.load.assigned',
    envelope_version: 1,
    actor_id: 'user-admin',
    object_type: 'load',
    object_id: 'load-101',
    project_id: null,
    causation_id: null,
    correlation_id: 'req-101',
    payload_version: 1,
    payload: {
      load_id: 'load-101',
      load_number: 'LD-101',
      carrier_name: 'Adria Transport',
      carrier_email: 'dispatch@adria.example',
      driver_name: 'Luka',
      driver_email: 'luka@adria.example',
      tractor_plate: 'RI-100-AA',
      trailer_plate: 'RI-200-BB',
      agreed_rate: 1800,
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

  await projectDispatchEvent(mockClient, event);

  // Check activity_events insertion
  const activityInsert = queryLog.find((q) => q.sql.includes('INSERT INTO activity_events'));
  assert.ok(activityInsert, 'Inserted into activity_events');
  assert.equal(activityInsert.params[0], 'tenant-1');
  assert.equal(activityInsert.params[2], 'dispatch.load.assigned');

  // Check notification created
  assert.ok(createdNotification, 'In-app notification created');
  assert.equal(createdNotification.title, 'Load LD-101 Assigned');
  assert.equal(createdNotification.userId, 'user-dispatcher-1');

  // Check workflow trigger called
  assert.ok(triggeredWorkflowEvent, 'workflowsService.triggerEventRun called');
  assert.equal(triggeredWorkflowEvent.event_name, 'dispatch.load.assigned');
});

test('projectDispatchEvent projects dispatch.exception.alert with critical alert badge', async () => {
  const queryLog: Array<{ sql: string; params: unknown[] }> = [];

  const mockClient = {
    query: async (sql: string, params?: unknown[]) => {
      queryLog.push({ sql, params: params || [] });
      if (sql.includes('SELECT id FROM users')) {
        return { rows: [{ id: 'user-dispatcher-2' }] };
      }
      if (sql.includes('SELECT * FROM webhook_subscriptions')) {
        return { rows: [] };
      }
      return { rows: [] };
    },
    release: () => {},
  } as unknown as PoolClient;

  let createdNotification: any = null;
  mock.method(notificationsService, 'create', async (input: any) => {
    createdNotification = input;
    return { id: 'notif-2', ...input };
  });

  mock.method(workflowsService, 'triggerEventRun', async () => []);
  mock.method(outlookService, 'getFreshAccessToken', async () => null);

  const event: EventOutboxRow = {
    id: 'outbox-2',
    tenant_id: 'tenant-1',
    event_id: 'evt-102',
    event_name: 'dispatch.exception.alert',
    envelope_version: 1,
    actor_id: 'user-driver',
    object_type: 'load',
    object_id: 'load-102',
    project_id: null,
    causation_id: null,
    correlation_id: 'req-102',
    payload_version: 1,
    payload: {
      load_id: 'load-102',
      load_number: 'LD-102',
      exception_type: 'accident',
      severity: 'critical',
      description: 'Collision on highway exit, emergency services called',
      location: 'A3 km 88',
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

  await projectDispatchEvent(mockClient, event);

  assert.ok(createdNotification);
  assert.equal(createdNotification.type, 'alert');
  assert.equal(createdNotification.title, '[ALERT] Exception on Load LD-102');
  assert.ok(createdNotification.body.includes('ACCIDENT'));
});

test('projectDispatchEvent signs and dispatches to registered webhook subscriptions', async () => {
  const queryLog: Array<{ sql: string; params: unknown[] }> = [];

  const mockClient = {
    query: async (sql: string, params?: unknown[]) => {
      queryLog.push({ sql, params: params || [] });
      if (sql.includes('SELECT id FROM users')) {
        return { rows: [] };
      }
      if (sql.includes('SELECT * FROM webhook_subscriptions')) {
        return {
          rows: [
            {
              id: 'sub-1',
              company_id: 'tenant-1',
              name: 'Carrier TMS Webhook',
              url: 'https://carrier.example/webhooks/dispatch',
              secret: 'supersecretkey123',
              events: ['dispatch.*'],
              enabled: true,
            },
          ],
        };
      }
      return { rows: [] };
    },
    release: () => {},
  } as unknown as PoolClient;

  mock.method(notificationsService, 'create', async () => ({ id: 'notif-3' }));
  mock.method(workflowsService, 'triggerEventRun', async () => []);
  mock.method(outlookService, 'getFreshAccessToken', async () => null);

  // Mock global fetch for webhook call
  let dispatchedUrl = '';
  let dispatchedHeaders: any = {};
  (global as any).fetch = async (url: string, opts: any) => {
    dispatchedUrl = url;
    dispatchedHeaders = opts.headers;
    return {
      ok: true,
      status: 200,
    };
  };

  const event: EventOutboxRow = {
    id: 'outbox-3',
    tenant_id: 'tenant-1',
    event_id: 'evt-103',
    event_name: 'dispatch.load.dispatched',
    envelope_version: 1,
    actor_id: 'user-admin',
    object_type: 'load',
    object_id: 'load-103',
    project_id: null,
    causation_id: null,
    correlation_id: 'req-103',
    payload_version: 1,
    payload: {
      load_id: 'load-103',
      load_number: 'LD-103',
      carrier_name: 'Adria Transport',
      dispatched_at: new Date().toISOString(),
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

  await projectDispatchEvent(mockClient, event);

  assert.equal(dispatchedUrl, 'https://carrier.example/webhooks/dispatch');
  assert.ok(dispatchedHeaders['X-Vectra-Signature'], 'X-Vectra-Signature header present');
  assert.ok(dispatchedHeaders['X-Vectra-Signature'].startsWith('sha256='));
  assert.equal(dispatchedHeaders['X-Vectra-Event'], 'dispatch.load.dispatched');

  const deliveryLog = queryLog.find((q) => q.sql.includes('INSERT INTO webhook_delivery_logs'));
  assert.ok(deliveryLog, 'Inserted into webhook_delivery_logs');
  assert.equal(deliveryLog.params[4], 'delivered');
  assert.equal(deliveryLog.params[5], 200);
});
