import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { db } from '../../core/db';
import { errorHandler } from '../../core/errors/errorHandler';
import billingRoutes from './billing.routes';
import crmRoutes from '../crm/crm.routes';
import tenderingRoutes from '../tendering/tendering.routes';
import { invoicingService } from './invoicing.service';

const companyId = randomUUID();
const adminId = randomUUID();
const financeId = randomUUID();
const dispatcherId = randomUUID();
const viewerId = randomUUID();
const clientId = randomUUID();
const podIds = Array.from({ length: 5 }, () => randomUUID());

let server: Server;
let baseUrl: string;

function tokenFor(userId: string, role: string): string {
  return jwt.sign(
    { id: userId, role, company_id: companyId, is_verified: true },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1 hour' },
  );
}

async function reqJson(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : {} };
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test');
  await db.query(`INSERT INTO companies (id, name, country) VALUES ($1, 'Val1 Roles & Billing Corp', 'SI')`, [companyId]);
  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES
       ($1, $5, $6, 'x', 'Role', 'Admin', 'admin', TRUE),
       ($2, $5, $7, 'x', 'Role', 'Finance', 'finance', TRUE),
       ($3, $5, $8, 'x', 'Role', 'Dispatcher', 'dispatcher', TRUE),
       ($4, $5, $9, 'x', 'Role', 'Viewer', 'viewer', TRUE)`,
    [
      adminId, financeId, dispatcherId, viewerId, companyId,
      `admin-${adminId}@val1.invalid`, `fin-${financeId}@val1.invalid`,
      `disp-${dispatcherId}@val1.invalid`, `view-${viewerId}@val1.invalid`,
    ],
  );
  await db.query(
    `INSERT INTO clients (id, company_id, name, country, credit_limit, outstanding_balance)
     VALUES ($1, $2, 'Val1 Test Client', 'DE', 5000, 0)`,
    [clientId, companyId],
  );
  for (let i = 0; i < podIds.length; i++) {
    await db.query(
      `INSERT INTO pod_requests (id, company_id, token, label, client_id, agreed_rate_eur, expires_at)
       VALUES ($1, $2, $3, $4, $5, 250, NOW() + INTERVAL '7 days')`,
      [podIds[i], companyId, `pod-tok-${podIds[i]}`, `POD-${i + 1}`, clientId],
    );
  }

  const app = express();
  app.use(express.json());
  app.use('/api/v1/billing', billingRoutes);
  app.use('/api/v1/crm', crmRoutes);
  app.use('/api/v1/tendering', tenderingRoutes);
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.query('DELETE FROM invoices WHERE company_id = $1', [companyId]);
  await db.query('DELETE FROM invoice_number_counters WHERE company_id = $1', [companyId]);
  await db.query('DELETE FROM pod_requests WHERE company_id = $1', [companyId]);
  await db.query('DELETE FROM clients WHERE company_id = $1', [companyId]);
  await db.query('DELETE FROM users WHERE company_id = $1', [companyId]);
  await db.query('DELETE FROM companies WHERE id = $1', [companyId]);
  await db.end();
});

test('concurrent autoDraftInvoice assigns unique sequential numbers and retries are idempotent per POD', async () => {
  const drafted = await Promise.all(
    podIds.map((podRequestId, idx) =>
      invoicingService.autoDraftInvoice({
        companyId,
        clientId,
        podRequestId,
        label: `Load #${idx + 1}`,
        agreedRateEur: 250,
        podUrl: `/uploads/pod-${idx + 1}.jpg`,
      }),
    ),
  );
  for (const inv of drafted) assert.ok(inv, 'Every concurrent POD draft must succeed without collision');
  const numbers = drafted.map((i) => i!.number).sort();
  assert.equal(new Set(numbers).size, 5);
  const year = new Date().getFullYear();
  assert.deepEqual(numbers, [
    `INV-${year}-0001`,
    `INV-${year}-0002`,
    `INV-${year}-0003`,
    `INV-${year}-0004`,
    `INV-${year}-0005`,
  ]);

  // Replay for the same POD request returns the existing draft idempotently
  const replay = await invoicingService.autoDraftInvoice({
    companyId,
    clientId,
    podRequestId: podIds[0],
    label: 'Load #1 replay',
    agreedRateEur: 250,
    podUrl: '/uploads/pod-1.jpg',
  });
  assert.equal(replay?.id, drafted[0]!.id);
  assert.equal(replay?.number, drafted[0]!.number);
});

test('BE-03 business roles gate credit limits, invoice approval/payment, and tendering mutations while approve/pay remain atomic', async () => {
  const financeToken = tokenFor(financeId, 'finance');
  const dispatcherToken = tokenFor(dispatcherId, 'dispatcher');
  const viewerToken = tokenFor(viewerId, 'viewer');

  // Viewer can read, but cannot write clients, approve invoices, or touch tendering
  assert.equal((await reqJson('GET', '/api/v1/billing/clients', viewerToken)).status, 200);
  assert.equal((await reqJson('PATCH', `/api/v1/billing/clients/${clientId}`, viewerToken, { notes: 'no' })).status, 403);
  assert.equal((await reqJson('POST', `/api/v1/tendering/loads/${randomUUID()}/margin-approve`, viewerToken, {})).status, 403);

  // Dispatcher can update non-credit fields, but cannot raise credit_limit on Billing or CRM
  assert.equal((await reqJson('PATCH', `/api/v1/crm/clients/${clientId}`, dispatcherToken, { notes: 'Dispatcher note' })).status, 200);
  assert.equal((await reqJson('PATCH', `/api/v1/crm/clients/${clientId}`, dispatcherToken, { credit_limit: 999999 })).status, 403);
  assert.equal((await reqJson('PATCH', `/api/v1/billing/clients/${clientId}`, dispatcherToken, { credit_limit: 999999 })).status, 403);

  // Finance can update credit_limit
  const finCredit = await reqJson('PATCH', `/api/v1/billing/clients/${clientId}`, financeToken, { credit_limit: 12000 });
  assert.equal(finCredit.status, 200);
  assert.equal(finCredit.body.client.credit_limit, 12000);

  // Pick one drafted invoice
  const { rows: [draftInv] } = await db.query<{ id: string; amount_total: string }>(
    `SELECT id, amount_total FROM invoices WHERE company_id = $1 AND status = 'draft' LIMIT 1`,
    [companyId],
  );
  assert.ok(draftInv);
  const amount = Number(draftInv.amount_total);

  // Dispatcher cannot approve or pay invoices
  assert.equal((await reqJson('POST', `/api/v1/billing/invoices/${draftInv.id}/approve`, dispatcherToken)).status, 403);
  assert.equal((await reqJson('POST', `/api/v1/billing/invoices/${draftInv.id}/pay`, dispatcherToken)).status, 403);

  // Finance approves atomically -> balance increments once; duplicate approve returns 409
  const approved = await reqJson('POST', `/api/v1/billing/invoices/${draftInv.id}/approve`, financeToken);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.invoice.status, 'approved');
  const dupApprove = await reqJson('POST', `/api/v1/billing/invoices/${draftInv.id}/approve`, financeToken);
  assert.equal(dupApprove.status, 409);

  const { rows: [balAfterApprove] } = await db.query<{ outstanding_balance: string }>(
    `SELECT outstanding_balance FROM clients WHERE id = $1`,
    [clientId],
  );
  assert.equal(Number(balAfterApprove.outstanding_balance), amount);

  // Finance marks paid atomically -> balance returns to 0; duplicate pay returns 409
  const paid = await reqJson('POST', `/api/v1/billing/invoices/${draftInv.id}/pay`, financeToken);
  assert.equal(paid.status, 200);
  assert.equal(paid.body.invoice.status, 'paid');
  const dupPay = await reqJson('POST', `/api/v1/billing/invoices/${draftInv.id}/pay`, financeToken);
  assert.equal(dupPay.status, 409);

  const { rows: [balAfterPay] } = await db.query<{ outstanding_balance: string }>(
    `SELECT outstanding_balance FROM clients WHERE id = $1`,
    [clientId],
  );
  assert.equal(Number(balAfterPay.outstanding_balance), 0);
});
