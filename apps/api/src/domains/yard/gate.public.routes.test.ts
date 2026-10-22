process.env.JWT_SECRET = 'gate-http-tests-only';

import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import gateRoutes from './gate.public.routes';
import { yardService } from './yard.service';
import { errorHandler } from '../../core/errors/errorHandler';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { anprWebhook, ocrWebhook } from './gate.controller';

afterEach(() => mock.restoreAll());

function appWithInternalGateHarness() {
  const app = express();
  app.use(express.json());
  app.use('/production', gateRoutes);
  // Retained handler-security coverage only; production Yard remains Coming soon.
  app.post('/anpr', asyncHandler(anprWebhook));
  app.post('/ocr', asyncHandler(ocrWebhook));
  app.use(errorHandler);
  return app;
}

test('internal gate authentication errors reach Express error handling and never write yard records', async () => {
  const gateCheckIn = mock.method(yardService, 'gateCheckIn', async () => { throw new Error('must not write'); });
  const app = appWithInternalGateHarness();
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    for (const endpoint of ['anpr', 'ocr']) {
      for (const token of [undefined, 'invalid', jwt.sign({ company_id: 'company-1' }, process.env.JWT_SECRET!, { expiresIn: -1 })]) {
        const res: Awaited<ReturnType<typeof fetch>> = await fetch(`http://127.0.0.1:${address.port}/${endpoint}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Gate-Token': token } : {}) },
          body: JSON.stringify({ plate: 'LJ-TEST', container_number: 'TEST1234567', company_id: 'spoofed-company' }),
          signal: AbortSignal.timeout(2500),
        });
        assert.equal(res.status, 401);
        assert.equal(typeof (await res.json() as { error: unknown }).error, 'string');
      }
    }
    assert.equal(gateCheckIn.mock.callCount(), 0);
    const token = jwt.sign({ company_id: 'trusted-company', gate: 'Gate A' }, process.env.JWT_SECRET!, { expiresIn: 60 });
    for (const endpoint of ['anpr', 'ocr']) {
      const response: Awaited<ReturnType<typeof fetch>> = await fetch(`http://127.0.0.1:${address.port}/production/${endpoint}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Gate-Token': token },
        body: JSON.stringify({ plate: 'LJ-TEST', container_number: 'TEST1234567' }),
      });
      assert.equal(response.status, 503);
      assert.match(String((await response.json() as { error: string }).error), /Coming soon/);
    }
    assert.equal(gateCheckIn.mock.callCount(), 0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('a valid internal gate request takes company identity from the signed token', async () => {
  const gateCheckIn = mock.method(yardService, 'gateCheckIn', async () => ({ asset: { id: 'asset-1' }, assignedSlot: null }));
  const app = appWithInternalGateHarness();
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    const token = jwt.sign({ company_id: 'trusted-company', gate: 'Gate A' }, process.env.JWT_SECRET!, { expiresIn: 60 });
    const res = await fetch(`http://127.0.0.1:${address.port}/anpr`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Gate-Token': token },
      body: JSON.stringify({ plate: 'LJ-TEST', company_id: 'spoofed-company' }), signal: AbortSignal.timeout(2500),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json() as { ok: boolean }).ok, true);
    assert.equal(gateCheckIn.mock.calls[0].arguments[0], 'trusted-company');
    assert.equal(gateCheckIn.mock.calls[0].arguments[1]?.gate, 'Gate A');
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
