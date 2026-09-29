import { after, before, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import path from 'node:path';
import { unlink } from 'node:fs/promises';
import { db } from '../../core/db';
import { errorHandler } from '../../core/errors/errorHandler';
import { podService } from './pod.service';
import routes from './pod.public.routes';
import { invoicingService } from '../billing/invoicing.service';

const companyId = randomUUID();
const foreignCompanyId = randomUUID();
const userId = randomUUID();
const foreignUserId = randomUUID();
const shipmentId = randomUUID();
const foreignShipmentId = randomUUID();
let server: Server;
let url: string;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j0uoAAAAASUVORK5CYII=', 'base64');

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test');
  await db.query("INSERT INTO companies(id,name) VALUES ($1,'Delivery validation'),($2,'Foreign validation')", [companyId, foreignCompanyId]);
  for (const [id, company] of [[userId, companyId], [foreignUserId, foreignCompanyId]]) {
    await db.query("INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role) VALUES($1,$2,$3,'unused','Test','Delivery','shipper')", [id, company, `${id}@example.invalid`]);
  }
  for (const [id, owner] of [[shipmentId, userId], [foreignShipmentId, foreignUserId]]) {
    await db.query("INSERT INTO shipments(id,user_id,pickup_address,pickup_lat,pickup_lng,delivery_address,delivery_lat,delivery_lng,cargo_weight_kg,delivery_deadline) VALUES($1,$2,'A',46,14,'B',47,15,100,NOW()+INTERVAL '1 day')", [id, owner]);
  }
  const app = express();
  app.use('/pod', routes);
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  url = `http://127.0.0.1:${address.port}/pod`;
});

after(async () => {
  mock.restoreAll();
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  const { rows } = await db.query<{ file_url: string }>('SELECT file_url FROM documents WHERE company_id=$1', [companyId]);
  for (const row of rows) await unlink(path.join('uploads', path.basename(row.file_url))).catch(() => undefined);
  await db.query('DELETE FROM pod_requests WHERE company_id=$1', [companyId]);
  await db.query('DELETE FROM documents WHERE company_id=$1', [companyId]);
  await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[userId, foreignUserId]]);
  await db.query('DELETE FROM companies WHERE id=ANY($1::uuid[])', [[companyId, foreignCompanyId]]);
  await db.end();
});

async function upload(token: string, bytes: Buffer = png, filename = 'photo.png') {
  const body = new FormData();
  body.set('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), filename);
  return fetch(`${url}/${token}`, { method: 'POST', body });
}

test('foreign shipment cannot acquire a delivery token', async () => {
  await assert.rejects(podService.create(companyId, userId, { label: 'Foreign', shipment_id: foreignShipmentId }), { status: 404 });
  const { rows } = await db.query('SELECT id FROM pod_requests WHERE company_id=$1 AND shipment_id=$2', [companyId, foreignShipmentId]);
  assert.equal(rows.length, 0);
});

test('invalid token is denied before a missing or invalid upload is parsed', async () => {
  const response = await fetch(`${url}/invalid`, { method: 'POST', headers: { 'Content-Type': 'multipart/form-data' }, body: 'invalid data' });
  assert.equal(response.status, 404);
});

test('a renamed executable is rejected without consuming the delivery', async () => {
  const request = await podService.create(companyId, userId, { label: 'File validation' });
  const response = await upload(request.token, Buffer.from('<html><script>alert(1)</script></html>'), 'photo.png');
  assert.equal(response.status, 415);
  assert.equal((await podService.getPublic(request.token)).status, 'pending');
});

test('concurrent confirmations consume one token, save one document and mark the shipment delivered', async () => {
  const request = await podService.create(companyId, userId, { label: 'Concurrent delivery', shipment_id: shipmentId });
  const responses = await Promise.all([upload(request.token), upload(request.token)]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  const { rows } = await db.query('SELECT id FROM documents WHERE company_id=$1 AND subject_id=$2', [companyId, shipmentId]);
  assert.equal(rows.length, 1);
  const shipment = await db.query('SELECT status FROM shipments WHERE id=$1', [shipmentId]);
  assert.equal(shipment.rows[0].status, 'delivered');
  const event = await db.query("SELECT id FROM event_outbox WHERE tenant_id=$1 AND object_id=$2 AND event_name='pod.delivered'", [companyId, request.id]);
  assert.equal(event.rows.length, 1);
});

test('expired tokens cannot upload photos', async () => {
  const request = await podService.create(companyId, userId, { label: 'Expired delivery' });
  await db.query("UPDATE pod_requests SET expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1", [request.id]);
  assert.equal((await upload(request.token)).status, 410);
});

test('invoice automation failure does not undo a confirmed delivery', async () => {
  const customer = await invoicingService.createClient(companyId, { name: 'Validation buyer', country: 'SI' });
  const request = await podService.create(companyId, userId, { label: 'Invoice retry', client_id: customer.id });
  mock.method(invoicingService, 'autoDraftInvoice', async () => { throw new Error('Simulated invoice failure'); });
  assert.equal((await upload(request.token)).status, 200);
  assert.equal((await podService.getPublic(request.token)).status, 'delivered');
  mock.restoreAll();
});
