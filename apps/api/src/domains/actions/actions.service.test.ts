import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { RequestContext } from '../../core/auth/request-context';
import * as activityLog from '../../core/events/activityLog';
import * as outbox from '../../core/events/outbox';
import { workflowsService } from '../workflows/workflows.service';
import type { WorkflowRunDetail, WorkflowRunRow, WorkflowRunStepRow } from '../workflows/workflows.types';
import { ACTION_HANDLERS } from './actions.handlers';
import { actionsRepository } from './actions.repository';
import { actionsService } from './actions.service';
import type { ActionInvocationRow, ActionInvocationStepRow, ActionKind, InstalledActionGrantRow } from './actions.types';

afterEach(() => {
  mock.restoreAll();
});

function ctx(overrides: Partial<RequestContext> = {}): RequestContext {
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
    requestId: 'request-1',
    deploymentMode: 'cloud',
    deploymentCapabilities: {
      mode: 'cloud',
      allowsLocalAiProxy: false,
      allowsSelfSignup: true,
      allowsExplicitFallbacks: true,
      requiresTrustedPublicEdges: true,
      allowsCatalogImport: false,
    },
    ...overrides,
  };
}

function invocationRow(overrides: Partial<ActionInvocationRow> = {}): ActionInvocationRow {
  return {
    id: 'invocation-1',
    tenant_id: 'tenant-1',
    action_kind: 'action.notification.create',
    trigger_source: 'api',
    status: 'queued',
    idempotency_key: 'key-1',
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

function stepRow(overrides: Partial<ActionInvocationStepRow> = {}): ActionInvocationStepRow {
  return {
    id: 'step-1',
    tenant_id: 'tenant-1',
    action_invocation_id: 'invocation-1',
    action_kind: 'action.notification.create',
    step_order: 1,
    status: 'succeeded',
    attempts: 1,
    started_at: new Date(),
    completed_at: new Date(),
    failed_at: null,
    error_text: null,
    output_redacted: {},
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

function grantRow(overrides: Partial<InstalledActionGrantRow> = {}): InstalledActionGrantRow {
  return {
    id: 'grant-1',
    tenant_id: 'tenant-1',
    action_kind: 'action.notification.create',
    granted_by: 'user-1',
    created_at: new Date(),
    ...overrides,
  };
}

function workflowRun(overrides: Partial<WorkflowRunRow> = {}): WorkflowRunRow {
  return {
    id: 'run-1',
    tenant_id: 'tenant-1',
    workflow_id: 'workflow-1',
    workflow_version: 1,
    trigger_type: 'manual',
    status: 'succeeded',
    idempotency_key: 'wf-key',
    correlation_id: 'request-1',
    event_id: '22222222-2222-4222-8222-222222222222',
    attempts: 1,
    started_at: new Date(),
    completed_at: new Date(),
    failed_at: null,
    error_text: null,
    created_by: 'user-1',
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

function workflowStep(overrides: Partial<WorkflowRunStepRow> = {}): WorkflowRunStepRow {
  return {
    id: 'wf-step-1',
    tenant_id: 'tenant-1',
    workflow_run_id: 'run-1',
    workflow_id: 'workflow-1',
    node_id: 'notify-1',
    node_kind: 'action.notification.create',
    step_order: 1,
    status: 'succeeded',
    attempts: 1,
    started_at: new Date(),
    completed_at: new Date(),
    failed_at: null,
    error_text: null,
    output: { notification_id: 'notification-1' },
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

function makeFakeClient(): PoolClient {
  return {
    query: async () => ({ rows: [] }),
    release: mock.fn(),
  } as unknown as PoolClient;
}

test('invoke rejects an undeclared action_kind with 400 before findGrantForInvocation runs (ACT-01)', async () => {
  const findGrantMock = mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow());

  await assert.rejects(
    actionsService.invoke(ctx(), { action_kind: 'action.unknown.thing', input: {} }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  assert.equal(findGrantMock.mock.calls.length, 0);
});

test('invoke rejects a per-kind schema violation with 400 before findGrantForInvocation runs (ACT-01)', async () => {
  const findGrantMock = mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow());

  await assert.rejects(
    actionsService.invoke(ctx(), { action_kind: 'action.notification.create', input: { title: 123 } }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  assert.equal(findGrantMock.mock.calls.length, 0);
});

test('invoke rejects action.load.assign without a persisted load UUID before grants or invocation side effects', async () => {
  const findGrantMock = mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow());
  const connectMock = mock.method(db, 'connect', async () => makeFakeClient());

  await assert.rejects(
    actionsService.invoke(ctx(), {
      action_kind: 'action.load.assign',
      input: { client_id: 'client-1', load_amount: 3000, load_number: 'LOAD-001' },
    }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );

  await assert.rejects(
    actionsService.invoke(ctx(), {
      action_kind: 'action.load.assign',
      input: { load_id: 'LOAD-001', client_id: 'client-1', load_amount: 3000 },
    }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );

  assert.equal(findGrantMock.mock.calls.length, 0);
  assert.equal(connectMock.mock.calls.length, 0);
});

test('invoke rejects with 403 when no grant exists even with a valid action.invoke capability (ACT-02)', async () => {
  mock.method(actionsRepository, 'findGrantForInvocation', async () => null);

  await assert.rejects(
    actionsService.invoke(ctx(), { action_kind: 'action.notification.create', input: { title: 'Hi' } }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

test('invoke proceeds past the grant check, creates a durable invocation, and audits exactly once when a grant exists (ACT-02, ACT-04)', async () => {
  const findGrantMock = mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow());
  mock.method(db, 'connect', async () => makeFakeClient());
  const handlerMock = mock.method(ACTION_HANDLERS, 'action.notification.create', async () => ({
    notification_id: 'notification-1',
  }));
  mock.method(actionsRepository, 'createOrFindInvocation', async () => ({ invocation: invocationRow(), created: true }));
  mock.method(actionsRepository, 'markRunning', async () => invocationRow({ status: 'running', attempts: 1 }));
  const insertStepMock = mock.method(actionsRepository, 'insertStep', async () => stepRow());
  const markCompleteMock = mock.method(actionsRepository, 'markComplete', async () => invocationRow({ status: 'succeeded' }));
  mock.method(actionsRepository, 'invocationDetail', async () => ({
    invocation: invocationRow({ status: 'succeeded', output_redacted: { notification_id: 'notification-1' } }),
    steps: [stepRow()],
  }));
  const recordEventMock = mock.method(activityLog, 'recordEvent', async () => {});

  const detail = await actionsService.invoke(ctx(), {
    action_kind: 'action.notification.create',
    input: { title: 'Hi' },
  });

  assert.equal(findGrantMock.mock.calls.length, 1);
  assert.deepEqual(findGrantMock.mock.calls[0]!.arguments, ['tenant-1', 'action.notification.create', null]);
  assert.equal(handlerMock.mock.calls.length, 1);
  assert.equal(insertStepMock.mock.calls.length, 1);
  assert.equal(markCompleteMock.mock.calls.length, 1);
  assert.equal(detail.invocation.status, 'succeeded');
  assert.equal(recordEventMock.mock.calls.length, 1);
  const eventArg = recordEventMock.mock.calls[0]!.arguments[0]!;
  assert.equal(eventArg.verb, 'action.invoked');
  assert.equal(eventArg.objectType, 'action_invocation');
});

test('invoke deduplicates a repeated idempotency key without re-running the handler, and audits only the creating call (ACT-03)', async () => {
  mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow());
  mock.method(db, 'connect', async () => makeFakeClient());
  const handlerMock = mock.method(ACTION_HANDLERS, 'action.notification.create', async () => ({
    notification_id: 'notification-1',
  }));
  mock.method(actionsRepository, 'markRunning', async () => invocationRow({ status: 'running', attempts: 1 }));
  mock.method(actionsRepository, 'insertStep', async () => stepRow());
  mock.method(actionsRepository, 'markComplete', async () => invocationRow({ status: 'succeeded' }));
  mock.method(actionsRepository, 'invocationDetail', async () => ({
    invocation: invocationRow({ status: 'succeeded' }),
    steps: [stepRow()],
  }));
  const recordEventMock = mock.method(activityLog, 'recordEvent', async () => {});

  let callCount = 0;
  mock.method(actionsRepository, 'createOrFindInvocation', async () => {
    callCount += 1;
    return callCount === 1
      ? { invocation: invocationRow(), created: true }
      : { invocation: invocationRow({ status: 'succeeded' }), created: false };
  });

  await actionsService.invoke(ctx(), {
    action_kind: 'action.notification.create',
    input: { title: 'Hi' },
    idempotency_key: 'same-key',
  });
  await actionsService.invoke(ctx(), {
    action_kind: 'action.notification.create',
    input: { title: 'Hi' },
    idempotency_key: 'same-key',
  });

  assert.equal(handlerMock.mock.calls.length, 1);
  assert.equal(recordEventMock.mock.calls.length, 1);
});

test('invoke action.workflow.run genuinely delegates to workflowsService.manualRun, not a stub (ACT-03 / Pitfall 5)', async () => {
  mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow({ action_kind: 'action.workflow.run' }));
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(actionsRepository, 'createOrFindInvocation', async () => ({
    invocation: invocationRow({ action_kind: 'action.workflow.run' }),
    created: true,
  }));
  mock.method(actionsRepository, 'markRunning', async () => invocationRow({ action_kind: 'action.workflow.run', status: 'running', attempts: 1 }));
  mock.method(actionsRepository, 'insertStep', async () => stepRow({ action_kind: 'action.workflow.run' }));
  mock.method(actionsRepository, 'markComplete', async () => invocationRow({ action_kind: 'action.workflow.run', status: 'succeeded' }));
  mock.method(actionsRepository, 'invocationDetail', async () => ({
    invocation: invocationRow({ action_kind: 'action.workflow.run', status: 'succeeded' }),
    steps: [stepRow({ action_kind: 'action.workflow.run' })],
  }));
  mock.method(activityLog, 'recordEvent', async () => {});
  const manualRunDetail: WorkflowRunDetail = { run: workflowRun(), steps: [workflowStep()] };
  const manualRunMock = mock.method(workflowsService, 'manualRun', async () => manualRunDetail);

  await actionsService.invoke(ctx(), {
    action_kind: 'action.workflow.run',
    input: { workflow_id: 'workflow-1' },
  });

  assert.equal(manualRunMock.mock.calls.length, 1);
  assert.equal(manualRunMock.mock.calls[0]!.arguments[1], 'workflow-1');
});

test('invoke redacts sensitive fields into both storage and the audit payload, and durably records + audits a not-implemented action kind before surfacing 501 (ACT-04, D-02)', async () => {
  mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow({ action_kind: 'action.record.update' }));
  mock.method(db, 'connect', async () => makeFakeClient());
  let persistedInputRedacted: Record<string, unknown> = {};
  mock.method(
    actionsRepository,
    'createOrFindInvocation',
    async (_client: PoolClient, input: Parameters<typeof actionsRepository.createOrFindInvocation>[1]) => {
      persistedInputRedacted = input.inputRedacted;
      return {
        invocation: invocationRow({ action_kind: 'action.record.update', input_redacted: input.inputRedacted }),
        created: true,
      };
    },
  );
  mock.method(actionsRepository, 'markRunning', async () => invocationRow({ action_kind: 'action.record.update', status: 'running', attempts: 1 }));
  const insertStepMock = mock.method(actionsRepository, 'insertStep', async () => stepRow({ action_kind: 'action.record.update', status: 'failed' }));
  const markCompleteMock = mock.method(actionsRepository, 'markComplete', async () => invocationRow({ action_kind: 'action.record.update', status: 'failed' }));
  mock.method(actionsRepository, 'invocationDetail', async () => ({
    invocation: invocationRow({
      action_kind: 'action.record.update',
      status: 'failed',
      input_redacted: persistedInputRedacted,
    }),
    steps: [stepRow({ action_kind: 'action.record.update', status: 'failed' })],
  }));
  const recordEventMock = mock.method(activityLog, 'recordEvent', async () => {});

  await assert.rejects(
    actionsService.invoke(ctx(), {
      action_kind: 'action.record.update',
      input: { record_id: 'r-1', fields: { api_key: 'sk-live-abc123' } },
    }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 501,
  );

  assert.equal(insertStepMock.mock.calls.length, 1);
  assert.equal(markCompleteMock.mock.calls.length, 1);
  assert.equal(recordEventMock.mock.calls.length, 1);

  const persistedFields = persistedInputRedacted.fields as Record<string, unknown>;
  assert.equal(persistedFields.api_key, '[REDACTED]');

  const eventArg = recordEventMock.mock.calls[0]!.arguments[0]!;
  const auditedPayload = eventArg.payload as { input_redacted: { fields: Record<string, unknown> } };
  assert.equal(auditedPayload.input_redacted.fields.api_key, '[REDACTED]');
});

test('invoke persists and returns stable minimal credit error fields for Quick Assign', async () => {
  const creditError = new AppError(
    403,
    'An overdue invoice blocks assignment',
    'credit_overdue',
    { overdue_count: 2, invoice_id: 'must-not-be-persisted', description: 'private note' },
  );
  const actionKind: ActionKind = 'action.load.assign';
  mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow({ action_kind: actionKind }));
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(actionsRepository, 'createOrFindInvocation', async () => ({
    invocation: invocationRow({ action_kind: actionKind }),
    created: true,
  }));
  mock.method(actionsRepository, 'markRunning', async () => invocationRow({ action_kind: actionKind, status: 'running' }));
  mock.method(ACTION_HANDLERS, 'action.load.assign', async () => { throw creditError; });
  mock.method(actionsRepository, 'insertStep', async () => stepRow({ action_kind: actionKind, status: 'failed' }));
  let completedArgs: unknown[] = [];
  mock.method(actionsRepository, 'markComplete', async (...args: Parameters<typeof actionsRepository.markComplete>) => {
    completedArgs = args;
    return invocationRow({ action_kind: actionKind, status: 'failed' });
  });
  mock.method(actionsRepository, 'invocationDetail', async () => ({
    invocation: invocationRow({
      action_kind: actionKind,
      status: 'failed',
      error_code: 'credit_overdue',
      error_details: { overdue_count: 2 },
    }),
    steps: [stepRow({ action_kind: actionKind, status: 'failed' })],
  }));
  mock.method(activityLog, 'recordEvent', async () => {});

  const detail = await actionsService.invoke(ctx(), {
    action_kind: actionKind,
    input: { load_id: 'f5bbfe3a-788d-4ef8-a16e-d806ebebc293', client_id: 'client-1' },
  });

  assert.equal(completedArgs[4], 'An overdue invoice blocks assignment');
  assert.equal(completedArgs[5], 'credit_overdue');
  assert.deepEqual(completedArgs[6], { overdue_count: 2 });
  assert.equal(detail.invocation.error_code, 'credit_overdue');
  assert.deepEqual(detail.invocation.error_details, { overdue_count: 2 });
  assert.equal(JSON.stringify(detail).includes('must-not-be-persisted'), false);
  assert.equal(JSON.stringify(detail).includes('private note'), false);
});

test('createGrant rejects non-admin callers with 403 (workspace.admin capability)', async () => {
  await assert.rejects(
    actionsService.createGrant(ctx({ roles: ['member'] }), { action_kind: 'action.notification.create' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

test('createGrant derives tenant_id from RequestContext, ignoring any company_id present in the request body (T-35-03)', async () => {
  const createGrantMock = mock.method(
    actionsRepository,
    'createGrant',
    async (input: { tenantId: string; actionKind: ActionKind; grantedBy: string | null }) =>
      grantRow({ tenant_id: input.tenantId, action_kind: input.actionKind, granted_by: input.grantedBy }),
  );

  const result = await actionsService.createGrant(ctx({ roles: ['admin'] }), {
    action_kind: 'action.notification.create',
    company_id: 'attacker-tenant',
  });

  assert.equal(createGrantMock.mock.calls.length, 1);
  assert.equal(createGrantMock.mock.calls[0]!.arguments[0].tenantId, 'tenant-1');
  assert.equal(result.tenant_id, 'tenant-1');
});

test('invoke never calls insertDurableEvent — no event_outbox row is written for an action invocation (locked ACT-03 interpretation)', async () => {
  mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow());
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(ACTION_HANDLERS, 'action.notification.create', async () => ({ notification_id: 'notification-1' }));
  mock.method(actionsRepository, 'createOrFindInvocation', async () => ({ invocation: invocationRow(), created: true }));
  mock.method(actionsRepository, 'markRunning', async () => invocationRow({ status: 'running', attempts: 1 }));
  mock.method(actionsRepository, 'insertStep', async () => stepRow());
  mock.method(actionsRepository, 'markComplete', async () => invocationRow({ status: 'succeeded' }));
  mock.method(actionsRepository, 'invocationDetail', async () => ({
    invocation: invocationRow({ status: 'succeeded' }),
    steps: [stepRow()],
  }));
  mock.method(activityLog, 'recordEvent', async () => {});
  const insertDurableEventMock = mock.method(outbox, 'insertDurableEvent', async () => {
    throw new Error('insertDurableEvent must never be called by actions.service.ts::invoke');
  });

  await actionsService.invoke(ctx(), { action_kind: 'action.notification.create', input: { title: 'Hi' } });

  assert.equal(insertDurableEventMock.mock.calls.length, 0);
});

test("invoke resolves an install-scoped grant for plugin_id vectra.runworkflow, keeping Phase 36's builtin Run Workflow caller working under the per-install check (D-05, PLG-04)", async () => {
  const resolveInstallMock = mock.method(
    actionsRepository,
    'resolvePluginInstallId',
    async () => 'install-1',
  );
  const findGrantMock = mock.method(
    actionsRepository,
    'findGrantForInvocation',
    async () => grantRow({ action_kind: 'action.workflow.run' }),
  );
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(actionsRepository, 'createOrFindInvocation', async () => ({
    invocation: invocationRow({ action_kind: 'action.workflow.run' }),
    created: true,
  }));
  mock.method(actionsRepository, 'markRunning', async () => invocationRow({ action_kind: 'action.workflow.run', status: 'running', attempts: 1 }));
  mock.method(actionsRepository, 'insertStep', async () => stepRow({ action_kind: 'action.workflow.run' }));
  mock.method(actionsRepository, 'markComplete', async () => invocationRow({ action_kind: 'action.workflow.run', status: 'succeeded' }));
  mock.method(actionsRepository, 'invocationDetail', async () => ({
    invocation: invocationRow({ action_kind: 'action.workflow.run', status: 'succeeded' }),
    steps: [stepRow({ action_kind: 'action.workflow.run' })],
  }));
  mock.method(activityLog, 'recordEvent', async () => {});
  const manualRunDetail: WorkflowRunDetail = { run: workflowRun(), steps: [workflowStep()] };
  mock.method(workflowsService, 'manualRun', async () => manualRunDetail);

  const detail = await actionsService.invoke(ctx(), {
    action_kind: 'action.workflow.run',
    input: { workflow_id: 'workflow-1' },
    plugin_id: 'vectra.runworkflow',
  });

  assert.equal(detail.invocation.status, 'succeeded');
  assert.equal(resolveInstallMock.mock.calls.length, 1);
  assert.deepEqual(resolveInstallMock.mock.calls[0]!.arguments, ['tenant-1', 'vectra.runworkflow']);
  assert.equal(findGrantMock.mock.calls.length, 1);
  assert.deepEqual(findGrantMock.mock.calls[0]!.arguments, ['tenant-1', 'action.workflow.run', 'install-1']);
});

test('invoke rejects with 403 before findGrantForInvocation ever runs when plugin_id has no matching plugin_installs row', async () => {
  const resolveInstallMock = mock.method(actionsRepository, 'resolvePluginInstallId', async () => null);
  const findGrantMock = mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow());

  await assert.rejects(
    actionsService.invoke(ctx(), {
      action_kind: 'action.workflow.run',
      input: { workflow_id: 'workflow-1' },
      plugin_id: 'vectra.unknownplugin',
    }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );

  assert.equal(resolveInstallMock.mock.calls.length, 1);
  assert.equal(findGrantMock.mock.calls.length, 0);
});

test('invoke never calls resolvePluginInstallId when plugin_id is omitted, and resolves the legacy plugin_install_id IS NULL grant', async () => {
  const resolveInstallMock = mock.method(actionsRepository, 'resolvePluginInstallId', async () => 'install-1');
  const findGrantMock = mock.method(actionsRepository, 'findGrantForInvocation', async () => grantRow());
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(ACTION_HANDLERS, 'action.notification.create', async () => ({ notification_id: 'notification-1' }));
  mock.method(actionsRepository, 'createOrFindInvocation', async () => ({ invocation: invocationRow(), created: true }));
  mock.method(actionsRepository, 'markRunning', async () => invocationRow({ status: 'running', attempts: 1 }));
  mock.method(actionsRepository, 'insertStep', async () => stepRow());
  mock.method(actionsRepository, 'markComplete', async () => invocationRow({ status: 'succeeded' }));
  mock.method(actionsRepository, 'invocationDetail', async () => ({
    invocation: invocationRow({ status: 'succeeded' }),
    steps: [stepRow()],
  }));
  mock.method(activityLog, 'recordEvent', async () => {});

  const detail = await actionsService.invoke(ctx(), {
    action_kind: 'action.notification.create',
    input: { title: 'Hi' },
  });

  assert.equal(detail.invocation.status, 'succeeded');
  assert.equal(resolveInstallMock.mock.calls.length, 0);
  assert.equal(findGrantMock.mock.calls.length, 1);
  assert.deepEqual(findGrantMock.mock.calls[0]!.arguments, ['tenant-1', 'action.notification.create', null]);
});

test('invoke rejects with 403 when findGrantForInvocation returns null, mirroring the existing no-grant test but against the new install-scoped lookup', async () => {
  mock.method(actionsRepository, 'findGrantForInvocation', async () => null);

  await assert.rejects(
    actionsService.invoke(ctx(), { action_kind: 'action.notification.create', input: { title: 'Hi' } }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});
