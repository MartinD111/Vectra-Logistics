import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { db } from '../db';
import { errorHandler } from '../errors/errorHandler';
import workspacesRoutes from '../../domains/workspaces/workspaces.routes';

const companyAId = randomUUID();
const companyBId = randomUUID();
const tenantAAdminId = randomUUID();
const tenantBAdminId = randomUUID();
const demotedUserId = randomUUID();
const movedUserId = randomUUID();
const deletedUserId = randomUUID();
const userIds = [tenantAAdminId, tenantBAdminId, demotedUserId, movedUserId, deletedUserId];
const workspaceAName = `Tenant A Workspace ${randomUUID()}`;
const workspaceBName = `Tenant B Workspace ${randomUUID()}`;

let workspaceAId: string;
let workspaceBId: string;
let server: Server;
let baseUrl: string;

function oldAdminToken(userId: string, companyId: string): string {
  return jwt.sign(
    { id: userId, role: 'admin', company_id: companyId, is_verified: true },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1 hour' },
  );
}

async function requestWorkspace(
  method: 'GET' | 'PATCH',
  workspaceId: string,
  token: string,
): Promise<{ status: number; body: Record<string, unknown>; raw: string }> {
  const routeSuffix = method === 'PATCH' ? '/branding' : '';
  const response = await fetch(`${baseUrl}/api/v1/workspaces/${workspaceId}${routeSuffix}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(method === 'PATCH' ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(method === 'PATCH' ? { body: JSON.stringify({ name: 'Should not be applied' }) } : {}),
  });
  const raw = await response.text();
  return { status: response.status, body: raw ? JSON.parse(raw) as Record<string, unknown> : {}, raw };
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');

  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'Tenant Session Test A'), ($2, 'Tenant Session Test B')`,
    [companyAId, companyBId],
  );
  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES
       ($1, $6, $7, 'x', 'Tenant', 'A Admin', 'admin', TRUE),
       ($2, $8, $9, 'x', 'Tenant', 'B Admin', 'admin', TRUE),
       ($3, $6, $10, 'x', 'Demoted', 'Member', 'admin', TRUE),
       ($4, $6, $11, 'x', 'Moved', 'Member', 'admin', TRUE),
       ($5, $6, $12, 'x', 'Deleted', 'Member', 'admin', TRUE)`,
    [
      tenantAAdminId, tenantBAdminId, demotedUserId, movedUserId, deletedUserId,
      companyAId, `tenant-a-${tenantAAdminId}@example.test`,
      companyBId, `tenant-b-${tenantBAdminId}@example.test`,
      `demoted-${demotedUserId}@example.test`, `moved-${movedUserId}@example.test`,
      `deleted-${deletedUserId}@example.test`,
    ],
  );
  const { rows: workspaceRows } = await db.query<{ id: string; company_id: string }>(
    `INSERT INTO workspaces (company_id, name, slug)
     VALUES ($1, $3, $5), ($2, $4, $6)
     RETURNING id, company_id`,
    [companyAId, companyBId, workspaceAName, workspaceBName,
      `tenant-a-${randomUUID()}`, `tenant-b-${randomUUID()}`],
  );
  workspaceAId = workspaceRows.find((row) => row.company_id === companyAId)!.id;
  workspaceBId = workspaceRows.find((row) => row.company_id === companyBId)!.id;

  const app = express();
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
  await db.query('DELETE FROM workspaces WHERE company_id = ANY($1::uuid[])', [[companyAId, companyBId]]);
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [[companyAId, companyBId]]);
});

test('HTTP workspace access follows current membership, role, and company for valid old JWTs', async () => {
  const tenantAAdminToken = oldAdminToken(tenantAAdminId, companyAId);
  const ownWorkspace = await requestWorkspace('GET', workspaceAId, tenantAAdminToken);
  assert.equal(ownWorkspace.status, 200);
  assert.equal((ownWorkspace.body.workspace as { id: string }).id, workspaceAId);

  const foreignWorkspace = await requestWorkspace('GET', workspaceBId, tenantAAdminToken);
  assert.equal(foreignWorkspace.status, 403);
  assert.equal(foreignWorkspace.body.workspace, undefined);
  assert.equal(foreignWorkspace.raw.includes(workspaceBName), false);
  assert.equal(foreignWorkspace.raw.includes(workspaceBId), false);

  const demotedToken = oldAdminToken(demotedUserId, companyAId);
  await db.query(`UPDATE users SET role = 'carrier' WHERE id = $1`, [demotedUserId]);
  const demotedAdminMutation = await requestWorkspace('PATCH', workspaceAId, demotedToken);
  assert.equal(demotedAdminMutation.status, 403);
  const { rows: unchangedWorkspace } = await db.query<{ name: string }>(
    'SELECT name FROM workspaces WHERE id = $1', [workspaceAId],
  );
  assert.equal(unchangedWorkspace[0]?.name, workspaceAName);

  const movedToken = oldAdminToken(movedUserId, companyAId);
  await db.query('UPDATE users SET company_id = $2 WHERE id = $1', [movedUserId, companyBId]);
  const oldCompanyWorkspace = await requestWorkspace('GET', workspaceAId, movedToken);
  assert.equal(oldCompanyWorkspace.status, 403);
  assert.equal(oldCompanyWorkspace.body.workspace, undefined);
  const currentCompanyWorkspace = await requestWorkspace('GET', workspaceBId, movedToken);
  assert.equal(currentCompanyWorkspace.status, 200);
  assert.equal((currentCompanyWorkspace.body.workspace as { id: string }).id, workspaceBId);

  const deletedToken = oldAdminToken(deletedUserId, companyAId);
  await db.query('DELETE FROM users WHERE id = $1', [deletedUserId]);
  const deletedMemberRequest = await requestWorkspace('GET', workspaceAId, deletedToken);
  assert.equal(deletedMemberRequest.status, 401);
  assert.equal(deletedMemberRequest.body.workspace, undefined);
});
