import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { comingSoon, blockMarketplaceRemoved } from './product-scope';
import { errorHandler } from '../errors/errorHandler';

test('closed product modules never reach business handlers; active SPOT and AI remain reachable', async () => {
  const app = express();
  let businessWrites = 0;
  const write: express.RequestHandler = (_req, res) => {
    businessWrites += 1;
    res.sendStatus(201);
  };
  app.use('/ltl', comingSoon('LTL matching and shipment consolidation'), write);
  app.use('/yard', comingSoon('Yard and warehouse management'), write);
  app.use('/plugins/marketplace', blockMarketplaceRemoved, write);
  app.post('/plugins/installs/:id/submit', blockMarketplaceRemoved, write);
  app.post('/fleet/spot-quote', (_req, res) => res.sendStatus(200));
  app.post('/plugins/author', (_req, res) => res.sendStatus(200));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    for (const [path, method, status] of [
      ['/ltl/suggestions', 'GET', 503],
      ['/ltl/bundle/apply', 'POST', 503],
      ['/yard/layout', 'GET', 503],
      ['/yard/assets/id', 'PATCH', 503],
      ['/plugins/marketplace/queue', 'GET', 410],
      ['/plugins/marketplace/id/install', 'POST', 410],
      ['/plugins/installs/id/submit', 'POST', 410],
    ] as const) {
      const response = await fetch(`${url}${path}`, { method });
      assert.equal(response.status, status, `${method} ${path}`);
      const body = await response.json() as { error: string };
      assert.match(body.error, status === 503 ? /Coming soon/ : /removed/);
    }
    assert.equal(businessWrites, 0);
    assert.equal((await fetch(`${url}/fleet/spot-quote`, { method: 'POST' })).status, 200);
    assert.equal((await fetch(`${url}/plugins/author`, { method: 'POST' })).status, 200);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
