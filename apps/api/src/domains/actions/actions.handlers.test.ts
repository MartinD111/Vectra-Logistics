import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_HANDLERS } from './actions.handlers';
import { billingRepository, type ClientRecord } from '../billing/billing.repository';
import { recordsRepository } from '../records/records.repository';
import { AppError } from '../../core/errors/AppError';
import type { RequestContext } from '../../core/auth/request-context';
import { db } from '../../core/db';
import type { PoolClient } from 'pg';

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

function mockClient(overrides: Partial<ClientRecord> = {}): ClientRecord {
  return {
    id: 'client-1',
    company_id: 'company-1',
    name: 'Acme Logistics',
    country: 'DE',
    vat_id: 'DE123456789',
    email: 'billing@acme.com',
    credit_limit: 10000,
    outstanding_balance: 5000,
    default_rate_eur: 1200,
    notes: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

describe('action.load.assign handler & credit risk enforcement', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('succeeds when outstanding_balance + load_amount < credit_limit', async () => {
    mock.method(billingRepository, 'findClient', async () =>
      mockClient({ credit_limit: 10000, outstanding_balance: 5000 })
    );

    const ctx = createMockCtx();
    const result = await ACTION_HANDLERS['action.load.assign'](ctx, {
      client_id: 'client-1',
      load_amount: 3000,
      load_number: 'LOAD-001',
    });

    assert.equal(result.status, 'success');
    assert.equal(result.client_id, 'client-1');
  });

  it('succeeds when outstanding_balance + load_amount == credit_limit exactly (boundary condition)', async () => {
    mock.method(billingRepository, 'findClient', async () =>
      mockClient({ credit_limit: 10000, outstanding_balance: 5000 })
    );

    const ctx = createMockCtx();
    const result = await ACTION_HANDLERS['action.load.assign'](ctx, {
      client_id: 'client-1',
      load_amount: 5000,
      load_number: 'LOAD-002',
    });

    assert.equal(result.status, 'success');
    assert.equal(result.client_id, 'client-1');
  });

  it('fails with 403 AppError when outstanding_balance + load_amount > credit_limit', async () => {
    mock.method(billingRepository, 'findClient', async () =>
      mockClient({ credit_limit: 10000, outstanding_balance: 5000, name: 'Acme Logistics' })
    );

    const ctx = createMockCtx();
    await assert.rejects(
      async () => {
        await ACTION_HANDLERS['action.load.assign'](ctx, {
          client_id: 'client-1',
          load_amount: 5001,
          load_number: 'LOAD-003',
        });
      },
      (err: unknown) => {
        assert(err instanceof AppError);
        assert.equal(err.status, 403);
        assert.match(err.message, /Credit limit exceeded for Acme Logistics/);
        assert.match(err.message, /outstanding €5000\.00 \+ €5001\.00 > limit €10000\.00/);
        return true;
      }
    );
  });

  it('falls back to default_rate_eur when load_amount is missing or zero', async () => {
    mock.method(billingRepository, 'findClient', async () =>
      mockClient({ credit_limit: 5000, outstanding_balance: 4000, default_rate_eur: 1500, name: 'Acme Logistics' })
    );

    const ctx = createMockCtx();
    await assert.rejects(
      async () => {
        await ACTION_HANDLERS['action.load.assign'](ctx, {
          client_id: 'client-1',
          // load_amount missing
        });
      },
      (err: unknown) => {
        assert(err instanceof AppError);
        assert.equal(err.status, 403);
        assert.match(err.message, /outstanding €4000\.00 \+ €1500\.00 > limit €5000\.00/);
        return true;
      }
    );
  });

  it('fails on any positive load amount when client has zero credit_limit', async () => {
    mock.method(billingRepository, 'findClient', async () =>
      mockClient({ credit_limit: 0, outstanding_balance: 0, name: 'Zero Credit Client' })
    );

    const ctx = createMockCtx();
    await assert.rejects(
      async () => {
        await ACTION_HANDLERS['action.load.assign'](ctx, {
          client_id: 'client-1',
          load_amount: 100,
        });
      },
      (err: unknown) => {
        assert(err instanceof AppError);
        assert.equal(err.status, 403);
        assert.match(err.message, /Credit limit exceeded for Zero Credit Client/);
        assert.match(err.message, /outstanding €0\.00 \+ €100\.00 > limit €0\.00/);
        return true;
      }
    );
  });

  it('updates load record in recordsRepository when load_id is passed and credit is approved', async () => {
    mock.method(db, 'connect', async () => ({
      query: async () => ({ rows: [{ id: 'outbox-1' }], rowCount: 1 }),
      release: () => {},
    } as unknown as PoolClient));
    mock.method(billingRepository, 'findClient', async () =>
      mockClient({ credit_limit: 10000, outstanding_balance: 1000, name: 'Solvent Shipper' })
    );

    let updatedLoadId: string | null = null;
    let updatedPayload: Record<string, unknown> | null = null;

    mock.method(recordsRepository, 'findRecord', async (id: string) => {
      return {
        id,
        collection_id: 'col-loads',
        company_id: 'company-1',
        props: {
          load_number: 'LD-999',
          status: 'draft',
          carrier: null,
          driver: null,
        },
        created_at: new Date(),
        updated_at: new Date(),
      };
    });

    mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
      updatedLoadId = id;
      updatedPayload = patch.props;
      return {
        id,
        collection_id: 'col-loads',
        company_id: companyId,
        props: patch.props,
        created_at: new Date(),
        updated_at: new Date(),
      };
    });

    const ctx = createMockCtx();
    const result = await ACTION_HANDLERS['action.load.assign'](ctx, {
      load_id: 'load-rec-123',
      load_number: 'LD-999',
      client_id: 'client-1',
      load_amount: 2500,
      carrier_name: 'Express Line',
      driver_name: 'John Doe',
    });

    assert.equal(result.status, 'success');
    assert.equal(updatedLoadId, 'load-rec-123');
    assert.equal((updatedPayload as any)?.status, 'assigned');
    assert.equal((updatedPayload as any)?.client, 'client-1');
    assert.equal((updatedPayload as any)?.carrier, 'Express Line');
    assert.equal((updatedPayload as any)?.driver, 'John Doe');
    assert.equal((updatedPayload as any)?.agreed_rate, 2500);
  });

  it('does not update load record when credit check fails with 403', async () => {
    mock.method(recordsRepository, 'findRecord', async (id: string) => ({
      id, collection_id: 'col-loads', company_id: 'company-1', props: { status: 'draft' },
      created_at: new Date(), updated_at: new Date(),
    }));
    mock.method(billingRepository, 'findClient', async () =>
      mockClient({ credit_limit: 5000, outstanding_balance: 4900, name: 'Risk Shipper' })
    );

    let updateCalled = false;
    mock.method(recordsRepository, 'updateRecord', async () => {
      updateCalled = true;
    });

    const ctx = createMockCtx();
    await assert.rejects(
      async () => {
        await ACTION_HANDLERS['action.load.assign'](ctx, {
          load_id: 'load-rec-456',
          client_id: 'client-1',
          load_amount: 500,
        });
      },
      (err: unknown) => {
        assert(err instanceof AppError);
        assert.equal(err.status, 403);
        return true;
      }
    );

    assert.equal(updateCalled, false, 'Load record must not be updated if credit check fails');
  });
});
