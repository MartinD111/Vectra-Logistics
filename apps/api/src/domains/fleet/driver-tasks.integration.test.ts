import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { Server } from 'node:http';
import path from 'node:path';
import { unlink } from 'node:fs/promises';
import { db } from '../../core/db';
import { errorHandler } from '../../core/errors/errorHandler';
import driverTasksRouter from './driver-tasks.routes';

const companyA = randomUUID();
const companyB = randomUUID();
const driverUserA = randomUUID();
const driverUserB = randomUUID();
const viewerUserA = randomUUID();
const foreignDriverUser = randomUUID();
const driverProfileA = randomUUID();
const loadsColA = randomUUID();
const stopsColA = randomUUID();
const loadA1 = randomUUID();
const loadA2 = randomUUID();
const stopA1Pickup = randomUUID();
const stopA1Delivery = randomUUID();
const clientA = randomUUID();

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-key';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j0uoAAAAASUVORK5CYII=',
  'base64',
);

let server: Server;
let baseUrl: string;

function tokenFor(userId: string, companyId: string, role: string): string {
  return jwt.sign({ id: userId, company_id: companyId, role, token_version: 0 }, JWT_SECRET, { expiresIn: '1h' });
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test');

  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'Driver PWA Co A'), ($2, 'Driver PWA Co B')`,
    [companyA, companyB],
  );

  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role)
     VALUES
       ($1, $5, $6, 'unused', 'Luka', 'Novak', 'driver'),
       ($2, $5, $7, 'unused', 'Miha', 'Kovac', 'driver'),
       ($3, $5, $8, 'unused', 'Nina', 'Pregled', 'viewer'),
       ($4, $9, $10, 'unused', 'Tuj', 'Voznik', 'driver')`,
    [
      driverUserA,
      driverUserB,
      viewerUserA,
      foreignDriverUser,
      companyA,
      `driver-a-${driverUserA}@example.invalid`,
      `driver-b-${driverUserB}@example.invalid`,
      `viewer-a-${viewerUserA}@example.invalid`,
      companyB,
      `driver-foreign-${foreignDriverUser}@example.invalid`,
    ],
  );

  await db.query(
    `INSERT INTO drivers (id, company_id, user_id, first_name, last_name, phone, email, license_number)
     VALUES ($1, $2, $3, 'Luka', 'Novak', '+38640111222', $4, 'SI-99281')`,
    [driverProfileA, companyA, driverUserA, `driver-a-${driverUserA}@example.invalid`],
  );

  await db.query(
    `INSERT INTO clients (id, company_id, name, country, credit_limit, outstanding_balance)
     VALUES ($1, $2, 'Mercator Logistika d.o.o.', 'SI', 50000, 12000)`,
    [clientA, companyA],
  );

  await db.query(
    `INSERT INTO data_collections (id, company_id, name)
     VALUES ($1, $3, 'Loads'), ($2, $3, 'Stops')`,
    [loadsColA, stopsColA, companyA],
  );

  await db.query(
    `INSERT INTO collection_records (id, collection_id, company_id, props)
     VALUES
       ($1, $3, $4, $5::jsonb),
       ($2, $3, $4, $6::jsonb)`,
    [
      loadA1,
      loadA2,
      loadsColA,
      companyA,
      JSON.stringify({
        load_number: 'VCT-2026-101',
        status: 'assigned',
        client: clientA,
        agreed_rate: 1850,
        driver: 'Luka Novak',
        driver_id: driverProfileA,
        driver_email: `driver-a-${driverUserA}@example.invalid`,
        tractor_plate: 'LJ-482-KT',
        trailer_plate: 'LJ-991-TR',
        carrier: 'Alpe Transport',
      }),
      JSON.stringify({
        load_number: 'VCT-2026-102',
        status: 'assigned',
        client: clientA,
        agreed_rate: 990,
        driver: 'Miha Kovac',
        driver_email: `driver-b-${driverUserB}@example.invalid`,
        tractor_plate: 'MB-111-AA',
      }),
    ],
  );

  await db.query(
    `INSERT INTO collection_records (id, collection_id, company_id, props)
     VALUES
       ($1, $3, $4, $5::jsonb),
       ($2, $3, $4, $6::jsonb)`,
    [
      stopA1Pickup,
      stopA1Delivery,
      stopsColA,
      companyA,
      JSON.stringify({
        load: loadA1,
        sequence_index: 1,
        stop_type: 'pickup',
        location_name: 'Luka Koper — Terminal 2',
        address: 'Vojkovo nabrežje 38, 6000 Koper',
        eta: '2026-12-25T09:00:00.000Z',
        status: 'pending',
        contact_name: 'Marko Vidmar',
        contact_phone: '+38656656100',
        instructions: 'Vhod pri vratarnici B, rampa 4.',
      }),
      JSON.stringify({
        load: loadA1,
        sequence_index: 2,
        stop_type: 'delivery',
        location_name: 'BTC Logistični center Ljubljana',
        address: 'Letališka cesta 29, 1000 Ljubljana',
        eta: '2026-12-25T13:30:00.000Z',
        status: 'pending',
        contact_name: 'Petra Zupan',
        contact_phone: '+38615851100',
        instructions: 'Obvezen podpis na CMR + fotografija tovora.',
      }),
    ],
  );

  const app = express();
  app.use(express.json());
  app.use('/api/v1/driver', driverTasksRouter);
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  baseUrl = `http://127.0.0.1:${addr.port}/api/v1/driver`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  const { rows } = await db.query<{ file_url: string }>(
    'SELECT file_url FROM documents WHERE company_id = $1',
    [companyA],
  );
  for (const row of rows) {
    await unlink(path.join('uploads', path.basename(row.file_url))).catch(() => undefined);
  }
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [[companyA, companyB]]);
  await db.end();
});

test('driver A sees only own assigned loads without commercial pricing, while viewer is forbidden', async () => {
  const resA = await fetch(`${baseUrl}/tasks`, {
    headers: { Authorization: `Bearer ${tokenFor(driverUserA, companyA, 'driver')}` },
  });
  assert.equal(resA.status, 200);
  const bodyA = (await resA.json()) as {
    driver: { driver_id: string | null; name: string };
    summary: { total_loads: number; total_stops: number; next_stop_id: string | null };
    tasks: Array<Record<string, unknown> & { load_id: string; load_number: string; client_name: string | null; stops: Array<{ id: string }> }>;
  };

  assert.equal(bodyA.driver.driver_id, driverProfileA);
  assert.equal(bodyA.driver.name, 'Luka Novak');
  assert.equal(bodyA.summary.total_loads, 1);
  assert.equal(bodyA.summary.total_stops, 2);
  assert.equal(bodyA.summary.next_stop_id, stopA1Pickup);
  assert.equal(bodyA.tasks[0].load_id, loadA1);
  assert.equal(bodyA.tasks[0].client_name, 'Mercator Logistika d.o.o.');
  assert.equal('agreed_rate' in bodyA.tasks[0], false, 'Commercial rate must never be exposed to drivers');
  assert.equal('credit_limit' in bodyA.tasks[0], false);

  const resB = await fetch(`${baseUrl}/tasks`, {
    headers: { Authorization: `Bearer ${tokenFor(driverUserB, companyA, 'driver')}` },
  });
  assert.equal(resB.status, 200);
  const bodyB = (await resB.json()) as { tasks: Array<{ load_id: string }> };
  assert.deepEqual(bodyB.tasks.map((task) => task.load_id), [loadA2]);

  const resViewer = await fetch(`${baseUrl}/tasks`, {
    headers: { Authorization: `Bearer ${tokenFor(viewerUserA, companyA, 'viewer')}` },
  });
  assert.equal(resViewer.status, 403);
});

test('driver B and foreign tenant driver cannot mutate or upload POD for driver A load', async () => {
  for (const tok of [
    tokenFor(driverUserB, companyA, 'driver'),
    tokenFor(foreignDriverUser, companyB, 'driver'),
  ]) {
    const actionRes = await fetch(`${baseUrl}/tasks/${loadA1}/stops/${stopA1Pickup}/action`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'arrived', idempotency_key: `unauth-${randomUUID()}` }),
    });
    assert.equal(actionRes.status, 404);

    const fd = new FormData();
    fd.set('idempotency_key', `pod-unauth-${randomUUID()}`);
    fd.set('stop_id', stopA1Delivery);
    fd.set('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'pod.png');
    const podRes = await fetch(`${baseUrl}/tasks/${loadA1}/pod`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}` },
      body: fd,
    });
    assert.equal(podRes.status, 404);
  }
});

test('stop actions update stop and load lifecycle and replay idempotently on offline retry', async () => {
  const tok = tokenFor(driverUserA, companyA, 'driver');
  const key = `offline-arrived-${randomUUID()}`;

  const first = await fetch(`${baseUrl}/tasks/${loadA1}/stops/${stopA1Pickup}/action`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'arrived',
      idempotency_key: key,
      note: 'Pri rampa 4',
      client_recorded_at: '2026-12-25T08:55:00.000Z',
    }),
  });
  assert.equal(first.status, 200);
  const firstBody = (await first.json()) as {
    idempotent_replay: boolean;
    event: { id: string; action: string };
    task: { status: string; stops: Array<{ id: string; stage: string }> };
  };
  assert.equal(firstBody.idempotent_replay, false);
  assert.equal(firstBody.task.status, 'in_transit');
  assert.equal(firstBody.task.stops[0].stage, 'arrived');

  // Replay the exact same offline retry request
  const replay = await fetch(`${baseUrl}/tasks/${loadA1}/stops/${stopA1Pickup}/action`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'arrived',
      idempotency_key: key,
      note: 'Pri rampa 4',
      client_recorded_at: '2026-12-25T08:55:00.000Z',
    }),
  });
  assert.equal(replay.status, 200);
  const replayBody = (await replay.json()) as { idempotent_replay: boolean; event: { id: string } };
  assert.equal(replayBody.idempotent_replay, true);
  assert.equal(replayBody.event.id, firstBody.event.id);

  // Confirm pickup
  const pickup = await fetch(`${baseUrl}/tasks/${loadA1}/stops/${stopA1Pickup}/action`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'picked_up', idempotency_key: `pickup-${randomUUID()}` }),
  });
  assert.equal(pickup.status, 200);

  const count = await db.query<{ c: number }>(
    'SELECT count(*)::int AS c FROM driver_task_events WHERE company_id = $1 AND idempotency_key = $2',
    [companyA, key],
  );
  assert.equal(count.rows[0].c, 1);
});

test('POD upload validates photo bytes, records document, delivers load, and replays idempotently without duplicate files', async () => {
  const tok = tokenFor(driverUserA, companyA, 'driver');

  // Reject spoofed file with 415
  const badFd = new FormData();
  badFd.set('idempotency_key', `bad-pod-${randomUUID()}`);
  badFd.set('stop_id', stopA1Delivery);
  badFd.set('file', new Blob([Buffer.from('<script>alert(1)</script>')], { type: 'image/png' }), 'fake.png');
  const badRes = await fetch(`${baseUrl}/tasks/${loadA1}/pod`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}` },
    body: badFd,
  });
  assert.equal(badRes.status, 415);

  const podKey = `pod-ok-${randomUUID()}`;
  const sendPod = () => {
    const fd = new FormData();
    fd.set('idempotency_key', podKey);
    fd.set('stop_id', stopA1Delivery);
    fd.set('recipient_name', 'Petra Zupan');
    fd.set('note', 'Vse brez poškodb');
    fd.set('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'cmr-signed.png');
    return fetch(`${baseUrl}/tasks/${loadA1}/pod`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}` },
      body: fd,
    });
  };

  const okRes = await sendPod();
  assert.equal(okRes.status, 200);
  const okBody = (await okRes.json()) as {
    idempotent_replay: boolean;
    pod_url: string;
    document_id: string;
    task: { status: string; stops: Array<{ id: string; stage: string; pod_url: string | null; recipient_name: string | null }> };
  };
  assert.equal(okBody.idempotent_replay, false);
  assert.match(okBody.pod_url, /^\/uploads\/pod-[a-f0-9]+\.png$/);
  assert.equal(okBody.task.status, 'delivered');
  const delStop = okBody.task.stops.find((s) => s.id === stopA1Delivery);
  assert.equal(delStop?.stage, 'delivered');
  assert.equal(delStop?.recipient_name, 'Petra Zupan');
  assert.equal(delStop?.pod_url, okBody.pod_url);

  // Idempotent replay with same key creates no second document
  const replayRes = await sendPod();
  assert.equal(replayRes.status, 200);
  const replayBody = (await replayRes.json()) as { idempotent_replay: boolean; document_id: string; pod_url: string };
  assert.equal(replayBody.idempotent_replay, true);
  assert.equal(replayBody.document_id, okBody.document_id);
  assert.equal(replayBody.pod_url, okBody.pod_url);

  const docCount = await db.query<{ c: number }>(
    'SELECT count(*)::int AS c FROM documents WHERE company_id = $1 AND document_type = $2',
    [companyA, 'pod'],
  );
  assert.equal(docCount.rows[0].c, 1);
});

test('reporting a failed delivery creates an active fleet_exceptions alert for dispatch', async () => {
  const tok = tokenFor(driverUserB, companyA, 'driver');
  const res = await fetch(`${baseUrl}/tasks/${loadA2}/stops/primary/action`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'failed',
      idempotency_key: `fail-${randomUUID()}`,
      failure_reason: 'dock_closed',
      note: 'Rampa zaprta do 14:00',
    }),
  });
  assert.equal(res.status, 200);
  const { rows } = await db.query<{ kind: string; severity: string; status: string }>(
    `SELECT kind, severity, status FROM fleet_exceptions WHERE company_id = $1 AND detail->>'load_id' = $2`,
    [companyA, loadA2],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'delivery_failed');
  assert.equal(rows[0].severity, 'critical');
  assert.equal(rows[0].status, 'active');
});
