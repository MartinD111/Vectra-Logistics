import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import connectorsRouter from './connectors.routes';

process.env.ENCRYPTION_KEY = 'a'.repeat(64);
process.env.DEPLOYMENT_MODE = process.env.DEPLOYMENT_MODE || 'cloud';
process.env.JWT_SECRET = 'a'.repeat(32);

test('express route auth placement: GET /callback is 302 redirect (no 401), POST /connections is 401 without auth token', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/connectors', connectorsRouter);

  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;

  try {
    const callbackRes = await fetch(`http://localhost:${port}/api/v1/connectors/callback`, { redirect: 'manual' });
    assert.equal(callbackRes.status, 302, 'GET /callback should return 302 redirect, not 401');
    const location = callbackRes.headers.get('location');
    assert.ok(location?.includes('/integrations?error=gmail'), 'should redirect to integrations error page');

    const postRes = await fetch(`http://localhost:${port}/api/v1/connectors/connections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connector_id: 'gmail' }),
    });
    assert.equal(postRes.status, 401, 'POST /connections without Authorization header should return 401');
  } finally {
    server.close();
  }
});
