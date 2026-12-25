import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server as HttpServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { io as connectClient, type Socket as ClientSocket } from 'socket.io-client';
import { db } from '../core/db';
import authRoutes from '../routes/authRoutes';
import { configureSocket } from '../core/realtime/socket';

let httpServer: HttpServer;
let io: SocketServer;
let port: number;
let authUrl: string;
let companyId: string | undefined;
let userId: string | undefined;

const email = `revocation-${randomUUID()}@example.invalid`;
const initialPassword = `Init-${randomUUID()}`;
const nextPassword = `Next-${randomUUID()}`;

function connectSocket(token: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = connectClient(`http://127.0.0.1:${port}`, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
      autoConnect: false,
    });
    client.once('connect', () => resolve(client));
    client.once('connect_error', reject);
    client.connect();
  });
}

function waitForDisconnect(client: ClientSocket, timeoutMs = 5_000): Promise<void> {
  if (!client.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket did not disconnect after revocation')), timeoutMs);
    client.once('disconnect', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function loginWith(password: string): Promise<string> {
  const res = await fetch(`${authUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { token: string };
  assert.ok(body.token);
  return body.token;
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  httpServer = createServer(app);
  io = new SocketServer(httpServer);
  configureSocket(io);

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  assert.ok(address && typeof address !== 'string');
  port = address.port;
  authUrl = `http://127.0.0.1:${port}/api/auth`;

  const signup = await fetch(`${authUrl}/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: initialPassword,
      first_name: 'Revoke',
      last_name: 'Tester',
      role: 'shipper',
      company_name: 'Revocation Validation Corp',
    }),
  });
  assert.equal(signup.status, 201);
  const created = (await signup.json()) as { user: { id: string } };
  userId = created.user.id;
  const { rows } = await db.query<{ company_id: string }>('SELECT company_id FROM users WHERE id = $1', [userId]);
  companyId = rows[0].company_id;
});

after(async () => {
  if (io) await new Promise<void>((resolve) => io.close(() => resolve()));
  if (httpServer) await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  if (userId) {
    await db.query('DELETE FROM revoked_jwt_tokens WHERE user_id = $1', [userId]);
    await db.query('DELETE FROM auth_tokens WHERE user_id = $1', [userId]);
    await db.query('DELETE FROM users WHERE id = $1', [userId]);
  }
  if (companyId) await db.query('DELETE FROM companies WHERE id = $1', [companyId]);
  await db.end();
});

test('POST /api/auth/logout revokes only that session on HTTP and Socket.IO', { timeout: 15_000 }, async () => {
  const tokenA = await loginWith(initialPassword);
  const tokenB = await loginWith(initialPassword);
  const socketA = await connectSocket(tokenA);
  const socketB = await connectSocket(tokenB);

  try {
    const meA = await fetch(`${authUrl}/me`, { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.equal(meA.status, 200);

    const logoutRes = await fetch(`${authUrl}/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(logoutRes.status, 200);

    const meAAfter = await fetch(`${authUrl}/me`, { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.equal(meAAfter.status, 401);

    await waitForDisconnect(socketA);

    // Sibling session B remains active until explicitly revoked or password reset
    const meBAfter = await fetch(`${authUrl}/me`, { headers: { Authorization: `Bearer ${tokenB}` } });
    assert.equal(meBAfter.status, 200);
    assert.equal(socketB.connected, true);

    // Reconnecting socket with revoked tokenA must be rejected
    await assert.rejects(() => connectSocket(tokenA));
  } finally {
    socketA.disconnect();
    socketB.disconnect();
  }
});

test('verify-email and reset-password are single-use atomic and invalidate all prior JWTs and sockets', { timeout: 15_000 }, async () => {
  const verifyRow = await db.query<{ token: string }>(
    `SELECT token FROM auth_tokens WHERE user_id = $1 AND type = 'email_verification'`,
    [userId],
  );
  assert.equal(verifyRow.rows.length, 1);

  const [v1, v2] = await Promise.all([
    fetch(`${authUrl}/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyRow.rows[0].token }),
    }),
    fetch(`${authUrl}/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyRow.rows[0].token }),
    }),
  ]);
  assert.deepEqual([v1.status, v2.status].sort((a, b) => a - b), [200, 400]);

  const tokenBeforeReset = await loginWith(initialPassword);
  const socketBeforeReset = await connectSocket(tokenBeforeReset);

  try {
    const forgot = await fetch(`${authUrl}/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    assert.equal(forgot.status, 200);

    const resetRow = await db.query<{ token: string }>(
      `SELECT token FROM auth_tokens WHERE user_id = $1 AND type = 'password_reset'`,
      [userId],
    );
    assert.equal(resetRow.rows.length, 1);

    const resetRes = await fetch(`${authUrl}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetRow.rows[0].token, newPassword: nextPassword }),
    });
    assert.equal(resetRes.status, 200);

    // Replay of same reset token must fail
    const replayRes = await fetch(`${authUrl}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetRow.rows[0].token, newPassword: nextPassword }),
    });
    assert.equal(replayRes.status, 400);

    // Token minted before resetPassword must immediately be rejected on HTTP and Socket.IO
    const staleMe = await fetch(`${authUrl}/me`, {
      headers: { Authorization: `Bearer ${tokenBeforeReset}` },
    });
    assert.equal(staleMe.status, 401);
    await waitForDisconnect(socketBeforeReset);

    // Old password no longer works; new password issues fresh valid token_version
    const oldLogin = await fetch(`${authUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: initialPassword }),
    });
    assert.equal(oldLogin.status, 401);

    const freshToken = await loginWith(nextPassword);
    const freshMe = await fetch(`${authUrl}/me`, {
      headers: { Authorization: `Bearer ${freshToken}` },
    });
    assert.equal(freshMe.status, 200);
  } finally {
    socketBeforeReset.disconnect();
  }
});
