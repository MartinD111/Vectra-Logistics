import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import crypto from 'crypto';
import { db } from '../../core/db';
import { encryptSecret } from '../../core/crypto/secretBox';
import { verifySamsaraConnectionSignature } from './webhook.service';

// ── Fixture scaffolding ─────────────────────────────────────────────────────
// This suite talks to the real dev Postgres (same `db` pool every repository
// uses) to prove CMIG-02's cross-tenant webhook-secret isolation at the
// database level — a mocked-repository unit test cannot prove company A's
// webhook secret is actually rejected against company B's connection id.
// All rows are scoped to dedicated throwaway company_ids and fully cleaned
// up in `after`.

const companyAId = randomUUID();
const companyBId = randomUUID();
const testCompanyIds = [companyAId, companyBId];

let companyAConnectionId: string;
let companyBConnectionId: string;

before(async () => {
  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'CMIG-02 Test Co A'), ($2, 'CMIG-02 Test Co B')`,
    [companyAId, companyBId],
  );

  const { rows: connARows } = await db.query(
    `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
     VALUES ($1, 'samsara', 'connected', TRUE, $2)
     RETURNING id`,
    [companyAId, encryptSecret(JSON.stringify({ key: 'fake-samsara-key', webhook_secret: 'secret-a' }))],
  );
  companyAConnectionId = connARows[0].id;

  const { rows: connBRows } = await db.query(
    `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
     VALUES ($1, 'samsara', 'connected', TRUE, $2)
     RETURNING id`,
    [companyBId, encryptSecret(JSON.stringify({ key: 'fake-samsara-key', webhook_secret: 'secret-b' }))],
  );
  companyBConnectionId = connBRows[0].id;
});

after(async () => {
  await db.query(`DELETE FROM connections WHERE tenant_id = ANY($1::uuid[])`, [testCompanyIds]);
  await db.query(`DELETE FROM companies WHERE id = ANY($1::uuid[])`, [testCompanyIds]);
});

const rawBody = Buffer.from(JSON.stringify({ eventType: 'test', data: {} }));

test("CMIG-02: company B's secret cannot authenticate company A's connection", async () => {
  const forgedSig = 'sha256=' + crypto.createHmac('sha256', 'secret-b').update(rawBody).digest('hex');

  await assert.rejects(
    () => verifySamsaraConnectionSignature(companyAConnectionId, rawBody, forgedSig),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 401,
  );
});

test("CMIG-02: company A's own secret DOES authenticate its own connection", async () => {
  const validSig = 'sha256=' + crypto.createHmac('sha256', 'secret-a').update(rawBody).digest('hex');

  const tenantId = await verifySamsaraConnectionSignature(companyAConnectionId, rawBody, validSig);
  assert.equal(tenantId, companyAId);
});

test('CMIG-02: unknown connection id returns 404, not 401', async () => {
  await assert.rejects(
    () => verifySamsaraConnectionSignature(randomUUID(), rawBody, 'sha256=anything'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
});
