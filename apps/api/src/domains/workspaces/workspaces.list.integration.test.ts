import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { db } from '../../core/db';
import { errorHandler } from '../../core/errors/errorHandler';
import workspacesRoutes from './workspaces.routes';
import { KIND_SEED_MODULES } from './workspaces.types';

const companyAId = randomUUID();
const companyBId = randomUUID();
const adminAId = randomUUID();
const adminBId = randomUUID();
const carrierAId = randomUUID();
const userIds = [adminAId, adminBId, carrierAId];
const companyAName = `List Test Alpha ${randomUUID().slice(0, 8)}`;
const companyBName = `List Test Bravo ${randomUUID().slice(0, 8)}`;

let workspaceAId: string;
let workspaceBId: string;
let server: Server;
let baseUrl: string;

function token(userId: string, companyId: string): string {
  return jwt.sign(
    { id: userId, role: 'admin', company_id: companyId, is_verified: true },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1 hour' },
  );
}

async function call(
  method: 'GET' | 'POST',
  bearer: string | null,
  body?: unknown,
): Promise<{ status: number; body: any; raw: string }> {
  const response = await fetch(`${baseUrl}/api/v1/workspaces`, {
    method,
    headers: {
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const raw = await response.text();
  return { status: response.status, body: raw ? JSON.parse(raw) : {}, raw };
}

async function countKind(companyId: string, kind: string): Promise<number> {
  const { rows } = await db.query(`SELECT 1 FROM workspaces WHERE company_id = $1 AND kind = $2`, [companyId, kind]);
  return rows.length;
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');
  await db.query(`INSERT INTO companies (id, name) VALUES ($1, $3), ($2, $4)`,
    [companyAId, companyBId, companyAName, companyBName]);
  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES
       ($1, $4, $5, 'x', 'A', 'Admin', 'admin', TRUE),
       ($2, $6, $7, 'x', 'B', 'Admin', 'admin', TRUE),
       ($3, $4, $8, 'x', 'A', 'Carrier', 'carrier', TRUE)`,
    [adminAId, adminBId, carrierAId, companyAId, `a-${adminAId}@example.test`,
      companyBId, `b-${adminBId}@example.test`, `c-${carrierAId}@example.test`],
  );
  const { rows } = await db.query<{ id: string; company_id: string }>(
    `INSERT INTO workspaces (company_id, name, slug) VALUES ($1, $3, $5), ($2, $4, $6) RETURNING id, company_id`,
    [companyAId, companyBId, `Alpha WS ${randomUUID()}`, `Bravo WS ${randomUUID()}`,
      `list-a-${randomUUID()}`, `list-b-${randomUUID()}`],
  );
  workspaceAId = rows.find((r) => r.company_id === companyAId)!.id;
  workspaceBId = rows.find((r) => r.company_id === companyBId)!.id;

  const app = express();
  app.use(express.json());
  app.use('/api/v1/workspaces', workspacesRoutes);
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  const companies = [companyAId, companyBId];
  await db.query('DELETE FROM activity_events WHERE tenant_id = ANY($1::uuid[])', [companies]).catch(() => undefined);
  await db.query('DELETE FROM workspaces WHERE company_id = ANY($1::uuid[])', [companies]);
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [companies]);
});

test('GET / returns only the caller company workspaces', async () => {
  const res = await call('GET', token(adminAId, companyAId));
  assert.equal(res.status, 200);
  const ids = (res.body.workspaces as { id: string }[]).map((w) => w.id);
  assert.ok(ids.includes(workspaceAId));
  assert.ok(!ids.includes(workspaceBId));
  assert.equal(res.raw.includes(workspaceBId), false);
  assert.equal(res.raw.includes('Bravo WS'), false);
});

test('concurrent POST spedition creates exactly one row; later call returns existing', async () => {
  const t = token(adminAId, companyAId);
  const [r1, r2] = await Promise.all([
    call('POST', t, { kind: 'spedition' }),
    call('POST', t, { kind: 'spedition' }),
  ]);
  assert.ok([r1.status, r2.status].sort().join() === '200,201', `statuses ${r1.status},${r2.status}`);
  assert.equal(r1.body.workspace.id, r2.body.workspace.id);
  assert.equal([r1.body.created, r2.body.created].filter(Boolean).length, 1);
  assert.equal(await countKind(companyAId, 'spedition'), 1);

  const r3 = await call('POST', t, { kind: 'spedition' });
  assert.equal(r3.status, 200);
  assert.equal(r3.body.created, false);
  assert.equal(r3.body.workspace.id, r1.body.workspace.id);

  // Test 7: seeds and slug shape
  const ws = r3.body.workspace;
  assert.deepEqual(ws.enabled_modules, KIND_SEED_MODULES.spedition);
  assert.ok(ws.slug.includes('-spedition-'));
  assert.ok(ws.slug.startsWith(companyAName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')));
});

test('POST delivery returns 400 and inserts nothing', async () => {
  const res = await call('POST', token(adminBId, companyBId), { kind: 'delivery' });
  assert.equal(res.status, 400);
  assert.equal(await countKind(companyBId, 'delivery'), 0);
});

test('POST by non-admin returns 403 and inserts nothing', async () => {
  const res = await call('POST', token(carrierAId, companyAId), { kind: 'spedition' });
  assert.equal(res.status, 403);
  assert.equal(await countKind(companyAId, 'spedition'), 1); // still only the admin-created one
  const resB = await call('POST', token(carrierAId, companyAId), { kind: 'dispatcher' });
  assert.equal(resB.status, 403);
});

test('unknown kind is 400, client slug/name ignored, unauthenticated is 401', async () => {
  const t = token(adminBId, companyBId);
  const bad = await call('POST', t, { kind: 'bogus' });
  assert.equal(bad.status, 400);

  const extras = await call('POST', t, { kind: 'spedition', slug: 'evil-slug', name: 'Evil' });
  assert.ok([200, 201].includes(extras.status));
  assert.notEqual(extras.body.workspace.slug, 'evil-slug');
  assert.notEqual(extras.body.workspace.name, 'Evil');

  const anon = await call('POST', null, { kind: 'spedition' });
  assert.equal(anon.status, 401);
});
