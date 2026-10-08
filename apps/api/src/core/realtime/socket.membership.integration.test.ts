import { after, afterEach, before, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import { io as connectClient, type Socket as ClientSocket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { db } from '../db';
import { configureSocket } from './socket';

const companyAId = randomUUID();
const companyBId = randomUUID();
const deletedUserId = randomUUID();
const demotedUserId = randomUUID();
const movedUserId = randomUUID();
const joinUserId = randomUUID();
const userIds = [deletedUserId, demotedUserId, movedUserId, joinUserId];

function oldAdminToken(userId: string): string {
  return jwt.sign(
    { id: userId, role: 'admin', company_id: companyAId },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1 hour' },
  );
}

function connect(client: ClientSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    client.once('connect', () => resolve());
    client.once('connect_error', reject);
    client.connect();
  });
}

function waitForDisconnect(client: ClientSocket, timeoutMs = 5_000): Promise<void> {
  if (!client.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Socket retained stale membership beyond five seconds')), timeoutMs);
    client.once('disconnect', () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');
  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'Socket Membership Test A'), ($2, 'Socket Membership Test B')`,
    [companyAId, companyBId],
  );
  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES
       ($1, $5, $6, 'x', 'Deleted', 'Socket User', 'admin', TRUE),
       ($2, $5, $7, 'x', 'Demoted', 'Socket User', 'admin', TRUE),
       ($3, $5, $8, 'x', 'Moved', 'Socket User', 'admin', TRUE),
       ($4, $5, $9, 'x', 'Join', 'Socket User', 'admin', TRUE)`,
    [deletedUserId, demotedUserId, movedUserId, joinUserId, companyAId,
      `socket-deleted-${deletedUserId}@example.test`, `socket-demoted-${demotedUserId}@example.test`,
      `socket-moved-${movedUserId}@example.test`, `socket-join-${joinUserId}@example.test`],
  );
});

after(async () => {
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [[companyAId, companyBId]]);
});

afterEach(() => mock.restoreAll());

test('open sockets lose private rooms after deletion, demotion, or company move', { timeout: 15_000 }, async () => {
  const httpServer = createServer();
  const io = new Server(httpServer);
  configureSocket(io);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  assert.ok(address && typeof address !== 'string');

  const clients: ClientSocket[] = [];
  const receivedByUser = new Map<string, string[]>();
  const makeClient = (userId: string) => {
    const client = connectClient(`http://127.0.0.1:${address.port}`, {
      auth: { token: oldAdminToken(userId) },
      transports: ['websocket'],
      reconnection: false,
      autoConnect: false,
    });
    clients.push(client);
    const messages: string[] = [];
    receivedByUser.set(userId, messages);
    client.on('tenant-test', (value: string) => messages.push(value));
    return client;
  };

  const deletionClient = makeClient(deletedUserId);
  const demotionClient = makeClient(demotedUserId);
  const moveClient = makeClient(movedUserId);
  const joinClient = makeClient(joinUserId);
  try {
    await Promise.all([deletionClient, demotionClient, moveClient, joinClient].map(connect));

    const baselineReceived = [deletedUserId, demotedUserId, movedUserId, joinUserId].map((userId) =>
      new Promise<void>((resolve) => {
        const listener = (value: string) => {
          if (value === 'baseline') resolve();
        };
        // Use a one-shot listener for a per-client proof that the connection
        // was actually in its company room before membership changed.
        const client = userId === deletedUserId ? deletionClient
          : userId === demotedUserId ? demotionClient
            : userId === movedUserId ? moveClient : joinClient;
        client.once('tenant-test-baseline', listener);
      }),
    );
    io.to(`company:${companyAId}`).emit('tenant-test-baseline', 'baseline');
    await Promise.all(baselineReceived);

    const joinStartedAt = Date.now();
    await db.query('UPDATE users SET company_id = $2 WHERE id = $1', [joinUserId, companyBId]);
    const joinResult = await joinClient.timeout(2_000).emitWithAck('join', `company:${companyBId}`);
    assert.deepEqual(joinResult, { ok: false }, 'a stale socket must not join its new company room');
    await waitForDisconnect(joinClient);
    assert.ok(Date.now() - joinStartedAt < 5_000);

    const deletionStartedAt = Date.now();
    await db.query('DELETE FROM users WHERE id = $1', [deletedUserId]);
    await waitForDisconnect(deletionClient);
    assert.ok(Date.now() - deletionStartedAt < 5_000);
    io.to(`company:${companyAId}`).emit('tenant-test', 'after-delete');
    await delay(50);
    assert.equal(receivedByUser.get(deletedUserId)!.includes('after-delete'), false);

    const demotionStartedAt = Date.now();
    await db.query(`UPDATE users SET role = 'carrier' WHERE id = $1`, [demotedUserId]);
    await waitForDisconnect(demotionClient);
    assert.ok(Date.now() - demotionStartedAt < 5_000);
    io.to(`company:${companyAId}`).emit('tenant-test', 'after-demotion');
    await delay(50);
    assert.equal(receivedByUser.get(demotedUserId)!.includes('after-demotion'), false);

    const moveStartedAt = Date.now();
    await db.query('UPDATE users SET company_id = $2 WHERE id = $1', [movedUserId, companyBId]);
    await waitForDisconnect(moveClient);
    assert.ok(Date.now() - moveStartedAt < 5_000);
    io.to(`company:${companyAId}`).emit('tenant-test', 'after-move-old-company');
    io.to(`company:${companyBId}`).emit('tenant-test', 'after-move-new-company');
    await delay(50);
    assert.equal(receivedByUser.get(movedUserId)!.includes('after-move-old-company'), false);
    assert.equal(receivedByUser.get(movedUserId)!.includes('after-move-new-company'), false);
  } finally {
    clients.forEach((client) => client.disconnect());
    await new Promise<void>((resolve) => io.close(() => resolve()));
  }
});

test('a failed current-membership lookup denies a room join and disconnects the active socket', async () => {
  let membershipReads = 0;
  mock.method(db, 'query', async (sql: string) => {
    if (sql.startsWith('SELECT id, role, company_id')) {
      membershipReads += 1;
      if (membershipReads === 1) {
        return { rows: [{ id: joinUserId, role: 'admin', company_id: companyAId }] };
      }
      throw new Error('database unavailable');
    }
    return { rows: [] };
  });

  const httpServer = createServer();
  const io = new Server(httpServer);
  configureSocket(io);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  assert.ok(address && typeof address !== 'string');
  const client = connectClient(`http://127.0.0.1:${address.port}`, {
    auth: { token: oldAdminToken(joinUserId) },
    transports: ['websocket'],
    reconnection: false,
    autoConnect: false,
  });
  try {
    await connect(client);
    const disconnected = new Promise<void>((resolve) => client.once('disconnect', () => resolve()));
    const result = await client.timeout(1_500).emitWithAck('join', `company:${companyAId}`);
    assert.deepEqual(result, { ok: false });
    await disconnected;
  } finally {
    client.disconnect();
    await new Promise<void>((resolve) => io.close(() => resolve()));
  }
});
