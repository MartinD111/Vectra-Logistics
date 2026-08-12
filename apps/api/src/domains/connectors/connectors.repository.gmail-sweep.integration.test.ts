import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { db } from '../../core/db';
import { connectorsRepository } from './connectors.repository';

const testCompanyId = randomUUID();
let gmailConnId: string;
let testConnId: string;
let outlookConnId: string;

let dbAvailable = false;

before(async () => {
  try {
    await db.query(
      `INSERT INTO companies (id, name) VALUES ($1, 'Gmail Sweep Test Co')`,
      [testCompanyId],
    );
    dbAvailable = true;

    const { rows: gmailRows } = await db.query(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, next_health_check_at)
       VALUES ($1, 'gmail', 'connected', TRUE, NOW() - INTERVAL '1 minute')
       RETURNING id`,
      [testCompanyId],
    );
    gmailConnId = gmailRows[0].id;

    const { rows: testRows } = await db.query(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, next_health_check_at)
       VALUES ($1, 'test-connector', 'connected', TRUE, NOW() - INTERVAL '1 minute')
       RETURNING id`,
      [testCompanyId],
    );
    testConnId = testRows[0].id;

    const { rows: outlookRows } = await db.query(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, next_health_check_at)
       VALUES ($1, 'outlook', 'connected', TRUE, NOW() - INTERVAL '1 minute')
       RETURNING id`,
      [testCompanyId],
    );
    outlookConnId = outlookRows[0].id;
  } catch (err) {
    console.warn('Database unreachable for integration test:', (err as Error).message);
  }
});

after(async () => {
  if (!dbAvailable) return;
  try {
    await db.query(`DELETE FROM connections WHERE tenant_id = $1`, [testCompanyId]);
    await db.query(`DELETE FROM companies WHERE id = $1`, [testCompanyId]);
  } catch {
    // Ignore cleanup error
  }
});

test('claimDueConnectionsForHealthCheck includes gmail and test-connector, excludes outlook', async (t) => {
  if (!dbAvailable) {
    t.skip('Database unavailable');
    return;
  }

  const claimed = await connectorsRepository.claimDueConnectionsForHealthCheck('test-worker', 10);
  const claimedIds = claimed.map((r) => r.id);

  assert.ok(claimedIds.includes(gmailConnId), 'gmail connection should be claimed');
  assert.ok(claimedIds.includes(testConnId), 'test-connector connection should be claimed');
  assert.ok(!claimedIds.includes(outlookConnId), 'outlook connection MUST be excluded from health check claim');
});
