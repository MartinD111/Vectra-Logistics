import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { outlookRepository } from './outlook.repository';

// secretBox.getEncryptionKey() requires a 64-char hex ENCRYPTION_KEY at call
// time; upsert() encrypts credentials, so tests need a value present.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

afterEach(() => {
  mock.restoreAll();
});

test('find queries connections scoped by tenant_id and connector_id', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedSql = sql;
    capturedParams = params;
    return { rows: [] };
  });

  await outlookRepository.find('company-1');

  assert.match(capturedSql, /FROM connections/);
  assert.match(capturedSql, /connector_id = \$2/);
  assert.doesNotMatch(capturedSql, /integration_credentials/);
  assert.deepEqual(capturedParams, ['company-1', 'outlook']);
});

test('upsert inserts into connections with an ON CONFLICT (tenant_id, connector_id) clause', async () => {
  let capturedSql = '';
  mock.method(db, 'query', async (sql: string) => {
    capturedSql = sql;
    return { rows: [] };
  });

  await outlookRepository.upsert('company-1', { demo: false, email: 'me@company.com' });

  assert.match(capturedSql, /INSERT INTO connections/);
  assert.match(capturedSql, /ON CONFLICT \(tenant_id, connector_id\)/);
  assert.doesNotMatch(capturedSql, /integration_credentials/);
});

test('disconnect sets credentials_json = NULL, not the legacy empty-object placeholder', async () => {
  let capturedSql = '';
  mock.method(db, 'query', async (sql: string) => {
    capturedSql = sql;
    return { rows: [] };
  });

  await outlookRepository.disconnect('company-1');

  assert.match(capturedSql, /credentials_json = NULL/);
  assert.doesNotMatch(capturedSql, /integration_credentials/);
});
