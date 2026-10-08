process.env.JWT_SECRET = 'chat-tenant-tests-only';
process.env.DEPLOYMENT_MODE = 'cloud';

import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import chatRoutes from './chat.routes';
import { chatRepository } from './chat.repository';
import { db } from '../../core/db';
import { errorHandler } from '../../core/errors/errorHandler';

const userId = '10000000-0000-4000-8000-000000000001';
const companyId = '20000000-0000-4000-8000-000000000001';
const shipmentId = '30000000-0000-4000-8000-000000000001';
const threadId = '40000000-0000-4000-8000-000000000001';

afterEach(() => mock.restoreAll());

async function setup() {
  const app = express();
  app.use(express.json(), chatRoutes, errorHandler);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const token = jwt.sign({ id: userId, role: 'carrier', company_id: companyId }, process.env.JWT_SECRET!, { expiresIn: 60 });
  return {
    async request(path: string, method = 'POST', body: unknown = {}) {
      const res = await fetch(`http://127.0.0.1:${address.port}${path}`, {
        method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        ...(method === 'GET' ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(2500),
      });
      const result = await res.json();
      return { status: res.status, result };
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function authenticatedMembership() {
  return { id: userId, role: 'carrier', company_id: companyId, is_verified: true };
}

test('a foreign shipment cannot be used to create or join a chat thread', async () => {
  mock.method(db, 'query', async (sql: string) => ({
    rows: sql.includes('FROM users') ? [authenticatedMembership()] : [],
  }));
  const find = mock.method(chatRepository, 'findThreadByShipment', async () => null);
  const create = mock.method(chatRepository, 'createThreadForShipment', async () => { throw new Error('must not create'); });
  const add = mock.method(chatRepository, 'addParticipant', async () => undefined);
  const fixture = await setup();
  try {
    assert.equal((await fixture.request(`/threads/by-shipment/${shipmentId}`)).status, 403);
    assert.equal(find.mock.callCount(), 0);
    assert.equal(create.mock.callCount(), 0);
    assert.equal(add.mock.callCount(), 0);
  } finally { await fixture.close(); }
});

test('a previously self-enrolled user cannot read or write a foreign thread', async () => {
  mock.method(db, 'query', async (sql: string) => ({
    rows: sql.includes('FROM users') ? [authenticatedMembership()] : [],
  }));
  mock.method(chatRepository, 'isParticipant', async () => true);
  const list = mock.method(chatRepository, 'listMessages', async () => []);
  const write = mock.method(chatRepository, 'insertMessage', async () => { throw new Error('must not write'); });
  const fixture = await setup();
  try {
    assert.equal((await fixture.request(`/threads/${threadId}/messages`, 'GET')).status, 403);
    assert.equal((await fixture.request(`/threads/${threadId}/messages`, 'POST', { body: 'forbidden' })).status, 403);
    assert.equal(list.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  } finally { await fixture.close(); }
});

test('an authorized shipment user can join the existing thread and read its messages', async () => {
  const params: unknown[][] = [];
  mock.method(db, 'query', async (sql: string, values: unknown[] = []) => {
    if (sql.includes('FROM users')) return { rows: [authenticatedMembership()] };
    params.push(values);
    return { rows: [{}] };
  });
  mock.method(chatRepository, 'findThreadByShipment', async () => ({ id: threadId, shipment_id: shipmentId }));
  const add = mock.method(chatRepository, 'addParticipant', async () => undefined);
  mock.method(chatRepository, 'listMessages', async () => [{ id: 'message-1', body: 'Private dispatch note' }]);
  const fixture = await setup();
  try {
    const joined = await fixture.request(`/threads/by-shipment/${shipmentId}`);
    assert.equal(joined.status, 200);
    assert.deepEqual(joined.result, { thread_id: threadId });
    assert.deepEqual(add.mock.calls[0].arguments, [threadId, userId]);
    const messages = await fixture.request(`/threads/${threadId}/messages`, 'GET');
    assert.equal(messages.status, 200);
    assert.deepEqual(messages.result, [{ id: 'message-1', body: 'Private dispatch note' }]);
    assert.deepEqual(params, [[shipmentId, userId, companyId], [threadId, userId, companyId]]);
  } finally { await fixture.close(); }
});
