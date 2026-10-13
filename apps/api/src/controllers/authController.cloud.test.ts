process.env.DEPLOYMENT_MODE = 'cloud';
process.env.JWT_SECRET = 'auth-controller-cloud-tests-only';

import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { db } from '../core/db';
import { login, signup } from './authController';
import { KIND_SEED_MODULES } from '../domains/workspaces/workspaces.types';

afterEach(() => mock.restoreAll());

const input = {
  email: 'Owner@example.test', password: 'valid-test-password', first_name: 'A', last_name: 'B',
  role: 'carrier', company_name: 'Example carrier',
};

function response() {
  const result = { status: 200, body: {} as Record<string, unknown> };
  const res = {
    status(value: number) { result.status = value; return res; },
    json(value: Record<string, unknown>) { result.body = value; return res; },
  };
  return { res: res as unknown as Response, result };
}

test('public signup rejects privileged roles and malformed data before opening a database connection', async () => {
  const connect = mock.method(db, 'connect', async () => { throw new Error('must not connect'); });
  for (const body of [
    { ...input, role: 'admin' }, { ...input, role: 'reviewer' }, { ...input, role: null },
    { ...input, password: 'short' }, { ...input, password: 'é'.repeat(37) },
    { ...input, email: 'not-an-email' }, { ...input, company_name: ' ' }, null,
  ]) {
    const { res, result } = response();
    await signup({ body } as Request, res);
    assert.equal(result.status, 400);
  }
  assert.equal(connect.mock.callCount(), 0);
});

test('valid public signup creates the company owner in one transaction and normalizes the email', async () => {
  const queries: { sql: string; params?: unknown[] }[] = [];
  const client = {
    async query(sql: string, params?: unknown[]) {
      queries.push({ sql, params });
      if (sql.includes('INSERT INTO companies')) return { rows: [{ id: '10000000-0000-4000-8000-000000000001' }] };
      if (sql.includes('INSERT INTO users')) return { rows: [{ id: '20000000-0000-4000-8000-000000000001', role: 'admin' }] };
      return { rows: [] };
    },
    release: mock.fn(),
  };
  mock.method(db, 'connect', async () => client);
  mock.method(db, 'query', async () => ({ rows: [] }));
  mock.method(bcrypt, 'hash', async () => 'test-hash');
  const { res, result } = response();
  await signup({ body: { ...input, email: ' Owner@Example.Test ' } } as Request, res);
  assert.equal(result.status, 201);
  assert.deepEqual(queries[0].params, ['owner@example.test']);
  const userInsert = queries.find((entry) => entry.sql.includes('INSERT INTO users'))!;
  assert.equal(userInsert.params?.[4], 'admin');
  assert.equal(userInsert.params?.[6], '10000000-0000-4000-8000-000000000001');
  const workspaceInsert = queries.find((entry) => entry.sql.includes('INSERT INTO workspaces'))!;
  assert.match(workspaceInsert.sql, /kind, enabled_modules/);
  assert.deepEqual(workspaceInsert.params?.at(-1), JSON.stringify(KIND_SEED_MODULES.dispatcher));
  assert.equal(queries.filter((entry) => entry.sql === 'COMMIT').length, 1);
  assert.equal(queries.some((entry) => entry.sql === 'ROLLBACK'), false);
  assert.equal(client.release.mock.callCount(), 1);
});

test('failed signup rolls back, releases its connection and hides database internals', async () => {
  const statements: string[] = [];
  const client = {
    async query(sql: string) {
      statements.push(sql);
      if (sql.includes('INSERT INTO companies')) throw new Error('private connection information');
      return { rows: [] };
    },
    release: mock.fn(),
  };
  mock.method(db, 'connect', async () => client);
  mock.method(console, 'error', () => undefined);
  const { res, result } = response();
  await signup({ body: input } as Request, res);
  assert.equal(result.status, 500);
  assert.deepEqual(result.body, { error: 'Internal server error' });
  assert.equal(statements.at(-1), 'ROLLBACK');
  assert.equal(client.release.mock.callCount(), 1);
});

test('database connection failures yield an HTTP response and duplicate accounts return 409', async () => {
  mock.method(console, 'error', () => undefined);
  mock.method(db, 'connect', async () => { throw new Error('unavailable'); });
  const unavailable = response();
  await signup({ body: input } as Request, unavailable.res);
  assert.equal(unavailable.result.status, 500);
  mock.restoreAll();
  const release = mock.fn();
  mock.method(db, 'connect', async () => ({ query: async () => ({ rows: [{ id: 'existing' }] }), release }));
  const duplicate = response();
  await signup({ body: input } as Request, duplicate.res);
  assert.equal(duplicate.result.status, 409);
  assert.equal(release.mock.callCount(), 1);
});

test('login normalizes email, preserves password and excludes credential fields from the result', async () => {
  let params: unknown[] = [];
  const user = {
    id: '20000000-0000-4000-8000-000000000001', role: 'admin', company_id: null,
    password_hash: 'test-hash', two_factor_secret: 'must-not-leak',
  };
  mock.method(db, 'query', async (_sql: string, values: unknown[]) => { params = values; return { rows: [{ ...user }] }; });
  const compare = mock.method(bcrypt, 'compare', async () => true);
  const { res, result } = response();
  await login({ body: { email: ' Owner@Example.Test ', password: '  password  ' } } as Request, res);
  assert.equal(result.status, 200);
  assert.deepEqual(params, ['owner@example.test']);
  assert.equal(compare.mock.calls[0].arguments[0], '  password  ');
  const returnedUser = result.body.user as Record<string, unknown>;
  assert.equal(returnedUser.password_hash, undefined);
  assert.equal(returnedUser.two_factor_secret, undefined);
  assert.equal(typeof result.body.token, 'string');
});
