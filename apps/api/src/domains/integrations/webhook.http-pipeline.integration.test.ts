import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import http from 'node:http';
import { db } from '../../core/db';
import { encryptSecret } from '../../core/crypto/secretBox';
import { app } from '../../server';

// ── Fixture scaffolding ─────────────────────────────────────────────────────
// This suite proves CR-01 is closed at the real Express pipeline level: a
// live http.createServer(app) instance, posted to over the actual network
// stack (not a direct function call to verifySamsaraConnectionSignature, the
// way webhook.connection-secret.integration.test.ts does it). Before the
// Task 1 fix, this exact request would hang forever — the route-local
// captureRawBody listener could never fire once express.json() had already
// consumed the stream.

const companyId = randomUUID();
const webhookSecret = 'cr-01-http-pipeline-secret';
let connectionId: string;

before(async () => {
  await db.query(`INSERT INTO companies (id, name) VALUES ($1, 'CR-01 HTTP Pipeline Test Co')`, [
    companyId,
  ]);

  const { rows } = await db.query(
    `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
     VALUES ($1, 'samsara', 'connected', TRUE, $2)
     RETURNING id`,
    [companyId, encryptSecret(JSON.stringify({ key: 'fake-key', webhook_secret: webhookSecret }))],
  );
  connectionId = rows[0].id;
});

after(async () => {
  await db.query(`DELETE FROM connections WHERE tenant_id = $1`, [companyId]);
  await db.query(`DELETE FROM companies WHERE id = $1`, [companyId]);
});

// Mirrors server.health.test.ts's http.get/response-buffering shape, but
// uses http.request (needed for POST + a body) instead of http.get.
function postSamsaraWebhook(
  port: number,
  path: string,
  body: string,
  signatureHeader?: string,
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          ...(signatureHeader ? { 'X-Samsara-Signature': signatureHeader } : {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ statusCode: res.statusCode ?? 0, body: data }));
      },
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

test(
  'POST /api/v1/integrations/webhooks/samsara/:connectionId over real HTTP: valid signature reaches event-identity validation',
  { timeout: 15_000 },
  async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));

    try {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('expected server to listen on a port');
      }
      const port = address.port;

      const rawBody = JSON.stringify({ eventType: 'test' });
      const signature =
        'sha256=' + crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');

      const { statusCode, body } = await postSamsaraWebhook(
        port,
        `/api/v1/integrations/webhooks/samsara/${connectionId}`,
        rawBody,
        signature,
      );

      assert.equal(statusCode, 401);
      assert.match(body, /Provider event identity is required/);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  },
);

test(
  'POST /api/v1/integrations/webhooks/samsara/:connectionId over real HTTP: forged signature -> 401 (not a hang, not 200)',
  { timeout: 15_000 },
  async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));

    try {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('expected server to listen on a port');
      }
      const port = address.port;

      const rawBody = JSON.stringify({ eventType: 'test' });
      const signature =
        'sha256=' + crypto.createHmac('sha256', 'wrong-secret').update(rawBody).digest('hex');

      const { statusCode } = await postSamsaraWebhook(
        port,
        `/api/v1/integrations/webhooks/samsara/${connectionId}`,
        rawBody,
        signature,
      );

      assert.equal(statusCode, 401);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  },
);

test(
  'POST /api/v1/integrations/webhooks/samsara/:connectionId over real HTTP: missing signature header -> 401',
  { timeout: 15_000 },
  async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));

    try {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('expected server to listen on a port');
      }
      const port = address.port;

      const rawBody = JSON.stringify({ eventType: 'test' });

      const { statusCode } = await postSamsaraWebhook(
        port,
        `/api/v1/integrations/webhooks/samsara/${connectionId}`,
        rawBody,
      );

      assert.equal(statusCode, 401);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  },
);
