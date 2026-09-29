import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../db';
import { canAccessCapacity, canAccessChat, canAccessShipment } from './resource-access';

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const owner = { id: id(1), company_id: id(101) };
const colleague = { id: id(2), company_id: id(101) };
const carrier = { id: id(3), company_id: id(102) };
const stranger = { id: id(4), company_id: id(103) };
let client: PoolClient;

before(async () => {
  const database = new URL(process.env.DATABASE_URL ?? 'postgres://invalid');
  assert.equal(database.pathname, '/vectra_test', 'resource authorization tests require the isolated validation database');
  assert.ok(['localhost', '127.0.0.1'].includes(database.hostname));
  client = await db.connect();
  await client.query('BEGIN');
  // Temporary tables hide all persistent tenant data and vanish on rollback.
  await client.query(`
    CREATE TEMP TABLE users (id UUID, company_id UUID) ON COMMIT DROP;
    CREATE TEMP TABLE shipments (id UUID, user_id UUID) ON COMMIT DROP;
    CREATE TEMP TABLE capacity_listings (id UUID, user_id UUID) ON COMMIT DROP;
    CREATE TEMP TABLE bookings (id UUID, shipment_id UUID, capacity_listing_id UUID,
      carrier_company_id UUID, shipper_company_id UUID, status TEXT) ON COMMIT DROP;
    CREATE TEMP TABLE projects (id UUID, company_id UUID) ON COMMIT DROP;
    CREATE TEMP TABLE chat_threads (id UUID, shipment_id UUID, project_id UUID, booking_id UUID) ON COMMIT DROP;
    CREATE TEMP TABLE chat_thread_participants (thread_id UUID, user_id UUID) ON COMMIT DROP;
  `);
  for (const user of [owner, colleague, carrier, stranger]) {
    await client.query('INSERT INTO users VALUES ($1, $2)', [user.id, user.company_id]);
  }
  await client.query('INSERT INTO shipments VALUES ($1, $2), ($3, $4)', [id(201), owner.id, id(202), stranger.id]);
  await client.query('INSERT INTO capacity_listings VALUES ($1, $2)', [id(301), carrier.id]);
  await client.query('INSERT INTO projects VALUES ($1, $2)', [id(401), owner.company_id]);
  await client.query(`INSERT INTO bookings VALUES ($1, $2, $3, $4, $5, 'confirmed')`,
    [id(501), id(201), id(301), carrier.company_id, owner.company_id]);
  await client.query('INSERT INTO chat_threads VALUES ($1, $2, NULL, NULL), ($3, NULL, $4, NULL)',
    [id(601), id(201), id(602), id(401)]);
  for (const user of [owner, carrier, stranger]) {
    for (const thread of [id(601), id(602)]) {
      await client.query('INSERT INTO chat_thread_participants VALUES ($1, $2)', [thread, user.id]);
    }
  }
  mock.method(db, 'query', (sql: string, values: unknown[]) => client.query(sql, values));
});

after(async () => {
  mock.restoreAll();
  if (client) { await client.query('ROLLBACK'); client.release(); }
  await db.end();
});

test('shipment access includes owner, company colleagues and booked carrier but excludes foreign companies', async () => {
  assert.equal(await canAccessShipment(owner, id(201)), true);
  assert.equal(await canAccessShipment(colleague, id(201)), true);
  assert.equal(await canAccessShipment(carrier, id(201)), true);
  assert.equal(await canAccessShipment(stranger, id(201)), false);
  assert.equal(await canAccessShipment(owner, id(202)), false);
  assert.equal(await canAccessShipment(owner, 'malformed'), false);
});

test('capacity access includes the owner and booked shipper but excludes unrelated companies', async () => {
  assert.equal(await canAccessCapacity(carrier, id(301)), true);
  assert.equal(await canAccessCapacity(owner, id(301)), true);
  assert.equal(await canAccessCapacity(stranger, id(301)), false);
});

test('shipment chat requires both membership and shipment access, including for historical self-enrolments', async () => {
  assert.equal(await canAccessChat(owner, id(601)), true);
  assert.equal(await canAccessChat(carrier, id(601)), true);
  assert.equal(await canAccessChat(colleague, id(601)), false);
  assert.equal(await canAccessChat(stranger, id(601)), false);
});

test('project chats do not grant cross-company access to a shipment counterpart or historical participant', async () => {
  assert.equal(await canAccessChat(owner, id(602)), true);
  assert.equal(await canAccessChat(carrier, id(602)), false);
  assert.equal(await canAccessChat(stranger, id(602)), false);
});

test('cancelled bookings remove counterpart shipment and chat access', async () => {
  await client.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [id(501)]);
  assert.equal(await canAccessShipment(carrier, id(201)), false);
  assert.equal(await canAccessCapacity(owner, id(301)), false);
  assert.equal(await canAccessChat(carrier, id(601)), false);
  assert.equal(await canAccessShipment(owner, id(201)), true);
});
