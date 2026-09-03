import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../core/db';
import { encryptSecret } from '../core/crypto/secretBox';
import { fetchActiveIntegrations, extractApiKey, calculateDistanceKm } from './telematics.worker';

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

test('calculateDistanceKm accurately measures proximity between coordinates', () => {
  // Distance between Ljubljana (46.0569, 14.5058) and nearby point ~150m away
  const d1 = calculateDistanceKm(46.0569, 14.5058, 46.0580, 14.5065);
  assert.ok(d1 < 0.2, `Expected distance < 0.2km, got ${d1}`);

  // Same coordinates -> 0 km
  const dZero = calculateDistanceKm(46.0569, 14.5058, 46.0569, 14.5058);
  assert.equal(dZero, 0);

  // Far distance: Ljubljana to Munich (~320km)
  const dMunich = calculateDistanceKm(46.0569, 14.5058, 48.1351, 11.5820);
  assert.ok(dMunich > 300 && dMunich < 350, `Expected ~320km, got ${dMunich}`);
});

