import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_HANDLERS } from './actions.handlers';
import { ACTION_INPUT_SCHEMAS } from './dto/actions.dto';
import { AppError } from '../../core/errors/AppError';
import type { RequestContext } from '../../core/auth/request-context';
import { dispatchService } from '../fleet/dispatch.service';

const PERSISTED_LOAD_ID = 'f5bbfe3a-788d-4ef8-a16e-d806ebebc293';

function createMockCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    user: {
      id: 'user-123',
      role: 'admin',
      company_id: 'company-1',
      is_verified: true,
    },
    companyId: 'company-1',
    roles: ['admin'],
    workspaceId: 'workspace-1',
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
    ...overrides,
  };
}

describe('action.load.assign handler', () => {
  afterEach(() => mock.restoreAll());

  it('requires a persisted UUID before action invocation side effects', () => {
    const schema = ACTION_INPUT_SCHEMAS['action.load.assign'];

    assert.equal(schema.safeParse({ client_id: 'client-1', load_amount: 3000 }).success, false);
    assert.equal(schema.safeParse({
      load_id: 'LOAD-001', client_id: 'client-1', load_amount: 3000,
    }).success, false);
  });

  it('delegates the selected persisted ID to dispatch and returns success only from that call', async () => {
    const result = {
      event: { payload: { load_id: PERSISTED_LOAD_ID, status: 'assigned' } },
    };
    const assignMock = mock.method(dispatchService, 'assignEquipmentAndDriver', async () => result as never);

    const output = await ACTION_HANDLERS['action.load.assign'](createMockCtx(), {
      load_id: PERSISTED_LOAD_ID,
      load_number: 'LOAD-001',
      client_id: 'client-1',
      load_amount: 3000,
      carrier_name: 'Express Line',
      driver_name: 'Jamie Driver',
    });

    assert.equal(assignMock.mock.calls.length, 1);
    assert.equal(assignMock.mock.calls[0]!.arguments[0], 'company-1');
    assert.equal(assignMock.mock.calls[0]!.arguments[1], PERSISTED_LOAD_ID);
    assert.deepEqual(assignMock.mock.calls[0]!.arguments[2], {
      carrier_name: 'Express Line',
      carrier_email: undefined,
      driver_name: 'Jamie Driver',
      driver_email: undefined,
      tractor_plate: undefined,
      trailer_plate: undefined,
      client_id: 'client-1',
      agreed_rate: 3000,
    });
    assert.equal(assignMock.mock.calls[0]!.arguments[3], 'user-123');
    assert.equal(output.status, 'success');
    assert.equal((output as { payload?: Record<string, unknown> }).payload?.load_id, PERSISTED_LOAD_ID);
  });

  it('does not return a success-shaped result when persisted assignment fails', async () => {
    const blocked = new AppError(
      403,
      'An overdue invoice blocks assignment',
      'credit_overdue',
      { overdue_count: 1 },
    );
    const assignMock = mock.method(dispatchService, 'assignEquipmentAndDriver', async () => {
      throw blocked;
    });

    await assert.rejects(
      ACTION_HANDLERS['action.load.assign'](createMockCtx(), {
        load_id: PERSISTED_LOAD_ID,
        client_id: 'client-1',
        load_amount: 3000,
      }),
      (error: unknown) => error === blocked,
    );
    assert.equal(assignMock.mock.calls.length, 1);
  });
});
