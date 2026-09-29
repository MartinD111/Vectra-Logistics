process.env.JWT_SECRET = 'socket-tenant-tests-only';

import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as connectClient, Socket as ClientSocket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { db } from '../db';
import { configureSocket } from './socket';

const userId = '10000000-0000-4000-8000-000000000001';
const companyId = '20000000-0000-4000-8000-000000000001';
const otherCompany = '20000000-0000-4000-8000-000000000002';
const allowedId = '30000000-0000-4000-8000-000000000001';
const deniedId = '30000000-0000-4000-8000-000000000002';

afterEach(() => mock.restoreAll());

async function setup() {
  const server = createServer();
  const io = new Server(server);
  configureSocket(io);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const clients: ClientSocket[] = [];
  return {
    io,
    client(token?: unknown) {
      const client = connectClient(`http://127.0.0.1:${address.port}`, {
        auth: token === undefined ? {} : { token }, transports: ['websocket'], reconnection: false, autoConnect: false,
      });
      clients.push(client);
      return client;
    },
    async close() {
      clients.forEach((client) => client.disconnect());
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}

function token(expiresIn = 60): string {
  return jwt.sign({ id: userId, role: 'admin', company_id: otherCompany }, process.env.JWT_SECRET!, { expiresIn });
}

function connect(client: ClientSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    client.once('connect', () => resolve());
    client.once('connect_error', reject);
    client.connect();
  });
}

test('socket connections reject anonymous, malformed, expired, gate and deleted-user tokens', async () => {
  mock.method(db, 'query', async () => ({ rows: [] }));
  const fixture = await setup();
  try {
    for (const value of [undefined, {}, 'invalid', token(-1), token(),
      jwt.sign({ company_id: companyId }, process.env.JWT_SECRET!, { expiresIn: 60 }),
      jwt.sign({ id: userId }, process.env.JWT_SECRET!),
    ]) {
      await assert.rejects(connect(fixture.client(value)), /Authentication required|Invalid session/);
    }
  } finally { await fixture.close(); }
});

test('socket rooms use the canonical company and never deliver another company event', async () => {
  const queries: { sql: string; params: unknown[] }[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    queries.push({ sql, params });
    if (sql.startsWith('SELECT id, role')) return { rows: [{ id: userId, role: 'carrier', company_id: companyId }] };
    return { rows: params[0] === allowedId ? [{}] : [] };
  });
  const fixture = await setup();
  try {
    const client = fixture.client(token());
    await connect(client);
    const join = (room: unknown) => client.timeout(1500).emitWithAck('join', room);
    assert.deepEqual(await join(`company:${otherCompany}`), { ok: false });
    assert.deepEqual(await join(`user:${deniedId}`), { ok: false });
    assert.deepEqual(await join(`company:${companyId}`), { ok: true });
    for (const kind of ['shipment', 'capacity', 'chat']) {
      assert.deepEqual(await join(`${kind}:${deniedId}`), { ok: false });
      assert.deepEqual(await join(`${kind}:${allowedId}`), { ok: true });
    }
    assert.deepEqual(await join('shipment:malformed'), { ok: false });
    assert.deepEqual(await join({ company: companyId }), { ok: false });
    assert.ok(queries.filter((entry) => entry.sql.startsWith('SELECT 1')).every((entry) => entry.params[2] === companyId));

    const received: string[] = [];
    client.on('tenant-test', (value: string) => received.push(value));
    const ownMessage = new Promise<void>((resolve) => client.once('tenant-test', () => resolve()));
    fixture.io.to(`company:${otherCompany}`).emit('tenant-test', 'foreign');
    fixture.io.to(`company:${companyId}`).emit('tenant-test', 'own');
    await ownMessage;
    assert.deepEqual(received, ['own']);
  } finally { await fixture.close(); }
});

test('a room authorization failure is denied without terminating a valid connection', async () => {
  mock.method(db, 'query', async (sql: string) => {
    if (sql.startsWith('SELECT id, role')) return { rows: [{ id: userId, role: 'carrier', company_id: companyId }] };
    throw new Error('database unavailable');
  });
  const fixture = await setup();
  try {
    const client = fixture.client(token());
    await connect(client);
    assert.deepEqual(await client.timeout(1500).emitWithAck('join', `chat:${allowedId}`), { ok: false });
    assert.equal(client.connected, true);
  } finally { await fixture.close(); }
});

test('an open socket disconnects when its session expires', { timeout: 5000 }, async () => {
  mock.method(db, 'query', async () => ({ rows: [{ id: userId, role: 'carrier', company_id: companyId }] }));
  const fixture = await setup();
  try {
    const client = fixture.client(token(2));
    await connect(client);
    const reason = await new Promise<string>((resolve) => client.once('disconnect', resolve));
    assert.equal(reason, 'io server disconnect');
  } finally { await fixture.close(); }
});
