import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { db } from '../core/db';
import { processMatchingJob } from './matchingJob';

const priorEngineUrl = process.env.MATCHING_ENGINE_URL;

afterEach(() => {
  mock.restoreAll();
  if (priorEngineUrl === undefined) delete process.env.MATCHING_ENGINE_URL;
  else process.env.MATCHING_ENGINE_URL = priorEngineUrl;
});

function mockShipmentAndVehicle(onPersist?: () => Promise<unknown>) {
  mock.method(db, 'query', async (sql: string) => {
    if (sql.includes('FROM shipments')) return { rows: [{ id: 'ship-1' }] };
    if (sql.includes('FROM vehicles')) return { rows: [{ id: 'veh-1', vehicle_type: 'van' }] };
    if (sql.includes('INTO assignment_scores')) {
      if (onPersist) return onPersist();
      return { rows: [] };
    }
    return { rows: [] };
  });
}

test('processMatchingJob skips cleanly when MATCHING_ENGINE_URL is unset', async () => {
  delete process.env.MATCHING_ENGINE_URL;
  const queryMock = mock.method(db, 'query', async () => ({ rows: [] }));

  await processMatchingJob({ id: 'job-1', data: { shipmentId: 'ship-1', vehicleId: 'veh-1' } });
  assert.equal(queryMock.mock.calls.length, 0);
});

test('processMatchingJob skips cleanly when /api/predict returns 404', async () => {
  process.env.MATCHING_ENGINE_URL = 'http://localhost:8000';
  mockShipmentAndVehicle();

  const err404 = new AxiosError('Request failed with status code 404', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 404,
    statusText: 'Not Found',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });
  mock.method(axios, 'post', async () => { throw err404; });

  await processMatchingJob({ id: 'job-2', data: { shipmentId: 'ship-1', vehicleId: 'veh-1' } });
});

test('processMatchingJob skips cleanly when assignment_scores table is absent (42P01)', async () => {
  process.env.MATCHING_ENGINE_URL = 'http://localhost:8000';
  mockShipmentAndVehicle(async () => {
    const err = new Error('relation "assignment_scores" does not exist') as Error & { code?: string };
    err.code = '42P01';
    throw err;
  });

  mock.method(axios, 'post', async () => ({
    status: 200,
    data: { score: 85, detour_pct: 4.2, recommendation: 'approve' },
  }));

  await processMatchingJob({ id: 'job-3', data: { shipmentId: 'ship-1', vehicleId: 'veh-1' } });
});

test('processMatchingJob still throws on non-404 matching engine errors', async () => {
  process.env.MATCHING_ENGINE_URL = 'http://localhost:8000';
  mockShipmentAndVehicle();

  const err500 = new AxiosError('Internal Server Error', 'ERR_BAD_RESPONSE', undefined, undefined, {
    status: 500,
    statusText: 'Internal Server Error',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });
  mock.method(axios, 'post', async () => { throw err500; });

  await assert.rejects(
    processMatchingJob({ id: 'job-4', data: { shipmentId: 'ship-1', vehicleId: 'veh-1' } }),
    /Python engine call failed: HTTP 500/,
  );
});
