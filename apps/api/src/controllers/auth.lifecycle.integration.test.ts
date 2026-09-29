import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import { db } from '../core/db';
import authRoutes from '../routes/authRoutes';

let server: Server;
let url: string;
let companyId: string | undefined;
let userId: string | undefined;
const email = `validation-${randomUUID()}@example.invalid`;
const password = `Test-${randomUUID()}`;

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'This test requires the isolated test database');
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  url = `http://127.0.0.1:${address.port}/api/auth`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  if (userId) await db.query('DELETE FROM users WHERE id = $1', [userId]);
  if (companyId) await db.query('DELETE FROM companies WHERE id = $1', [companyId]);
  await db.end();
});

test('fresh registration, normalized login and authenticated identity work against the migrated database', async () => {
  const signup = await fetch(`${url}/signup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, first_name: 'Validation', last_name: 'User', role: 'shipper', company_name: 'Disposable Validation Company' }),
  });
  const created = await signup.json() as { user: { id: string; company_id: string }; error?: string };
  assert.equal(signup.status, 201, created.error);
  userId = created.user.id;
  const user = await db.query('SELECT company_id FROM users WHERE id = $1', [userId]);
  companyId = user.rows[0].company_id;
  assert.ok(companyId);
  const workspace = await db.query('SELECT id FROM workspaces WHERE company_id = $1', [companyId]);
  assert.equal(workspace.rows.length, 1);
  const login = await fetch(`${url}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ` ${email.toUpperCase()} `, password }),
  });
  assert.equal(login.status, 200);
  const session = await login.json() as { token: string; user: Record<string, unknown> };
  assert.ok(session.token);
  assert.equal(session.user.password_hash, undefined);
  assert.equal(session.user.two_factor_secret, undefined);
  const identity = await fetch(`${url}/me`, { headers: { Authorization: `Bearer ${session.token}` } });
  assert.equal(identity.status, 200);
  const me = await identity.json() as { user: { id: string; company_id: string } };
  assert.equal(me.user.id, userId);
  assert.equal(me.user.company_id, companyId);
  const wrongPassword = await fetch(`${url}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'wrong-password' }),
  });
  assert.equal(wrongPassword.status, 401);
  const anonymous = await fetch(`${url}/me`);
  assert.equal(anonymous.status, 401);
});
