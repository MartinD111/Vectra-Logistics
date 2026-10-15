import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

type LoadParent = { filename?: string } | null;
type ModuleApi = {
  _load: (request: string, parent: LoadParent, isMain: boolean) => unknown;
};
type ApiCall = { path: string; method: string; body?: unknown };

const moduleApi = require('node:module') as ModuleApi;
const originalLoad = moduleApi._load;
const calls: ApiCall[] = [];
let responseValue: unknown;
let requestError: Error | null = null;

moduleApi._load = function loadFleetApiDependencies(request, parent, isMain) {
  const parentFilename = parent?.filename?.replace(/\\/g, '/') ?? '';
  if (parentFilename.endsWith('/lib/api/fleet.api.ts') && request === './client') {
    return {
      apiFetch: async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
        calls.push({ path, method, body });
        if (requestError) throw requestError;
        return responseValue as T;
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { fleetApi } = require('./fleet.api') as typeof import('./fleet.api');
moduleApi._load = originalLoad;

test('lists drivers and vehicles from canonical versioned Fleet paths', async () => {
  calls.length = 0;
  responseValue = [];

  await Promise.all([fleetApi.listDrivers(), fleetApi.listVehicles()]);

  assert.deepEqual(calls, [
    { path: '/api/v1/fleet/drivers', method: 'GET', body: undefined },
    { path: '/api/v1/fleet/vehicles', method: 'GET', body: undefined },
  ]);
});

test('creates drivers and vehicles with the DTO payloads unchanged', async () => {
  calls.length = 0;
  responseValue = {};
  const driver = { first_name: 'Ada', last_name: 'Lovelace', phone: '+386123456', license_number: 'D-1' };
  const vehicle = {
    license_plate: 'LJ-123',
    vehicle_type: 'Curtainsider',
    max_weight_kg: 18000,
    max_volume_m3: 90,
    max_pallets: 33,
  };

  await fleetApi.createDriver(driver);
  await fleetApi.createVehicle(vehicle);

  assert.deepEqual(calls, [
    { path: '/api/v1/fleet/drivers', method: 'POST', body: driver },
    { path: '/api/v1/fleet/vehicles', method: 'POST', body: vehicle },
  ]);
});

test('deletes drivers and vehicles from canonical versioned Fleet paths', async () => {
  calls.length = 0;
  responseValue = undefined;

  await fleetApi.deleteDriver('driver-1');
  await fleetApi.deleteVehicle('vehicle-1');

  assert.deepEqual(calls, [
    { path: '/api/v1/fleet/drivers/driver-1', method: 'DELETE', body: undefined },
    { path: '/api/v1/fleet/vehicles/vehicle-1', method: 'DELETE', body: undefined },
  ]);
});

test('gets the authoritative overview from its canonical versioned path and preserves its response', async () => {
  calls.length = 0;
  const overview = {
    generated_at: '2026-10-15T10:00:00.000Z',
    summary: { vehicles: 1, drivers: 0, operational_vehicles: 0, attention_vehicles: 0 },
    vehicles: [],
    drivers: [],
  };
  responseValue = overview;

  assert.equal(await fleetApi.getOverview(), overview);
  assert.deepEqual(calls, [{ path: '/api/v1/fleet/overview', method: 'GET', body: undefined }]);
});

test('preserves Fleet API errors for the Profile UI to report', async () => {
  calls.length = 0;
  const failure = new Error('Fleet unavailable');
  requestError = failure;

  await assert.rejects(fleetApi.listDrivers(), (error) => error === failure);

  requestError = null;
});

test('keeps one tenant-gated overview query with native refetch state', () => {
  const hookSource = readFileSync(resolve(__dirname, '../hooks/useFleet.ts'), 'utf8');

  assert.match(hookSource, /overview:\s*\['fleet-overview'\] as const/);
  assert.match(hookSource, /queryKey:\s*qk\.overview/);
  assert.match(hookSource, /queryFn:\s*fleetApi\.getOverview/);
  assert.match(hookSource, /enabled:\s*enabled && !!user\?\.company_id/);
  assert.match(hookSource, /refetchInterval:\s*20_000/);
  assert.match(hookSource, /staleTime:\s*10_000/);
  assert.match(hookSource, /return useQuery\(/);
});
