import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'node:net';
import { db } from '../../core/db';
import { errorHandler } from '../../core/errors/errorHandler';

test('GET /clients denies a membership without record.read before the list handler runs', async () => {
  const priorSecret = process.env.JWT_SECRET;
  const priorMode = process.env.DEPLOYMENT_MODE;
  process.env.JWT_SECRET = 'crm-route-regression-test-secret';
  process.env.DEPLOYMENT_MODE = 'cloud';
  const { default: router } = await import('./crm.routes');
  const { crmRepository } = await import('./crm.repository');
  const userId = '10000000-0000-4000-8000-000000000004';
  const membership = mock.method(db, 'query', async () => ({
    rows: [{ id: userId, role: 'dispatcher', company_id: null, is_verified: true }],
  }));
  const list = mock.method(crmRepository, 'listClients', async () => []);
  const app = express();
  app.use('/crm', router);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/crm/clients`;
  try {
    const token = jwt.sign({ id: userId, company_id: 'forged-company' }, process.env.JWT_SECRET!);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(response.status, 403);
    assert.equal(list.mock.calls.length, 0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    list.mock.restore();
    membership.mock.restore();
    if (priorSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = priorSecret;
    if (priorMode === undefined) delete process.env.DEPLOYMENT_MODE;
    else process.env.DEPLOYMENT_MODE = priorMode;
  }
});
