import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'node:net';
import { errorHandler } from '../../core/errors/errorHandler';
import { db } from '../../core/db';

test('public AI config is company-scoped, authenticated and secret-free; writes remain admin-only', async () => {
  const priorSecret = process.env.JWT_SECRET;
  const priorMode = process.env.DEPLOYMENT_MODE;
  process.env.JWT_SECRET = 'ai-route-regression-test-secret';
  process.env.DEPLOYMENT_MODE = 'cloud';
  // Capability initialization validates deployment mode during module loading.
  const { default: router } = await import('./ai.routes');
  const { aiRepository } = await import('./ai.repository');
  const dispatcherId = '10000000-0000-4000-8000-000000000001';
  const adminId = '10000000-0000-4000-8000-000000000002';
  const noCompanyId = '10000000-0000-4000-8000-000000000003';
  const membership = mock.method(db, 'query', async (sql: string, values: unknown[] = []) => {
    if (sql.includes('FROM users')) {
      const id = values[0];
      if (id === dispatcherId) return { rows: [{ id, role: 'dispatcher', company_id: 'company-a', is_verified: true }] };
      if (id === adminId) return { rows: [{ id, role: 'admin', company_id: 'company-a', is_verified: true }] };
      if (id === noCompanyId) return { rows: [{ id, role: 'dispatcher', company_id: null, is_verified: true }] };
    }
    return { rows: [] };
  });
  const lookup = mock.method(aiRepository, 'findByCompany', async (companyId: string) => ({
    company_id: companyId, provider: 'openai' as const, model: 'configured-model',
    api_key_enc: 'encrypted-secret-must-not-leak', local_endpoint: null,
    local_model: null, updated_at: new Date('2026-10-04T00:00:00Z'),
  }));
  const write = mock.method(aiRepository, 'upsert', async (
    ...args: Parameters<typeof aiRepository.upsert>
  ) => {
    const [companyId, provider, model, apiKeyEnc, localEndpoint, localModel] = args;
    return {
      company_id: companyId, provider, model, api_key_enc: apiKeyEnc ?? null,
      local_endpoint: localEndpoint, local_model: localModel, updated_at: new Date('2026-10-04T00:00:00Z'),
    };
  });
  const app = express();
  app.use(express.json());
  app.use('/ai', router);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/ai/config`;
  const auth = (company_id?: string, role: 'dispatcher' | 'admin' = 'dispatcher') => ({ Authorization: `Bearer ${jwt.sign({
    id: company_id === undefined ? noCompanyId : role === 'admin' ? adminId : dispatcherId, role, company_id,
  }, process.env.JWT_SECRET!)}` });
  try {
    const unauthenticated = await fetch(base);
    assert.equal(unauthenticated.status, 401);
    const noCompany = await fetch(base, { headers: auth() });
    assert.equal(noCompany.status, 403);
    const response = await fetch(base, { headers: auth('company-a') });
    assert.equal(response.status, 200);
    const result = await response.json() as Record<string, unknown>;
    assert.equal(result.hasApiKey, true);
    assert.equal(result.model, 'configured-model');
    assert.deepEqual(Object.keys(result).sort(), ['hasApiKey', 'localEndpoint', 'localModel', 'model', 'provider', 'updatedAt']);
    assert.equal('api_key' in result, false);
    assert.equal('api_key_enc' in result, false);
    assert.equal(JSON.stringify(result).includes('encrypted-secret'), false);
    assert.deepEqual(lookup.mock.calls[0].arguments, ['company-a']);
    const denied = await fetch(base, { method: 'POST', headers: { ...auth('company-a'), 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(denied.status, 403);
    const allowed = await fetch(base, {
      method: 'POST',
      headers: { ...auth('company-a', 'admin'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'local', localEndpoint: 'http://127.0.0.1:11434' }),
    });
    assert.equal(allowed.status, 200);
    assert.deepEqual(write.mock.calls[0].arguments, [
      'company-a', 'local', null, null, 'http://127.0.0.1:11434', null, adminId,
    ]);
    const saved = await allowed.json() as Record<string, unknown>;
    assert.deepEqual(Object.keys(saved).sort(), ['hasApiKey', 'localEndpoint', 'localModel', 'model', 'provider', 'updatedAt']);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    lookup.mock.restore();
    write.mock.restore();
    membership.mock.restore();
    if (priorSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = priorSecret;
    if (priorMode === undefined) delete process.env.DEPLOYMENT_MODE;
    else process.env.DEPLOYMENT_MODE = priorMode;
  }
});
