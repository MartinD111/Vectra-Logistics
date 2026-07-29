import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../core/db';
import { encryptSecret } from '../core/crypto/secretBox';
import { fetchActiveIntegrations, extractApiKey } from './telematics.worker';

// secretBox.getEncryptionKey() requires a 64-char hex ENCRYPTION_KEY at call
// time — set once here so real encryptSecret calls below succeed without
// depending on the developer's local .env.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

afterEach(() => {
  mock.restoreAll();
});

test('fetchActiveIntegrations reads from connections, filtered to samsara/geotab, never api_credentials', async () => {
  let capturedSql = '';
  mock.method(db, 'query', async (sql: string) => {
    capturedSql = sql;
    return { rows: [] };
  });

  await fetchActiveIntegrations();

  assert.match(capturedSql, /FROM connections/);
  assert.match(capturedSql, /connector_id IN \('samsara', 'geotab'\)/);
  assert.doesNotMatch(capturedSql, /api_credentials/);
});

test('extractApiKey reads the legacy { key } shape', () => {
  const envelope = encryptSecret(JSON.stringify({ key: 'legacy-key' }));
  assert.equal(extractApiKey(envelope), 'legacy-key');
});

test('extractApiKey reads the canonical { api_key } shape', () => {
  const envelope = encryptSecret(JSON.stringify({ api_key: 'new-key' }));
  assert.equal(extractApiKey(envelope), 'new-key');
});

test('extractApiKey throws when neither api_key nor key is present', () => {
  const envelope = encryptSecret(JSON.stringify({ nope: 'nothing-useful' }));
  assert.throws(() => extractApiKey(envelope), /No api_key\/key field/);
});
