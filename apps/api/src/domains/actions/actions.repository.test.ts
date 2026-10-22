import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { actionsRepository } from './actions.repository';
import type { ActionInvocationRow, InstalledActionGrantRow } from './actions.types';

afterEach(() => {
  mock.restoreAll();
});

function invocation(overrides: Partial<ActionInvocationRow> = {}): ActionInvocationRow {
  return {
    id: 'invocation-1',
    tenant_id: 'tenant-1',
    action_kind: 'action.notification.create',
    trigger_source: 'api',
    status: 'queued',
    idempotency_key: 'same-key',
    correlation_id: 'request-1',
    event_id: '11111111-1111-4111-8111-111111111111',
    attempts: 0,
    input_redacted: {},
    output_redacted: {},
    started_at: null,
    completed_at: null,
    failed_at: null,
    error_text: null,
    error_code: null,
    error_details: null,
    created_by: 'user-1',
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

function grant(overrides: Partial<InstalledActionGrantRow> = {}): InstalledActionGrantRow {
  return {
    id: 'grant-1',
    tenant_id: 'tenant-1',
    action_kind: 'action.notification.create',
    granted_by: 'user-1',
    created_at: new Date(),
    ...overrides,
  };
}

test('createOrFindInvocation returns created:true on first insert and created:false on duplicate idempotency key without a second INSERT', async () => {
  const calls: string[] = [];

  const fakeClientFirst = {
    query: async (sql: string) => {
      calls.push(sql);
      assert.match(sql, /INSERT INTO action_invocations/);
      return { rows: [invocation()] };
    },
  } as unknown as PoolClient;

  const first = await actionsRepository.createOrFindInvocation(fakeClientFirst, {
    tenantId: 'tenant-1',
    actionKind: 'action.notification.create',
    idempotencyKey: 'same-key',
    correlationId: 'request-1',
    eventId: '11111111-1111-4111-8111-111111111111',
    triggerSource: 'api',
    inputRedacted: {},
    userId: 'user-1',
  });
  assert.equal(first.created, true);
  assert.equal(first.invocation.id, 'invocation-1');

  const secondCalls: string[] = [];
  const fakeClientSecond = {
    query: async (sql: string) => {
      secondCalls.push(sql);
      if (/^\s*INSERT INTO action_invocations/.test(sql)) {
        return { rows: [] };
      }
      assert.match(sql, /SELECT \* FROM action_invocations/);
      assert.match(sql, /tenant_id = \$1 AND action_kind = \$2 AND idempotency_key = \$3/);
      return { rows: [invocation({ id: 'invocation-1' })] };
    },
  } as unknown as PoolClient;

  const second = await actionsRepository.createOrFindInvocation(fakeClientSecond, {
    tenantId: 'tenant-1',
    actionKind: 'action.notification.create',
    idempotencyKey: 'same-key',
    correlationId: 'request-1',
    eventId: '11111111-1111-4111-8111-111111111111',
    triggerSource: 'api',
    inputRedacted: {},
    userId: 'user-1',
  });
  assert.equal(second.created, false);
  assert.equal(second.invocation.id, 'invocation-1');
  // The conflicting INSERT is attempted (and returns no rows via ON CONFLICT DO
  // NOTHING), then the code falls back to the SELECT branch — never issuing a
  // second INSERT with different data.
  assert.equal(secondCalls.length, 2);
  assert.match(secondCalls[0], /^\s*INSERT INTO action_invocations/);
  assert.match(secondCalls[1], /^\s*SELECT \* FROM action_invocations/);
});

test('createOrFindInvocation throws if the idempotency lookup also comes back empty', async () => {
  const fakeClient = {
    query: async (sql: string) => {
      return { rows: [] };
    },
  } as unknown as PoolClient;

  await assert.rejects(
    actionsRepository.createOrFindInvocation(fakeClient, {
      tenantId: 'tenant-1',
      actionKind: 'action.notification.create',
      idempotencyKey: 'same-key',
      correlationId: 'request-1',
      eventId: '11111111-1111-4111-8111-111111111111',
      triggerSource: 'api',
      inputRedacted: {},
      userId: 'user-1',
    }),
    /Action invocation idempotency lookup failed/,
  );
});

test('insertStep writes CASE WHEN succeeded/failed timestamp idiom keyed on the status bind param', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      capturedSql = sql;
      capturedParams = params;
      return { rows: [{ id: 'step-1' }] };
    },
  } as unknown as PoolClient;

  await actionsRepository.insertStep(fakeClient, {
    tenantId: 'tenant-1',
    actionInvocationId: 'invocation-1',
    actionKind: 'action.notification.create',
    stepOrder: 1,
    status: 'succeeded',
    attempts: 1,
  });

  assert.match(capturedSql, /CASE WHEN \$5 = 'succeeded' THEN NOW\(\) ELSE NULL END/);
  assert.match(capturedSql, /CASE WHEN \$5 = 'failed' THEN NOW\(\) ELSE NULL END/);
  assert.equal(capturedParams[4], 'succeeded');
});

test('findGrant issues a tenant+kind-scoped SELECT and returns null on no match', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedSql = sql;
    capturedParams = params;
    return { rows: [] };
  });

  const result = await actionsRepository.findGrant('tenant-1', 'action.notification.create');

  assert.equal(result, null);
  assert.match(capturedSql, /WHERE tenant_id = \$1 AND action_kind = \$2/);
  assert.deepEqual(capturedParams, ['tenant-1', 'action.notification.create']);
});

test('findGrant returns the row when a match exists', async () => {
  const row = grant();
  mock.method(db, 'query', async () => ({ rows: [row] }));

  const result = await actionsRepository.findGrant('tenant-1', 'action.notification.create');

  assert.equal(result, row);
});

test('repository tenant scoping is present on action read/write SQL paths', async () => {
  const captured: string[] = [];
  mock.method(db, 'query', async (sql: string) => {
    captured.push(sql);
    return { rows: [] };
  });

  await actionsRepository.invocationDetail('invocation-1', 'tenant-1');
  await actionsRepository.findGrant('tenant-1', 'action.notification.create');
  await actionsRepository.listGrants('tenant-1');
  await actionsRepository.createGrant({ tenantId: 'tenant-1', actionKind: 'action.notification.create', grantedBy: 'user-1' });

  assert.ok(captured.every((sql) => /tenant_id/.test(sql)));
  assert.ok(captured.some((sql) => /WHERE id = \$1 AND tenant_id = \$2/.test(sql)));
  assert.ok(captured.some((sql) => /WHERE tenant_id = \$1 AND action_kind = \$2/.test(sql)));
});

test('invocationDetail returns null when the parent row is not found', async () => {
  mock.method(db, 'query', async () => ({ rows: [] }));

  const result = await actionsRepository.invocationDetail('invocation-1', 'tenant-1');

  assert.equal(result, null);
});

test('invocationDetail returns invocation + ordered steps when found', async () => {
  const calls: string[] = [];
  mock.method(db, 'query', async (sql: string) => {
    calls.push(sql);
    if (/^\s*SELECT \* FROM action_invocations/.test(sql)) {
      return { rows: [invocation()] };
    }
    return { rows: [{ id: 'step-1', step_order: 1 }] };
  });

  const result = await actionsRepository.invocationDetail('invocation-1', 'tenant-1');

  assert.ok(result);
  assert.equal(result?.invocation.id, 'invocation-1');
  assert.equal(result?.steps.length, 1);
  assert.match(calls[1], /ORDER BY step_order ASC/);
});

test('createGrant upserts via ON CONFLICT (tenant_id, plugin_install_id, action_kind) DO UPDATE', async () => {
  let capturedSql = '';
  mock.method(db, 'query', async (sql: string) => {
    capturedSql = sql;
    return { rows: [grant()] };
  });

  const result = await actionsRepository.createGrant({
    tenantId: 'tenant-1',
    actionKind: 'action.notification.create',
    grantedBy: 'user-1',
  });

  assert.match(
    capturedSql,
    /ON CONFLICT \(tenant_id, plugin_install_id, action_kind\) DO UPDATE SET granted_by = EXCLUDED\.granted_by/,
  );
  assert.equal(result.id, 'grant-1');
});

test('ActionInvokeEnvelopeSchema accepts a request that carries plugin_id', async () => {
  const { ActionInvokeEnvelopeSchema } = await import('./dto/actions.dto');
  const parsed = ActionInvokeEnvelopeSchema.safeParse({
    action_kind: 'action.workflow.run',
    input: {},
    plugin_id: 'vectra.runworkflow',
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.plugin_id, 'vectra.runworkflow');
  }
});

test('ActionInvokeEnvelopeSchema still succeeds when plugin_id is omitted (backward compatible)', async () => {
  const { ActionInvokeEnvelopeSchema } = await import('./dto/actions.dto');
  const parsed = ActionInvokeEnvelopeSchema.safeParse({
    action_kind: 'action.workflow.run',
    input: {},
  });

  assert.equal(parsed.success, true);
});

test('resolvePluginInstallId issues a tenant+plugin_id-scoped SELECT and returns null on no match', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedSql = sql;
    capturedParams = params;
    return { rows: [] };
  });

  const result = await actionsRepository.resolvePluginInstallId('tenant-1', 'vectra.runworkflow');

  assert.equal(result, null);
  assert.match(capturedSql, /SELECT id FROM plugin_installs WHERE tenant_id = \$1 AND plugin_id = \$2/);
  assert.deepEqual(capturedParams, ['tenant-1', 'vectra.runworkflow']);
});

test('findGrantForInvocation issues an install-scoped SELECT with IS NOT DISTINCT FROM on plugin_install_id', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedSql = sql;
    capturedParams = params;
    return { rows: [grant()] };
  });

  const result = await actionsRepository.findGrantForInvocation('tenant-1', 'action.workflow.run', 'install-1');

  assert.match(capturedSql, /plugin_install_id IS NOT DISTINCT FROM \$3/);
  assert.deepEqual(capturedParams, ['tenant-1', 'action.workflow.run', 'install-1']);
  assert.deepEqual(result, grant());
});

test('findGrantForInvocation passes null as the third bind param for the legacy/system-caller fallback path', async () => {
  let capturedParams: unknown[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedParams = params;
    return { rows: [] };
  });

  const result = await actionsRepository.findGrantForInvocation('tenant-1', 'action.workflow.run', null);

  assert.equal(result, null);
  assert.deepEqual(capturedParams, ['tenant-1', 'action.workflow.run', null]);
});

test('markRunning is scoped to id and tenant_id', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      capturedSql = sql;
      capturedParams = params;
      return { rows: [invocation({ status: 'running', attempts: 1 })] };
    },
  } as unknown as PoolClient;

  const result = await actionsRepository.markRunning(fakeClient, 'invocation-1', 'tenant-1');

  assert.match(capturedSql, /WHERE id = \$1 AND tenant_id = \$2/);
  assert.deepEqual(capturedParams, ['invocation-1', 'tenant-1']);
  assert.equal(result.status, 'running');
});

test('markComplete writes CASE WHEN succeeded/failed idiom keyed on the status bind param', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      capturedSql = sql;
      capturedParams = params;
      return { rows: [invocation({ status: 'succeeded' })] };
    },
  } as unknown as PoolClient;

  await actionsRepository.markComplete(
    fakeClient, 'invocation-1', 'tenant-1', 'succeeded', null, null, null, { notification_id: 'n1' },
  );

  assert.match(capturedSql, /CASE WHEN \$3 = 'succeeded' THEN NOW\(\) ELSE completed_at END/);
  assert.match(capturedSql, /CASE WHEN \$3 = 'failed' THEN NOW\(\) ELSE failed_at END/);
  assert.match(capturedSql, /WHERE id = \$1 AND tenant_id = \$2/);
  assert.equal(capturedParams[2], 'succeeded');
  assert.match(capturedSql, /error_code = \$5/);
  assert.match(capturedSql, /error_details = \$6/);
});
