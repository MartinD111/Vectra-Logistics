import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { errorHandler } from '../../core/errors/errorHandler';
import actionsRoutes from '../actions/actions.routes';
import fleetRoutes from '../fleet/fleet.routes';
import ltlRoutes from '../ltl/ltl.routes';
import { ltlService } from '../ltl/ltl.service';
import recordsRoutes from '../records/records.routes';
import billingRoutes from './billing.routes';
import { invoicingService } from './invoicing.service';

const companyAId = randomUUID();
const companyBId = randomUUID();
const adminUserId = randomUUID();
const dispatcherUserId = randomUUID();
const userIds = [adminUserId, dispatcherUserId];
const companyIds = [companyAId, companyBId];
const invoiceIds: string[] = [];
const clientIds: string[] = [];

let server: Server;
let baseUrl: string;

function token(userId: string, companyId: string): string {
  return jwt.sign(
    { id: userId, role: 'admin', company_id: companyId, is_verified: true },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1 hour' },
  );
}

async function postWaiver(
  invoiceId: string,
  bearer: string,
  body: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}/api/v1/billing/invoices/${invoiceId}/waive`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const raw = await response.text();
  return { status: response.status, body: raw ? JSON.parse(raw) as Record<string, unknown> : {} };
}

async function postAction(
  bearer: string,
  input: Record<string, unknown>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}/api/v1/actions/invoke`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action_kind: 'action.load.assign',
      input,
      idempotency_key: randomUUID(),
    }),
  });
  const raw = await response.text();
  return { status: response.status, body: raw ? JSON.parse(raw) as Record<string, unknown> : {} };
}

async function requestApi(
  bearer: string,
  path: string,
  method: 'POST' | 'PATCH',
  body: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const raw = await response.text();
  return { status: response.status, body: raw ? JSON.parse(raw) as Record<string, unknown> : {} };
}

async function makeClient(
  companyId: string,
  balance = 0,
  creditLimit = 10000,
): Promise<string> {
  const id = randomUUID();
  clientIds.push(id);
  await db.query(
    `INSERT INTO clients (id, company_id, name, country, credit_limit, outstanding_balance)
     VALUES ($1, $2, 'Credit Policy Client', 'SI', $3, $4)`,
    [id, companyId, creditLimit, balance],
  );
  return id;
}

async function makeInvoice(
  companyId: string,
  clientId: string,
  status: string,
  dueAt: string | null,
  total: number,
): Promise<string> {
  const id = randomUUID();
  invoiceIds.push(id);
  await db.query(
    `INSERT INTO invoices
       (id, company_id, client_id, number, description, amount_net, vat_treatment,
        vat_rate, vat_amount, amount_total, status, due_at)
     VALUES ($1, $2, $3, $4, 'test invoice', $5, 'standard', 0, 0, $5, $6, $7)`,
    [id, companyId, clientId, `TEST-${id.slice(0, 8)}`, total, status, dueAt],
  );
  return id;
}

const collectionIds = new Map<string, string>();

async function getCollectionId(companyId: string, name: string): Promise<string> {
  const key = `${companyId}:${name.toLowerCase()}`;
  let collectionId = collectionIds.get(key);
  if (!collectionId) {
    collectionId = randomUUID();
    collectionIds.set(key, collectionId);
    const schema = name.toLowerCase() === 'loads'
      ? [
        { id: 'status', name: 'Status', type: 'text' },
        { id: 'load_number', name: 'Load Number', type: 'text' },
        { id: 'client', name: 'Client', type: 'relation' },
        { id: 'agreed_rate', name: 'Agreed Rate', type: 'number' },
        { id: 'carrier', name: 'Carrier', type: 'text' },
      ]
      : [];
    await db.query(
      `INSERT INTO data_collections (id, company_id, name, schema, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [collectionId, companyId, name, JSON.stringify(schema), companyId === companyAId ? adminUserId : null],
    );
  }
  return collectionId;
}

async function makeLoad(
  companyId: string,
  clientId: string,
  loadNumber: string,
  status = 'draft',
): Promise<string> {
  const collectionId = await getCollectionId(companyId, 'Loads');
  const loadId = randomUUID();
  await db.query(
    `INSERT INTO collection_records (id, company_id, collection_id, props, created_by)
     VALUES ($1, $2, $3, $4, $5)`,
    [loadId, companyId, collectionId, JSON.stringify({
      load_number: loadNumber,
      status,
      client: clientId,
      agreed_rate: 100,
      carrier: null,
      driver: null,
    }), companyId === companyAId ? adminUserId : null],
  );
  return loadId;
}

async function makeShipment(companyId: string, clientId: string): Promise<string> {
  const collectionId = await getCollectionId(companyId, 'Shipments');
  const shipmentId = randomUUID();
  await db.query(
    `INSERT INTO collection_records (id, company_id, collection_id, props, created_by)
     VALUES ($1, $2, $3, $4, $5)`,
    [shipmentId, companyId, collectionId, JSON.stringify({
      status: 'draft',
      client: clientId,
      agreed_rate: 100,
      origin: 'Pickup',
      destination: 'Delivery',
      weight: 100,
      pallets: 1,
    }), companyId === companyAId ? adminUserId : null],
  );
  return shipmentId;
}

async function assertCreditError(
  clientId: string,
  companyId: string,
  amount: number,
  code: string,
  details: Record<string, unknown>,
): Promise<void> {
  await assert.rejects(
    invoicingService.assertCreditOk(clientId, companyId, amount),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.status, 403);
      assert.equal(error.code, code);
      assert.deepEqual(error.details, details);
      assert.equal(error.message.includes('invoice id'), false);
      return true;
    },
  );
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test',
    'Requires the isolated vectra_test database');
  assert.ok(process.env.JWT_SECRET, 'Requires the test-only JWT secret');
  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'Credit Policy Tenant A'), ($2, 'Credit Policy Tenant B')`,
    [companyAId, companyBId],
  );
  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES ($1, $3, $4, 'x', 'Credit', 'Admin', 'admin', TRUE),
            ($2, $3, $5, 'x', 'Credit', 'Dispatcher', 'carrier', TRUE)`,
    [adminUserId, dispatcherUserId, companyAId,
      `credit-admin-${adminUserId}@example.test`, `credit-dispatch-${dispatcherUserId}@example.test`],
  );

  const app = express();
  app.use(express.json());
  app.use('/api/v1/actions', actionsRoutes);
  app.use('/api/v1/billing', billingRoutes);
  app.use('/api/v1/fleet', fleetRoutes);
  app.use('/api/v1/ltl', ltlRoutes);
  app.use('/api/v1/records', recordsRoutes);
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.query('DELETE FROM event_outbox WHERE tenant_id = ANY($1::uuid[])', [companyIds]);
  await db.query('DELETE FROM activity_events WHERE tenant_id = ANY($1::uuid[])', [companyIds]);
  await db.query('DELETE FROM invoices WHERE id = ANY($1::uuid[])', [invoiceIds]);
  await db.query('DELETE FROM clients WHERE id = ANY($1::uuid[])', [clientIds]);
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [companyIds]);
});

test('approved and disputed unpaid invoices overdue by any amount both block with minimal stable facts', async () => {
  const clientId = await makeClient(companyAId);
  await makeInvoice(companyAId, clientId, 'approved', '2000-01-01', 0.01);
  await makeInvoice(companyAId, clientId, 'disputed', '2000-01-02', 0.01);

  await assertCreditError(clientId, companyAId, 0, 'credit_overdue', { overdue_count: 2 });
});

test('paid and waived invoices are settled exceptions, while the exact limit boundary remains allowed', async () => {
  const settledClient = await makeClient(companyAId);
  await makeInvoice(companyAId, settledClient, 'paid', '2000-01-01', 500);
  await makeInvoice(companyAId, settledClient, 'waived', '2000-01-02', 500);
  await makeInvoice(companyAId, settledClient, 'void', '2000-01-03', 500);
  await invoicingService.assertCreditOk(settledClient, companyAId, 0);

  const boundaryClient = await makeClient(companyAId, 950, 1000);
  await invoicingService.assertCreditOk(boundaryClient, companyAId, 50);
  await assertCreditError(boundaryClient, companyAId, 50.01, 'credit_limit_exceeded', {
    outstanding_balance: 950,
    proposed_amount: 50.01,
    credit_limit: 1000,
  });
});

test('missing client, non-finite balances, unknown invoice states, and undated receivables fail closed', async () => {
  await assertCreditError(randomUUID(), companyAId, 0, 'credit_data_unavailable', { field: 'client' });

  const foreignClient = await makeClient(companyBId);
  await assertCreditError(foreignClient, companyAId, 0, 'credit_data_unavailable', { field: 'client' });

  const brokenClient = await makeClient(companyAId);
  await db.query(`UPDATE clients SET outstanding_balance = 'NaN'::numeric WHERE id = $1`, [brokenClient]);
  await assertCreditError(brokenClient, companyAId, 0, 'credit_data_unavailable', { field: 'outstanding_balance' });
  await db.query(`UPDATE clients SET outstanding_balance = 0 WHERE id = $1`, [brokenClient]);

  const invalidStateClient = await makeClient(companyAId);
  await makeInvoice(companyAId, invalidStateClient, 'unrecognized', '2000-01-01', 1);
  await assertCreditError(invalidStateClient, companyAId, 0, 'credit_data_unavailable', { field: 'invoice_status' });

  const missingDueClient = await makeClient(companyAId);
  await makeInvoice(companyAId, missingDueClient, 'approved', null, 1);
  await assertCreditError(missingDueClient, companyAId, 0, 'credit_data_unavailable', { field: 'invoice_due_at' });
});

test('Quick Assign API rejects missing IDs, scopes the persisted target, and preserves credit errors', async () => {
  await db.query(
    `INSERT INTO installed_action_grants (tenant_id, action_kind, granted_by)
     VALUES ($1, 'action.load.assign', $2)`,
    [companyAId, adminUserId],
  );
  const dispatcherToken = token(dispatcherUserId, companyAId);
  const allowedClientId = await makeClient(companyAId);
  const selectedLoadId = await makeLoad(companyAId, allowedClientId, 'LOAD-SELECTED');
  const neighborLoadId = await makeLoad(companyAId, allowedClientId, 'LOAD-NEIGHBOR');
  const foreignClientId = await makeClient(companyBId);
  const foreignLoadId = await makeLoad(companyBId, foreignClientId, 'LOAD-FOREIGN');

  const { rows: beforeMissing } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM action_invocations WHERE tenant_id = $1 AND action_kind = 'action.load.assign'`,
    [companyAId],
  );
  const missingId = await postAction(dispatcherToken, {
    client_id: allowedClientId,
    load_amount: 100,
    load_number: 'LOAD-SELECTED',
  });
  assert.equal(missingId.status, 400);
  const { rows: afterMissing } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM action_invocations WHERE tenant_id = $1 AND action_kind = 'action.load.assign'`,
    [companyAId],
  );
  assert.equal(afterMissing[0]?.count, beforeMissing[0]?.count,
    'a missing persisted ID fails before invocation side effects');

  const foreign = await postAction(dispatcherToken, {
    load_id: foreignLoadId, client_id: foreignClientId, load_amount: 100,
  });
  assert.equal(foreign.status, 201);
  assert.equal((foreign.body.invocation as { status: string }).status, 'failed');
  const unknown = await postAction(dispatcherToken, {
    load_id: randomUUID(), client_id: allowedClientId, load_amount: 100,
  });
  assert.equal(unknown.status, 201);
  assert.equal((unknown.body.invocation as { status: string }).status, 'failed');
  const { rows: noForeignWrites } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND event_name = 'dispatch.load.assigned'
       AND object_id = ANY($2::uuid[])`,
    [companyAId, [foreignLoadId, selectedLoadId, neighborLoadId]],
  );
  assert.equal(Number(noForeignWrites[0]?.count), 0);
  const { rows: foreignRow } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1 AND company_id = $2`,
    [foreignLoadId, companyBId],
  );
  assert.equal(foreignRow[0]?.props.status, 'draft');
  assert.equal(foreignRow[0]?.props.carrier, null);
  const { rows: foreignEvents } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND event_name = 'dispatch.load.assigned' AND object_id = $2`,
    [companyBId, foreignLoadId],
  );
  assert.equal(Number(foreignEvents[0]?.count), 0);

  const assigned = await postAction(dispatcherToken, {
    load_id: selectedLoadId,
    client_id: allowedClientId,
    load_amount: 100,
    carrier_name: 'Persisted carrier',
  });
  assert.equal(assigned.status, 201);
  assert.equal((assigned.body.invocation as { status: string }).status, 'succeeded');
  const { rows: selectedRows } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = ANY($1::uuid[]) ORDER BY id`,
    [[selectedLoadId, neighborLoadId]],
  );
  assert.equal(selectedRows.length, 2);
  const selected = selectedRows.find((row) => row.props.load_number === 'LOAD-SELECTED');
  const neighbor = selectedRows.find((row) => row.props.load_number === 'LOAD-NEIGHBOR');
  assert.equal(selected?.props.status, 'assigned');
  assert.equal(selected?.props.carrier, 'Persisted carrier');
  assert.equal(neighbor?.props.status, 'draft');
  assert.equal(neighbor?.props.carrier, null);
  const { rows: selectedEvent } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND event_name = 'dispatch.load.assigned' AND object_id = $2`,
    [companyAId, selectedLoadId],
  );
  assert.equal(Number(selectedEvent[0]?.count), 1);

  const overdueClientId = await makeClient(companyAId);
  const overdueInvoiceId = await makeInvoice(companyAId, overdueClientId, 'approved', '2000-01-01', 1);
  const blockedLoadId = await makeLoad(companyAId, overdueClientId, 'LOAD-BLOCKED');
  const blocked = await postAction(dispatcherToken, {
    load_id: blockedLoadId, client_id: overdueClientId, load_amount: 100,
  });
  assert.equal(blocked.status, 201);
  const invocation = blocked.body.invocation as {
    status: string; error_code: string | null; error_details: Record<string, unknown> | null; error_text: string | null;
  };
  assert.equal(invocation.status, 'failed');
  assert.equal(invocation.error_code, 'credit_overdue');
  assert.deepEqual(invocation.error_details, { overdue_count: 1 });
  assert.equal(invocation.error_text?.includes(overdueInvoiceId), false);
  const { rows: blockedRow } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1`, [blockedLoadId],
  );
  assert.equal(blockedRow[0]?.props.status, 'draft');
  const { rows: blockedEvent } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND object_id = $2`, [companyAId, blockedLoadId],
  );
  assert.equal(Number(blockedEvent[0]?.count), 0);
});

test('active assignment APIs share overdue credit; deferred LTL routes stay closed and services retain the guard', async () => {
  const dispatcherToken = token(dispatcherUserId, companyAId);
  const allowedClientId = await makeClient(companyAId);
  const allowedLoadId = await makeLoad(companyAId, allowedClientId, 'LOAD-DIRECT-OK');
  const directSuccess = await requestApi(
    dispatcherToken,
    `/api/v1/fleet/loads/${allowedLoadId}/assign-equipment`,
    'POST',
    { client_id: allowedClientId, agreed_rate: 100, carrier_name: 'Direct carrier' },
  );
  assert.equal(directSuccess.status, 200);
  const { rows: allowedLoad } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1`, [allowedLoadId],
  );
  assert.equal(allowedLoad[0]?.props.status, 'assigned');
  const { rows: directEvent } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND event_name = 'dispatch.load.assigned' AND object_id = $2`,
    [companyAId, allowedLoadId],
  );
  assert.equal(Number(directEvent[0]?.count), 1);

  const overdueClientId = await makeClient(companyAId);
  await makeInvoice(companyAId, overdueClientId, 'disputed', '2000-01-01', 25);
  const blockedLoadId = await makeLoad(companyAId, overdueClientId, 'LOAD-DIRECT-BLOCKED');
  const directBlocked = await requestApi(
    dispatcherToken,
    `/api/v1/fleet/loads/${blockedLoadId}/assign-equipment`,
    'POST',
    { client_id: overdueClientId, agreed_rate: 100, carrier_name: 'Blocked carrier' },
  );
  assert.equal(directBlocked.status, 403);
  assert.equal(directBlocked.body.code, 'credit_overdue');
  assert.deepEqual(directBlocked.body.details, { overdue_count: 1 });
  const { rows: blockedLoad } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1`, [blockedLoadId],
  );
  assert.equal(blockedLoad[0]?.props.status, 'draft');
  const { rows: directBlockedEvent } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND object_id = $2`, [companyAId, blockedLoadId],
  );
  assert.equal(Number(directBlockedEvent[0]?.count), 0);

  const assignedLoadWithHealthyClient = await makeLoad(
    companyAId, allowedClientId, 'LOAD-ATTACH-BLOCKED', 'assigned',
  );
  const shipmentForAttach = await makeShipment(companyAId, overdueClientId);
  const attachBlocked = await requestApi(
    dispatcherToken,
    `/api/v1/fleet/loads/${assignedLoadWithHealthyClient}/shipments/${shipmentForAttach}`,
    'POST',
    {},
  );
  assert.equal(attachBlocked.status, 403);
  assert.equal(attachBlocked.body.code, 'credit_overdue');
  const { rows: unchangedAttachLoad } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1`, [assignedLoadWithHealthyClient],
  );
  const { rows: unchangedAttachShipment } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1`, [shipmentForAttach],
  );
  assert.equal(unchangedAttachLoad[0]?.props.shipments, undefined);
  assert.equal(unchangedAttachShipment[0]?.props.load, undefined);
  const { rows: attachEvents } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND object_id = $2`,
    [companyAId, assignedLoadWithHealthyClient],
  );
  assert.equal(Number(attachEvents[0]?.count), 0);

  const loadCollectionId = await getCollectionId(companyAId, 'Loads');
  const { rows: loadCountBeforeCreate } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM collection_records WHERE company_id = $1 AND collection_id = $2`,
    [companyAId, loadCollectionId],
  );
  const recordCreate = await requestApi(
    dispatcherToken,
    `/api/v1/records/collections/${loadCollectionId}/records`,
    'POST',
    {
      collection_id: loadCollectionId,
      props: { status: 'assigned', load_number: 'LOAD-RECORD-CREATE', client: overdueClientId, agreed_rate: 100 },
    },
  );
  assert.equal(recordCreate.status, 403);
  assert.equal(recordCreate.body.code, 'credit_overdue');
  const { rows: loadCountAfterCreate } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM collection_records WHERE company_id = $1 AND collection_id = $2`,
    [companyAId, loadCollectionId],
  );
  assert.equal(loadCountAfterCreate[0]?.count, loadCountBeforeCreate[0]?.count,
    'a rejected assigned record is not created');

  const recordToUpdate = await makeLoad(companyAId, allowedClientId, 'LOAD-RECORD-UPDATE');
  const recordUpdate = await requestApi(
    dispatcherToken,
    `/api/v1/records/records/${recordToUpdate}`,
    'PATCH',
    { props: { status: 'assigned', load_number: 'LOAD-RECORD-UPDATE', client: overdueClientId, agreed_rate: 100 } },
  );
  assert.equal(recordUpdate.status, 403);
  assert.equal(recordUpdate.body.code, 'credit_overdue');
  const { rows: unmodifiedRecord } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1`, [recordToUpdate],
  );
  assert.equal(unmodifiedRecord[0]?.props.status, 'draft');
  assert.equal(unmodifiedRecord[0]?.props.client, allowedClientId);

  await getCollectionId(companyAId, 'Stops');
  const shipmentId = await makeShipment(companyAId, overdueClientId);
  const { rows: loadCountBeforeLtl } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM collection_records WHERE company_id = $1 AND collection_id = $2`,
    [companyAId, loadCollectionId],
  );
  const ltlBlocked = await requestApi(
    dispatcherToken,
    '/api/v1/ltl/bundle/apply',
    'POST',
    { shipment_ids: [shipmentId], vehicle_id: 'vehicle-1', metrics: { total_revenue: 100 } },
  );
  assert.equal(ltlBlocked.status, 503);
  assert.match(String(ltlBlocked.body.error), /Coming soon/);
  await assert.rejects(
    ltlService.applyBundle({ shipment_ids: [shipmentId], vehicle_id: 'vehicle-1', metrics: { total_revenue: 100 } }, companyAId, dispatcherUserId),
    (error: unknown) => error instanceof AppError && error.status === 403 && error.code === 'credit_overdue',
  );
  const { rows: loadCountAfterLtl } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM collection_records WHERE company_id = $1 AND collection_id = $2`,
    [companyAId, loadCollectionId],
  );
  assert.equal(loadCountAfterLtl[0]?.count, loadCountBeforeLtl[0]?.count,
    'a rejected assigned LTL bundle does not create a load');
  const { rows: unmodifiedShipment } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1`, [shipmentId],
  );
  assert.equal(unmodifiedShipment[0]?.props.status, 'draft');
  assert.equal(unmodifiedShipment[0]?.props.load, undefined);
  const { rows: ltlEvents } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND object_id = $2`, [companyAId, shipmentId],
  );
  assert.equal(Number(ltlEvents[0]?.count), 0);

  const suggestionId = randomUUID();
  await db.query(
    `INSERT INTO ltl_suggestions
       (id, company_id, partial_load_id, shipment_id, load_id, route_id, route_label,
        partial_label, detour_km, detour_min, added_revenue_eur, margin_eur, score, status)
     VALUES ($1, $2, NULL, $3, $4::uuid, $4::text, 'Credit route', 'Overdue shipment', 1, 1, 100, 50, 80, 'suggested')`,
    [suggestionId, companyAId, shipmentId, assignedLoadWithHealthyClient],
  );
  const suggestionBlocked = await requestApi(
    dispatcherToken,
    `/api/v1/ltl/suggestions/${suggestionId}/apply`,
    'POST',
    {},
  );
  assert.equal(suggestionBlocked.status, 503);
  assert.match(String(suggestionBlocked.body.error), /Coming soon/);
  await assert.rejects(
    ltlService.applySuggestion(suggestionId, companyAId, dispatcherUserId),
    (error: unknown) => error instanceof AppError && error.status === 403 && error.code === 'credit_overdue',
  );
  const { rows: suggestionShipment } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT props FROM collection_records WHERE id = $1`, [shipmentId],
  );
  assert.equal(suggestionShipment[0]?.props.status, 'draft');
  assert.equal(suggestionShipment[0]?.props.load, undefined);
  const { rows: suggestionEvents } = await db.query<{ count: string }>(
    `SELECT COUNT(*) FROM event_outbox WHERE tenant_id = $1 AND object_id = $2`,
    [companyAId, assignedLoadWithHealthyClient],
  );
  assert.equal(Number(suggestionEvents[0]?.count), 0);
});

test('a disputed invoice can be settled and then stops blocking assignments', async () => {
  const clientId = await makeClient(companyAId, 25);
  const invoiceId = await makeInvoice(companyAId, clientId, 'disputed', '2000-01-01', 25);
  await assertCreditError(clientId, companyAId, 0, 'credit_overdue', { overdue_count: 1 });

  await invoicingService.markPaid(invoiceId, companyAId, adminUserId);
  const { rows } = await db.query<{ status: string; outstanding_balance: string }>(
    `SELECT i.status, c.outstanding_balance FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.id = $1`,
    [invoiceId],
  );
  assert.equal(rows[0]?.status, 'paid');
  assert.equal(Number(rows[0]?.outstanding_balance), 0);
  await invoicingService.assertCreditOk(clientId, companyAId, 0);
});

test('waiver API requires a tenant admin and reason, then commits invoice, balance, and audit intent together', async () => {
  const clientId = await makeClient(companyAId, 125);
  const invoiceId = await makeInvoice(companyAId, clientId, 'disputed', '2000-01-01', 125);
  const dispatcherToken = jwt.sign(
    { id: dispatcherUserId, role: 'admin', company_id: companyAId, is_verified: true },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1 hour' },
  );
  const denied = await postWaiver(invoiceId, dispatcherToken, { reason: 'reviewed' });
  assert.equal(denied.status, 403);

  const adminToken = token(adminUserId, companyAId);
  const emptyReason = await postWaiver(invoiceId, adminToken, { reason: '   ' });
  assert.equal(emptyReason.status, 400);
  const stillBlocked = await invoicingService.assertCreditOk(clientId, companyAId, 0)
    .then(() => false, (error: unknown) => error instanceof AppError && error.code === 'credit_overdue');
  assert.equal(stillBlocked, true);

  const waived = await postWaiver(invoiceId, adminToken, { reason: 'Approved after billing review' });
  assert.equal(waived.status, 200);
  const resultInvoice = waived.body.invoice as {
    status: string; waived_at: string; waived_by: string; waiver_reason: string;
  };
  assert.equal(resultInvoice.status, 'waived');
  assert.equal(resultInvoice.waived_by, adminUserId);
  assert.equal(resultInvoice.waiver_reason, 'Approved after billing review');
  assert.ok(resultInvoice.waived_at);
  await invoicingService.assertCreditOk(clientId, companyAId, 0);

  const { rows: clientRows } = await db.query<{ outstanding_balance: string }>(
    `SELECT outstanding_balance FROM clients WHERE id = $1`, [clientId],
  );
  assert.equal(Number(clientRows[0]?.outstanding_balance), 0);
  const { rows: events } = await db.query<{ event_name: string; actor_id: string; payload: { waiver_reason: string } }>(
    `SELECT event_name, actor_id, payload FROM event_outbox WHERE tenant_id = $1 AND object_id = $2`,
    [companyAId, invoiceId],
  );
  assert.equal(events.length, 1);
  assert.equal(events[0]?.event_name, 'credit.invoice.waived');
  assert.equal(events[0]?.actor_id, adminUserId);
  assert.equal(events[0]?.payload.waiver_reason, 'Approved after billing review');
});

test('void is cancellation, not a formal waiver, and tenant isolation is enforced', async () => {
  const clientId = await makeClient(companyAId);
  const voidInvoiceId = await makeInvoice(companyAId, clientId, 'void', '2000-01-01', 100);
  const adminToken = token(adminUserId, companyAId);
  const voidWaiver = await postWaiver(voidInvoiceId, adminToken, { reason: 'try to clear block' });
  assert.equal(voidWaiver.status, 409);

  const foreignClientId = await makeClient(companyBId, 10);
  const foreignInvoiceId = await makeInvoice(companyBId, foreignClientId, 'approved', '2000-01-01', 10);
  const crossTenant = await postWaiver(foreignInvoiceId, adminToken, { reason: 'cross tenant' });
  assert.equal(crossTenant.status, 404);

  const { rows } = await db.query<{ status: string; waived_at: Date | null; waiver_reason: string | null }>(
    `SELECT status, waived_at, waiver_reason FROM invoices WHERE id = $1`, [voidInvoiceId],
  );
  assert.equal(rows[0]?.status, 'void');
  assert.equal(rows[0]?.waived_at, null);
  assert.equal(rows[0]?.waiver_reason, null);
});

test('waiver rollback leaves invoice, balance, and outbox unchanged when audit insertion fails', async () => {
  const clientId = await makeClient(companyAId, 80);
  const invoiceId = await makeInvoice(companyAId, clientId, 'approved', '2000-01-01', 80);
  const suffix = randomUUID().replace(/-/g, '');
  const functionName = `credit_waiver_fail_${suffix}`;
  const triggerName = `credit_waiver_fail_${suffix}`;
  await db.query(`
    CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.event_name = 'credit.invoice.waived' AND NEW.object_id = '${invoiceId}'::uuid THEN
        RAISE EXCEPTION 'injected waiver audit failure';
      END IF;
      RETURN NEW;
    END;
    $$;
  `);
  await db.query(`CREATE TRIGGER ${triggerName} BEFORE INSERT ON event_outbox
    FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);

  try {
    const response = await postWaiver(invoiceId, token(adminUserId, companyAId), { reason: 'rollback test' });
    assert.equal(response.status, 500);
    const { rows } = await db.query<{ status: string; outstanding_balance: string; waiver_reason: string | null }>(
      `SELECT i.status, c.outstanding_balance, i.waiver_reason
       FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.id = $1`,
      [invoiceId],
    );
    assert.equal(rows[0]?.status, 'approved');
    assert.equal(Number(rows[0]?.outstanding_balance), 80);
    assert.equal(rows[0]?.waiver_reason, null);
    const { rows: events } = await db.query(
      `SELECT 1 FROM event_outbox WHERE tenant_id = $1 AND object_id = $2`, [companyAId, invoiceId],
    );
    assert.equal(events.length, 0);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS ${triggerName} ON event_outbox`);
    await db.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
  }
});
