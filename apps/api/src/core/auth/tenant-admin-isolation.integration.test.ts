import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { db } from '../db';
import { errorHandler } from '../errors/errorHandler';
import companyRoutes from '../../routes/companyRoutes';
import workspaceRoutes from '../../domains/workspace/workspace.routes';
import workspacesRoutes from '../../domains/workspaces/workspaces.routes';
import projectsRoutes from '../../domains/projects/projects.routes';
import crmRoutes from '../../domains/crm/crm.routes';
import teamRoutes from '../../domains/team/team.routes';
import aiRoutes from '../../domains/ai/ai.routes';
import documentsRoutes from '../../domains/documents/documents.routes';

const companyAId = randomUUID();
const companyBId = randomUUID();
const adminAId = randomUUID();
const adminBId = randomUUID();
const workspaceAId = randomUUID();
const workspaceBId = randomUUID();
const projectAId = randomUUID();
const clientAId = randomUUID();
const docAId = randomUUID();
const companyDocAId = randomUUID();

const secretVat = `SI-SECRET-VAT-${randomUUID().slice(0, 8)}`;
const secretReg = `REG-${randomUUID().slice(0, 8)}`;
const secretClientName = `Secret Client ${randomUUID().slice(0, 6)}`;
const secretProjectName = `Secret Project ${randomUUID().slice(0, 6)}`;
const secretWorkspaceName = `Secret Workspace ${randomUUID().slice(0, 6)}`;

let server: Server;
let baseUrl: string;

function tokenFor(userId: string, companyId: string): string {
  return jwt.sign(
    { id: userId, role: 'admin', company_id: companyId, is_verified: true },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1 hour' },
  );
}

async function reqJson(
  method: string,
  path: string,
  token: string,
  body?: unknown,
): Promise<{ status: number; raw: string }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, raw: await response.text() };
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');

  await db.query(
    `INSERT INTO companies (id, name, vat_number, registration_number, status)
     VALUES
       ($1, 'Isolation Tenant A', $3, $4, 'approved'),
       ($2, 'Isolation Tenant B', 'SI-B-VAT', 'REG-B', 'pending')`,
    [companyAId, companyBId, secretVat, secretReg],
  );

  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES
       ($1, $3, $5, 'x', 'Admin', 'A', 'admin', TRUE),
       ($2, $4, $6, 'x', 'Admin', 'B', 'admin', TRUE)`,
    [adminAId, adminBId, companyAId, companyBId,
      `admin-a-${adminAId}@example.test`, `admin-b-${adminBId}@example.test`],
  );

  await db.query(
    `INSERT INTO workspaces (id, company_id, name, slug)
     VALUES ($1, $3, $5, $6), ($2, $4, 'Tenant B WS', $7)`,
    [workspaceAId, workspaceBId, companyAId, companyBId, secretWorkspaceName,
      `iso-ws-a-${randomUUID()}`, `iso-ws-b-${randomUUID()}`],
  );

  await db.query(
    `INSERT INTO projects (id, company_id, name, created_by) VALUES ($1, $2, $3, $4)`,
    [projectAId, companyAId, secretProjectName, adminAId],
  );

  await db.query(
    `INSERT INTO clients (id, company_id, name) VALUES ($1, $2, $3)`,
    [clientAId, companyAId, secretClientName],
  );

  await db.query(
    `INSERT INTO company_documents (id, company_id, document_type, file_url, uploaded_by, status)
     VALUES ($1, $2, 'registration', '/uploads/secret-doc-a.pdf', $3, 'pending')`,
    [companyDocAId, companyAId, adminAId],
  );

  await db.query(
    `INSERT INTO documents (id, company_id, subject, subject_id, document_type, file_url, file_name, uploaded_by)
     VALUES ($1, $2, 'company', $2, 'other', '/uploads/secret-v2-doc-a.pdf', 'secret-v2-doc-a.pdf', $3)`,
    [docAId, companyAId, adminAId],
  );

  await db.query(
    `INSERT INTO company_ai_config (company_id, provider, local_endpoint, local_model, updated_by)
     VALUES ($1, 'local', 'http://127.0.0.1:11434', 'tenant-a-private-model', $2)
     ON CONFLICT (company_id) DO UPDATE SET local_model = EXCLUDED.local_model`,
    [companyAId, adminAId],
  );

  const app = express();
  app.use(express.json());
  app.use('/api/companies', companyRoutes);
  app.use('/api/v1/workspace', workspaceRoutes);
  app.use('/api/v1/workspaces', workspacesRoutes);
  app.use('/api/v1/projects', projectsRoutes);
  app.use('/api/v1/crm', crmRoutes);
  app.use('/api/v1/team', teamRoutes);
  app.use('/api/v1/ai', aiRoutes);
  app.use('/api/v1/documents', documentsRoutes);
  app.use(errorHandler);

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.query('DELETE FROM company_ai_config WHERE company_id = ANY($1::uuid[])', [[companyAId, companyBId]]);
  await db.query('DELETE FROM documents WHERE id = $1', [docAId]);
  await db.query('DELETE FROM company_documents WHERE id = $1', [companyDocAId]);
  await db.query('DELETE FROM clients WHERE id = $1', [clientAId]);
  await db.query('DELETE FROM projects WHERE id = $1', [projectAId]);
  await db.query('DELETE FROM workspaces WHERE company_id = ANY($1::uuid[])', [[companyAId, companyBId]]);
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[adminAId, adminBId]]);
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [[companyAId, companyBId]]);
  await db.end();
});

test('tenant admin A can access own verification/workspace, while tenant admin B is blocked across every tenant-scoped domain', async () => {
  const tokenA = tokenFor(adminAId, companyAId);
  const tokenB = tokenFor(adminBId, companyBId);

  // Own company verification status succeeds for admin A
  const ownLegacyVerify = await reqJson('GET', `/api/companies/${companyAId}/verify`, tokenA);
  assert.equal(ownLegacyVerify.status, 200);
  assert.ok(ownLegacyVerify.raw.includes(secretVat));

  const ownDomainVerify = await reqJson('GET', `/api/v1/workspace/company/${companyAId}/verify`, tokenA);
  assert.equal(ownDomainVerify.status, 200);
  assert.ok(ownDomainVerify.raw.includes(secretVat));

  // Foreign tenant admin B MUST NOT read tenant A verification status on either legacy or domain route
  for (const path of [`/api/companies/${companyAId}/verify`, `/api/v1/workspace/company/${companyAId}/verify`]) {
    const res = await reqJson('GET', path, tokenB);
    assert.equal(res.status, 403, `Expected 403 on ${path}, got ${res.status}`);
    assert.equal(res.raw.includes(secretVat), false);
    assert.equal(res.raw.includes(secretReg), false);
    assert.equal(res.raw.includes('documents'), false);
  }

  // Workspaces read & mutation isolation
  for (const [method, path, body] of [
    ['GET', `/api/v1/workspaces/${workspaceAId}`, undefined],
    ['PATCH', `/api/v1/workspaces/${workspaceAId}/branding`, { name: 'Hijacked' }],
  ] as const) {
    const res = await reqJson(method, path, tokenB, body);
    assert.equal(res.status, 403, `Expected 403 on ${method} ${path}, got ${res.status}`);
    assert.equal(res.raw.includes(secretWorkspaceName), false);
  }

  // Projects isolation (403 or 404 without leaking existence/name)
  const getProjB = await reqJson('GET', `/api/v1/projects/${projectAId}`, tokenB);
  assert.ok([403, 404].includes(getProjB.status), `Expected 403/404, got ${getProjB.status}`);
  assert.equal(getProjB.raw.includes(secretProjectName), false);

  // CRM client isolation
  const getClientB = await reqJson('GET', `/api/v1/crm/clients/${clientAId}`, tokenB);
  assert.ok([403, 404].includes(getClientB.status), `Expected 403/404, got ${getClientB.status}`);
  assert.equal(getClientB.raw.includes(secretClientName), false);

  // Team member & project-member isolation
  const teamStatsB = await reqJson('GET', `/api/v1/team/${adminAId}/stats`, tokenB);
  assert.equal(teamStatsB.status, 404);
  const teamRoleB = await reqJson('PATCH', `/api/v1/team/${adminAId}/role`, tokenB, { role: 'carrier' });
  assert.equal(teamRoleB.status, 404);
  const teamProjB = await reqJson('GET', `/api/v1/team/by-project/${projectAId}`, tokenB);
  assert.equal(teamProjB.status, 403);

  // AI config isolation
  const aiB = await reqJson('GET', '/api/v1/ai/config', tokenB);
  assert.equal(aiB.status, 200);
  assert.equal(aiB.raw.includes('tenant-a-private-model'), false);

  // Documents isolation
  const docsB = await reqJson('GET', '/api/v1/documents', tokenB);
  assert.equal(docsB.status, 200);
  assert.equal(docsB.raw.includes('secret-v2-doc-a.pdf'), false);
  const delDocB = await reqJson('DELETE', `/api/v1/documents/${docAId}`, tokenB);
  assert.equal(delDocB.status, 404);
});
