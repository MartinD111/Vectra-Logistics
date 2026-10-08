import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import http from 'node:http';
import { db } from '../../core/db';
import { encryptSecret } from '../../core/crypto/secretBox';
import { app } from '../../server';

const tenantA = randomUUID();
const tenantB = randomUUID();
const samsaraSecret = 'ingress-http-samsara-secret';
const tenantBSamsaraSecret = 'tenant-b-samsara-secret';
const geotabSecret = 'ingress-http-geotab-secret';
const teltonikaSecret = 'ingress-http-teltonika-secret';
const ruptelaSecret = 'ingress-http-ruptela-secret';
const genericSecret = 'ingress-http-generic-secret';
const imeiA = '865001020304050';
const imeiB = '865001020304051';

let samsaraConnectionA: string;
let samsaraConnectionB: string;
let geotabConnectionA: string;
let teltonikaConnectionA: string;
let ruptelaConnectionA: string;
let genericConnectionA: string;
let vehicleA: string;
let vehicleB: string;
let collectionA: string;
let loadA: string;
let stopA: string;
let server: http.Server;
let port: number;

interface HttpResult {
  statusCode: number;
  body: string;
}

function encodeBody(body: unknown): Buffer {
  if (Buffer.isBuffer(body)) return body;
  if (typeof body === 'string') return Buffer.from(body);
  return Buffer.from(JSON.stringify(body));
}

function request(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
  contentType = 'application/json',
): Promise<HttpResult> {
  const encoded = encodeBody(body);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'Content-Type': contentType,
          'Content-Length': encoded.length,
          ...headers,
        },
      },
      (res) => {
        let responseBody = '';
        res.on('data', (chunk) => (responseBody += chunk));
        res.on('end', () => resolve({ statusCode: res.statusCode ?? 0, body: responseBody }));
      },
    );
    req.on('error', reject);
    req.end(encoded);
  });
}

function sign(secret: string, rawBody: Buffer): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

function samsaraRequestBody(eventId: string, vehicleId = vehicleA, companyId = tenantB): Record<string, unknown> {
  return {
    eventId,
    eventType: 'geofence_entry',
    companyId,
    vehicleId,
    location: { latitude: 46.056, longitude: 14.505 },
    eventTime: '2026-10-08T10:15:00.000Z',
  };
}

function buildTeltonikaPacket(imei: string, timestampMs = Date.now()): Buffer {
  const handshake = Buffer.alloc(17);
  handshake.writeUInt16BE(15, 0);
  Buffer.from(imei).copy(handshake, 2);

  const record = Buffer.alloc(30);
  record.writeBigUInt64BE(BigInt(timestampMs), 0);
  record.writeUInt8(1, 8);
  record.writeInt32BE(Math.round(15.505 * 10_000_000), 9);
  record.writeInt32BE(Math.round(46.056 * 10_000_000), 13);
  record.writeInt16BE(300, 17);
  record.writeUInt16BE(90, 19);
  record.writeUInt8(8, 21);
  record.writeUInt16BE(42, 22);

  return Buffer.concat([handshake, Buffer.from([0x08, 0x01]), record]);
}

function buildRuptelaPacket(imei: string, timestampSec = Math.floor(Date.now() / 1000)): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0xffff, 0);
  header.writeBigUInt64BE(BigInt(imei), 2);
  header.writeUInt8(1, 10);
  header.writeUInt8(1, 11);

  const record = Buffer.alloc(23);
  record.writeUInt32BE(timestampSec, 0);
  record.writeUInt8(0, 4);
  record.writeUInt8(1, 5);
  record.writeInt32BE(Math.round(15.505 * 10_000_000), 6);
  record.writeInt32BE(Math.round(46.056 * 10_000_000), 10);
  record.writeInt16BE(300, 14);
  record.writeUInt16BE(90, 16);
  record.writeUInt8(8, 18);
  record.writeUInt16BE(42, 19);
  record.writeUInt8(10, 21);
  record.writeUInt8(0, 22);

  return Buffer.concat([header, record]);
}

async function countRows(sql: string, values: unknown[] = []): Promise<number> {
  const { rows } = await db.query<{ count: string }>(sql, values);
  return Number(rows[0]?.count ?? 0);
}

async function snapshots(): Promise<{
  receiptsA: number;
  receiptsB: number;
  eventsA: number;
  eventsB: number;
  readingsA: number;
  readingsB: number;
  loadStatus: string;
  stopStatus: string;
  vehicleSync: Date | null;
}> {
  const [receiptsA, receiptsB, eventsA, eventsB, readingsA, readingsB, load, stop, vehicle] = await Promise.all([
    countRows('SELECT count(*) FROM webhook_event_receipts WHERE tenant_id = $1', [tenantA]),
    countRows('SELECT count(*) FROM webhook_event_receipts WHERE tenant_id = $1', [tenantB]),
    countRows("SELECT count(*) FROM event_outbox WHERE tenant_id = $1 AND event_name = 'telematics.provider_event.accepted'", [tenantA]),
    countRows("SELECT count(*) FROM event_outbox WHERE tenant_id = $1 AND event_name = 'telematics.provider_event.accepted'", [tenantB]),
    countRows('SELECT count(*) FROM vehicle_telemetry_readings WHERE company_id = $1', [tenantA]),
    countRows('SELECT count(*) FROM vehicle_telemetry_readings WHERE company_id = $1', [tenantB]),
    db.query<{ props: { status?: string } }>('SELECT props FROM collection_records WHERE id = $1', [loadA]),
    db.query<{ props: { status?: string } }>('SELECT props FROM collection_records WHERE id = $1', [stopA]),
    db.query<{ last_synced_at: Date | null }>('SELECT last_synced_at FROM vehicles WHERE id = $1', [vehicleA]),
  ]);
  return {
    receiptsA,
    receiptsB,
    eventsA,
    eventsB,
    readingsA,
    readingsB,
    loadStatus: load.rows[0]?.props.status ?? '',
    stopStatus: stop.rows[0]?.props.status ?? '',
    vehicleSync: vehicle.rows[0]?.last_synced_at ?? null,
  };
}

before(async () => {
  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'Ingress HTTP Tenant A'), ($2, 'Ingress HTTP Tenant B')`,
    [tenantA, tenantB],
  );
  await db.query(
    `INSERT INTO connector_definitions (id, name, auth_type)
     VALUES ('samsara', 'Samsara webhook test', 'api_key'),
            ('geotab', 'Geotab webhook test', 'api_key'),
            ('teltonika', 'Teltonika ingress test', 'api_key'),
            ('ruptela', 'Ruptela ingress test', 'api_key'),
            ('generic', 'Generic ingress test', 'api_key')
     ON CONFLICT (id) DO NOTHING`,
  );

  const connections = await Promise.all([
    db.query<{ id: string }>(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
       VALUES ($1, 'samsara', 'connected', TRUE, $2) RETURNING id`,
      [tenantA, encryptSecret(JSON.stringify({ webhook_secret: samsaraSecret }))],
    ),
    db.query<{ id: string }>(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
       VALUES ($1, 'samsara', 'connected', TRUE, $2) RETURNING id`,
      [tenantB, encryptSecret(JSON.stringify({ webhook_secret: tenantBSamsaraSecret }))],
    ),
    db.query<{ id: string }>(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
       VALUES ($1, 'geotab', 'connected', TRUE, $2) RETURNING id`,
      [tenantA, encryptSecret(JSON.stringify({ webhook_secret: geotabSecret }))],
    ),
    db.query<{ id: string }>(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
       VALUES ($1, 'teltonika', 'connected', TRUE, $2) RETURNING id`,
      [tenantA, encryptSecret(JSON.stringify({ webhook_secret: teltonikaSecret }))],
    ),
    db.query<{ id: string }>(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
       VALUES ($1, 'ruptela', 'connected', TRUE, $2) RETURNING id`,
      [tenantA, encryptSecret(JSON.stringify({ webhook_secret: ruptelaSecret }))],
    ),
    db.query<{ id: string }>(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json)
       VALUES ($1, 'generic', 'connected', TRUE, $2) RETURNING id`,
      [tenantA, encryptSecret(JSON.stringify({ webhook_secret: genericSecret }))],
    ),
  ]);
  samsaraConnectionA = connections[0].rows[0].id;
  samsaraConnectionB = connections[1].rows[0].id;
  geotabConnectionA = connections[2].rows[0].id;
  teltonikaConnectionA = connections[3].rows[0].id;
  ruptelaConnectionA = connections[4].rows[0].id;
  genericConnectionA = connections[5].rows[0].id;

  const vehicles = await Promise.all([
    db.query<{ id: string }>(
      `INSERT INTO vehicles (company_id, license_plate, vehicle_type, max_weight_kg, max_volume_m3, max_pallets, device_imei)
       VALUES ($1, 'INGRESS-A', 'Truck', 18000, 90, 33, $2) RETURNING id`,
      [tenantA, imeiA],
    ),
    db.query<{ id: string }>(
      `INSERT INTO vehicles (company_id, license_plate, vehicle_type, max_weight_kg, max_volume_m3, max_pallets, device_imei)
       VALUES ($1, 'INGRESS-B', 'Truck', 18000, 90, 33, $2) RETURNING id`,
      [tenantB, imeiB],
    ),
  ]);
  vehicleA = vehicles[0].rows[0].id;
  vehicleB = vehicles[1].rows[0].id;

  const collection = await db.query<{ id: string }>(
    `INSERT INTO data_collections (company_id, name) VALUES ($1, 'Loads') RETURNING id`,
    [tenantA],
  );
  collectionA = collection.rows[0].id;
  const stop = await db.query<{ id: string }>(
    `INSERT INTO collection_records (company_id, collection_id, props)
     VALUES ($1, $2, $3) RETURNING id`,
    [tenantA, collectionA, JSON.stringify({ status: 'pending', stop_type: 'delivery', location_name: 'Test stop' })],
  );
  stopA = stop.rows[0].id;
  const load = await db.query<{ id: string }>(
    `INSERT INTO collection_records (company_id, collection_id, props)
     VALUES ($1, $2, $3) RETURNING id`,
    [tenantA, collectionA, JSON.stringify({
      status: 'dispatched',
      vehicle_id: vehicleA,
      stops: [{ id: stopA, status: 'pending', stop_type: 'delivery', location_name: 'Test stop' }],
    })],
  );
  loadA = load.rows[0].id;

  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Expected an HTTP port');
  port = address.port;
});

after(async () => {
  await db.query('DROP TRIGGER IF EXISTS public_ingress_http_fail_outbox ON event_outbox');
  await db.query('DROP FUNCTION IF EXISTS public_ingress_http_fail_outbox_fn()');
  await db.query('DELETE FROM webhook_event_receipts WHERE tenant_id = ANY($1::uuid[])', [[tenantA, tenantB]]);
  await db.query('DELETE FROM event_outbox WHERE tenant_id = ANY($1::uuid[])', [[tenantA, tenantB]]);
  await db.query('DELETE FROM vehicle_telemetry_readings WHERE company_id = ANY($1::uuid[])', [[tenantA, tenantB]]);
  await db.query('DELETE FROM unmapped_telematics_devices WHERE company_id = ANY($1::uuid[])', [[tenantA, tenantB]]);
  await db.query('DELETE FROM connections WHERE tenant_id = ANY($1::uuid[])', [[tenantA, tenantB]]);
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [[tenantA, tenantB]]);
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test('public provider ingress binds active connections and devices, rejects replay, and rolls back failed claims', async () => {
  const initial = await snapshots();

  const missingSignatureBody = samsaraRequestBody('samsara-no-signature');
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    missingSignatureBody,
  )).statusCode, 401);

  const emptySignatureRaw = encodeBody(samsaraRequestBody('samsara-empty-signature'));
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    emptySignatureRaw,
    { 'x-samsara-signature': '' },
  )).statusCode, 401);

  const forgedBody = samsaraRequestBody('samsara-forged');
  const forgedRaw = encodeBody(forgedBody);
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    forgedRaw,
    { 'x-samsara-signature': sign('wrong-secret', forgedRaw) },
  )).statusCode, 401);

  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    forgedRaw,
    { 'x-samsara-signature': sign(tenantBSamsaraSecret, forgedRaw) },
  )).statusCode, 401, 'another tenant connection secret cannot authenticate this connection');
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionB}`,
    forgedRaw,
    { 'x-samsara-signature': sign(samsaraSecret, forgedRaw) },
  )).statusCode, 401, 'a different provider connection cannot use this connection secret');

  const signedForUntamperedBody = encodeBody(samsaraRequestBody('samsara-tampered'));
  const tamperedRaw = encodeBody(samsaraRequestBody('samsara-tampered', vehicleA, tenantA));
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    tamperedRaw,
    { 'x-samsara-signature': sign(samsaraSecret, signedForUntamperedBody) },
  )).statusCode, 401);

  const uuidAsSecretRaw = encodeBody(samsaraRequestBody('samsara-uuid-secret'));
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    uuidAsSecretRaw,
    { 'x-samsara-signature': sign(tenantA, uuidAsSecretRaw) },
  )).statusCode, 401);

  const wrongProviderRaw = encodeBody(samsaraRequestBody('samsara-wrong-provider'));
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${geotabConnectionA}`,
    wrongProviderRaw,
    { 'x-samsara-signature': sign(geotabSecret, wrongProviderRaw) },
  )).statusCode, 403);

  const noEventIdRaw = encodeBody({ eventType: 'geofence_entry', vehicleId: vehicleA });
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    noEventIdRaw,
    { 'x-samsara-signature': sign(samsaraSecret, noEventIdRaw) },
  )).statusCode, 401);

  const unboundBody = samsaraRequestBody('samsara-unbound', vehicleB, tenantB);
  const unboundRaw = encodeBody(unboundBody);
  assert.equal((await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    unboundRaw,
    { 'x-samsara-signature': sign(samsaraSecret, unboundRaw) },
  )).statusCode, 403);

  assert.equal((await request(
    '/api/v1/connectors/webhooks/samsara',
    samsaraRequestBody('samsara-legacy-url'),
    { 'x-samsara-signature': sign(samsaraSecret, encodeBody(samsaraRequestBody('samsara-legacy-url'))) },
  )).statusCode, 401);

  await db.query('UPDATE connections SET enabled = FALSE WHERE id = $1', [teltonikaConnectionA]);
  const disabledPacket = buildTeltonikaPacket(imeiA, 1_791_456_300_000);
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    disabledPacket,
    { 'x-teltonika-signature': sign(teltonikaSecret, disabledPacket) },
    'application/octet-stream',
  )).statusCode, 403);
  await db.query('UPDATE connections SET enabled = TRUE WHERE id = $1', [teltonikaConnectionA]);

  await db.query('UPDATE connections SET enabled = FALSE WHERE id = $1', [ruptelaConnectionA]);
  const disabledRuptelaPacket = buildRuptelaPacket(imeiA, 1_791_456_300);
  assert.equal((await request(
    `/api/v1/telematics/ingress/ruptela/${ruptelaConnectionA}`,
    disabledRuptelaPacket,
    { 'x-ruptela-signature': sign(ruptelaSecret, disabledRuptelaPacket) },
    'application/octet-stream',
  )).statusCode, 403);
  await db.query('UPDATE connections SET enabled = TRUE WHERE id = $1', [ruptelaConnectionA]);

  const hardwareMissingSignaturePacket = buildTeltonikaPacket(imeiA, 1_791_456_300_010);
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    hardwareMissingSignaturePacket,
    {},
    'application/octet-stream',
  )).statusCode, 401);
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    hardwareMissingSignaturePacket,
    { 'x-teltonika-signature': '' },
    'application/octet-stream',
  )).statusCode, 401);
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    hardwareMissingSignaturePacket,
    { 'x-teltonika-signature': sign('wrong-hardware-secret', hardwareMissingSignaturePacket) },
    'application/octet-stream',
  )).statusCode, 401);
  const untamperedPacket = buildTeltonikaPacket(imeiA, 1_791_456_300_011);
  const tamperedPacket = buildTeltonikaPacket(imeiA, 1_791_456_300_012);
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    tamperedPacket,
    { 'x-teltonika-signature': sign(teltonikaSecret, untamperedPacket) },
    'application/octet-stream',
  )).statusCode, 401);
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    hardwareMissingSignaturePacket,
    { 'x-teltonika-signature': sign(tenantA, hardwareMissingSignaturePacket) },
    'application/octet-stream',
  )).statusCode, 401, 'a tenant UUID used as the HMAC secret is not accepted');
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${samsaraConnectionA}`,
    hardwareMissingSignaturePacket,
    { 'x-teltonika-signature': sign(samsaraSecret, hardwareMissingSignaturePacket) },
    'application/octet-stream',
  )).statusCode, 403, 'a Samsara connection cannot authenticate a Teltonika route');
  assert.equal((await request(
    '/api/v1/telematics/ingress/teltonika',
    hardwareMissingSignaturePacket,
    { 'x-telematics-secret': tenantA },
    'application/octet-stream',
  )).statusCode, 401, 'legacy connection-less hardware URLs fail closed');
  await db.query("UPDATE connections SET status = 'disconnected' WHERE id = $1", [teltonikaConnectionA]);
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    hardwareMissingSignaturePacket,
    { 'x-teltonika-signature': sign(teltonikaSecret, hardwareMissingSignaturePacket) },
    'application/octet-stream',
  )).statusCode, 403);
  await db.query("UPDATE connections SET status = 'connected' WHERE id = $1", [teltonikaConnectionA]);

  await db.query("UPDATE connections SET status = 'disconnected' WHERE id = $1", [geotabConnectionA]);
  const disconnectedBody = { results: [{ id: 'geotab-disconnected', device: { id: vehicleA }, status: 'enter' }] };
  assert.equal((await request(
    `/api/v1/connectors/webhooks/geotab/${geotabConnectionA}`,
    disconnectedBody,
    { authorization: `Bearer ${geotabSecret}` },
  )).statusCode, 403);
  await db.query("UPDATE connections SET status = 'connected' WHERE id = $1", [geotabConnectionA]);

  assert.deepEqual(await snapshots(), initial, 'rejected connector and hardware requests must leave all scoped rows unchanged');

  const validBody = samsaraRequestBody('samsara-valid-1');
  const validRaw = encodeBody(validBody);
  const validResponse = await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    validRaw,
    { 'x-samsara-signature': sign(samsaraSecret, validRaw), 'x-company-id': tenantB },
  );
  assert.equal(validResponse.statusCode, 200, validResponse.body);
  const afterValidConnector = await snapshots();
  assert.equal(afterValidConnector.loadStatus, 'in_transit');
  assert.equal(afterValidConnector.stopStatus, 'arrived');
  assert.equal(afterValidConnector.receiptsA, initial.receiptsA + 1);
  assert.equal(afterValidConnector.eventsA, initial.eventsA + 1);
  assert.equal(afterValidConnector.receiptsB, initial.receiptsB);
  assert.equal(afterValidConnector.eventsB, initial.eventsB);

  const replay = await request(
    `/api/v1/connectors/webhooks/samsara/${samsaraConnectionA}`,
    validRaw,
    { 'x-samsara-signature': sign(samsaraSecret, validRaw) },
  );
  assert.equal(replay.statusCode, 401);
  assert.deepEqual(await snapshots(), afterValidConnector, 'a replay cannot repeat a load/stop transition or event intent');

  const integrationBody = { eventType: 'vehicle_updated', eventId: 'samsara-integration-1' };
  const integrationRaw = encodeBody(integrationBody);
  assert.equal((await request(
    `/api/v1/integrations/webhooks/samsara/${samsaraConnectionA}`,
    integrationRaw,
    { 'x-samsara-signature': sign(samsaraSecret, integrationRaw) },
  )).statusCode, 200);
  assert.equal((await request(
    `/api/v1/integrations/webhooks/samsara/${samsaraConnectionA}`,
    integrationRaw,
    { 'x-samsara-signature': sign(samsaraSecret, integrationRaw) },
  )).statusCode, 401);

  const integrationGeotabBody = {
    results: [{ id: 'geotab-integration-1', device: { id: vehicleA }, latitude: 46, longitude: 15 }],
  };
  assert.equal((await request(
    `/api/v1/integrations/webhooks/geotab/${geotabConnectionA}`,
    integrationGeotabBody,
    { authorization: `Bearer ${geotabSecret}` },
  )).statusCode, 200);
  assert.equal((await request(
    `/api/v1/integrations/webhooks/geotab/${geotabConnectionA}`,
    integrationGeotabBody,
    { authorization: `Bearer ${geotabSecret}` },
  )).statusCode, 401);

  const geotabBody = {
    results: [
      { id: 'geotab-batch-1', device: { id: vehicleA }, status: 'enter', latitude: 46, longitude: 15 },
      { id: 'geotab-batch-2', device: { id: vehicleA }, status: 'leave', latitude: 46, longitude: 15 },
    ],
  };
  const geotabResponse = await request(
    `/api/v1/connectors/webhooks/geotab/${geotabConnectionA}`,
    geotabBody,
    { authorization: `Bearer ${geotabSecret}` },
  );
  assert.equal(geotabResponse.statusCode, 200, geotabResponse.body);
  assert.equal(await countRows(
    'SELECT count(*) FROM webhook_event_receipts WHERE tenant_id = $1 AND connection_id = $2 AND provider_event_id = ANY($3::text[])',
    [tenantA, geotabConnectionA, ['geotab-batch-1', 'geotab-batch-2']],
  ), 2, 'every Geotab record in a batch receives a replay receipt');
  assert.equal((await request(
    `/api/v1/connectors/webhooks/geotab/${geotabConnectionA}`,
    geotabBody,
    { authorization: `Bearer ${geotabSecret}` },
  )).statusCode, 401, 'a duplicate Geotab record batch cannot repeat its event intents');

  const beforeHardwareIdentityChecks = await snapshots();
  const validPacket = buildTeltonikaPacket(imeiA, 1_791_456_300_001);
  const hardwareResponse = await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    validPacket,
    { 'x-teltonika-signature': sign(teltonikaSecret, validPacket), 'x-company-id': tenantB },
    'application/octet-stream',
  );
  assert.equal(hardwareResponse.statusCode, 401, hardwareResponse.body);
  assert.match(hardwareResponse.body, /Stable provider event identity is required/);
  const afterMissingHardwareIdentity = await snapshots();
  assert.deepEqual(afterMissingHardwareIdentity, beforeHardwareIdentityChecks,
    'a valid signature cannot authorize binary telemetry when the codec has no stable event sequence');

  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    validPacket,
    { 'x-teltonika-signature': sign(teltonikaSecret, validPacket) },
    'application/octet-stream',
  )).statusCode, 401, 'binary payloads without provider sequence identity fail closed');

  const equivalentHexPacket = Buffer.from(validPacket.toString('hex'));
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    equivalentHexPacket,
    { 'x-teltonika-signature': sign(teltonikaSecret, equivalentHexPacket) },
    'text/plain',
  )).statusCode, 401, 're-serialized byte-equivalent codec records still fail closed without provider identity');
  assert.deepEqual(await snapshots(), beforeHardwareIdentityChecks,
    'all binary requests without stable identity leave receipts, telemetry, and events unchanged');

  const unboundPacket = buildTeltonikaPacket(imeiB, 1_791_456_300_002);
  assert.equal((await request(
    `/api/v1/telematics/ingress/teltonika/${teltonikaConnectionA}`,
    unboundPacket,
    { 'x-teltonika-signature': sign(teltonikaSecret, unboundPacket) },
    'application/octet-stream',
  )).statusCode, 403, 'a valid connection cannot write a device owned by another tenant');

  const validRuptelaPacket = buildRuptelaPacket(imeiA, 1_791_456_301);
  const ruptelaResponse = await request(
    `/api/v1/telematics/ingress/ruptela/${ruptelaConnectionA}`,
    validRuptelaPacket,
    { 'x-ruptela-signature': sign(ruptelaSecret, validRuptelaPacket) },
    'application/octet-stream',
  );
  assert.equal(ruptelaResponse.statusCode, 401, ruptelaResponse.body);
  assert.match(ruptelaResponse.body, /Stable provider event identity is required/);
  assert.equal((await request(
    `/api/v1/telematics/ingress/ruptela/${ruptelaConnectionA}`,
    validRuptelaPacket,
    { 'x-ruptela-signature': sign(ruptelaSecret, validRuptelaPacket) },
    'application/octet-stream',
  )).statusCode, 401, 'a repeated signed Ruptela packet without provider identity still fails closed');
  const equivalentRuptelaHexPacket = Buffer.from(validRuptelaPacket.toString('hex'));
  assert.equal((await request(
    `/api/v1/telematics/ingress/ruptela/${ruptelaConnectionA}`,
    equivalentRuptelaHexPacket,
    { 'x-ruptela-signature': sign(ruptelaSecret, equivalentRuptelaHexPacket) },
    'text/plain',
  )).statusCode, 401, 're-serialized Ruptela records fail closed without provider identity');
  assert.deepEqual(await snapshots(), beforeHardwareIdentityChecks,
    'Ruptela codec packets without a stable sequence leave tenant state unchanged');

  const validGenericBody = {
    companyId: tenantB,
    records: [{
      eventId: 'generic-event-1',
      device_imei: imeiA,
      timestamp: '2026-10-08T10:15:00.000Z',
      latitude: 46.056,
      longitude: 15.505,
      speed_kmh: 42,
    }],
  };
  const validGenericRaw = encodeBody(validGenericBody);
  const missingGenericIdRaw = encodeBody({
    records: [{ device_imei: imeiA, timestamp: '2026-10-08T10:14:00.000Z' }],
  });
  const beforeMissingGenericId = await snapshots();
  assert.equal((await request(
    `/api/v1/telematics/ingress/generic/${genericConnectionA}`,
    missingGenericIdRaw,
    { 'x-generic-signature': sign(genericSecret, missingGenericIdRaw) },
  )).statusCode, 401, 'generic JSON records require an explicit provider event ID');
  assert.deepEqual(await snapshots(), beforeMissingGenericId,
    'generic records without stable event identity fail before database writes');
  const beforeValidGeneric = await snapshots();
  const genericResponse = await request(
    `/api/v1/telematics/ingress/generic/${genericConnectionA}`,
    validGenericRaw,
    { 'x-generic-signature': sign(genericSecret, validGenericRaw), 'x-company-id': tenantB },
  );
  assert.equal(genericResponse.statusCode, 200, genericResponse.body);
  const afterValidGeneric = await snapshots();
  assert.equal(afterValidGeneric.readingsA, beforeValidGeneric.readingsA + 1);
  assert.equal(afterValidGeneric.readingsB, beforeValidGeneric.readingsB);
  assert.equal(afterValidGeneric.receiptsA, beforeValidGeneric.receiptsA + 1);
  assert.equal(afterValidGeneric.eventsA, beforeValidGeneric.eventsA + 1);
  assert.equal(await countRows(
    'SELECT count(*) FROM webhook_event_receipts WHERE tenant_id = $1 AND connection_id = $2 AND provider_event_id = $3',
    [tenantA, genericConnectionA, 'generic-event-1'],
  ), 1);
  assert.equal((await request(
    `/api/v1/telematics/ingress/generic/${genericConnectionA}`,
    validGenericRaw,
    { 'x-generic-signature': sign(genericSecret, validGenericRaw) },
  )).statusCode, 401, 'generic JSON event IDs enforce replay rejection');
  assert.deepEqual(await snapshots(), afterValidGeneric);

  const faultBody = {
    records: [{
      eventId: 'generic-event-fault',
      device_imei: imeiA,
      timestamp: '2026-10-08T10:16:00.000Z',
      latitude: 46.057,
      longitude: 15.506,
      speed_kmh: 40,
    }],
  };
  const faultRaw = encodeBody(faultBody);
  await db.query(`
    CREATE OR REPLACE FUNCTION public_ingress_http_fail_outbox_fn() RETURNS trigger AS $$
    BEGIN
      IF NEW.event_name = 'telematics.provider_event.accepted' THEN
        RAISE EXCEPTION 'injected provider event outbox failure';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  await db.query(`
    CREATE TRIGGER public_ingress_http_fail_outbox
    BEFORE INSERT ON event_outbox
    FOR EACH ROW EXECUTE FUNCTION public_ingress_http_fail_outbox_fn()
  `);
  const beforeInjectedFailure = await snapshots();
  const faultResponse = await request(
    `/api/v1/telematics/ingress/generic/${genericConnectionA}`,
    faultRaw,
    { 'x-generic-signature': sign(genericSecret, faultRaw) },
  );
  assert.equal(faultResponse.statusCode, 500);
  await db.query('DROP TRIGGER IF EXISTS public_ingress_http_fail_outbox ON event_outbox');
  await db.query('DROP FUNCTION IF EXISTS public_ingress_http_fail_outbox_fn()');
  assert.deepEqual(await snapshots(), beforeInjectedFailure, 'a failure after receipt claim rolls back receipt and business writes');

  const final = await snapshots();
  assert.equal(final.readingsA, afterValidGeneric.readingsA);
  assert.equal(final.readingsB, initial.readingsB);
});
