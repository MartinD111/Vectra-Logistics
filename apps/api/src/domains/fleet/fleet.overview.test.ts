import { afterEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { fleetRepository } from './fleet.repository';
import { fleetService } from './fleet.service';
import type { FleetOverviewVehicleRow } from './fleet.types';

afterEach(() => mock.restoreAll());

describe('Fleet overview', () => {
  test('repository scopes every evidence join to authenticated tenant and stable vehicle id', async () => {
    let sql = ''; let args: unknown[] = [];
    mock.method(db, 'query', async <T>(query: string, values?: unknown[]) => { sql = query; args = values ?? []; return { rows: [] as T[] }; });
    await fleetRepository.findFleetOverviewRows('tenant-a');
    assert.deepEqual(args, ['tenant-a']);
    assert.match(sql, /v\.company_id = \$1/);
    assert.match(sql, /company_id = \$1 AND vehicle_id = v\.id/g);
  });

  test('keeps tenant roster visible while unverified evidence cannot yield health or driver scores', async () => {
    const vehicle: FleetOverviewVehicleRow = {
      id: 'vehicle-a', company_id: 'tenant-a', license_plate: 'LJ-01', vehicle_type: 'truck', max_weight_kg: 1,
      max_volume_m3: 1, max_pallets: 1, created_at: new Date(), updated_at: new Date(), telemetry_timestamp: new Date(),
      telemetry_provenance: 'unverified', telemetry_fuel_pct: 70, telemetry_odometer_km: 100,
      telemetry_dtc_codes: [], maintenance_status: 'upcoming', maintenance_target_odometer_km: 200,
    };
    mock.method(fleetRepository, 'findFleetOverviewRows', async (companyId: string) => { assert.equal(companyId, 'tenant-a'); return [vehicle]; });
    mock.method(fleetRepository, 'findDriversByCompany', async () => [{ id: 'driver-a', company_id: 'tenant-a', first_name: 'A', last_name: 'B', phone: null, email: null, license_number: null, status: 'active', created_at: new Date(), updated_at: new Date() }]);
    const overview = await fleetService.getFleetOverview('tenant-a');
    assert.equal(overview.vehicles[0].health.percent, null);
    assert.equal(overview.vehicles[0].telemetry.provenance, 'unavailable');
    assert.equal(overview.drivers[0].safety.score, null);
    assert.equal(overview.drivers[0].warnings.count, null);
  });

  test('keeps the caller tenant roster while future verified telemetry cannot become operational', async () => {
    const now = new Date('2026-10-15T12:00:00.000Z').getTime();
    const callerVehicle: FleetOverviewVehicleRow = {
      id: 'vehicle-a', company_id: 'tenant-a', license_plate: 'LJ-01', vehicle_type: 'truck', max_weight_kg: 1,
      max_volume_m3: 1, max_pallets: 1, created_at: new Date(now), updated_at: new Date(now),
      telemetry_timestamp: new Date(now + 1), telemetry_provenance: 'verified_live', telemetry_fuel_pct: 70,
      telemetry_odometer_km: 100, telemetry_dtc_codes: [{ code: 'P1', severity: 'critical', active: true }],
      maintenance_status: 'overdue', maintenance_target_odometer_km: 200,
    };
    const otherTenantVehicle: FleetOverviewVehicleRow = { ...callerVehicle, id: 'vehicle-b', company_id: 'tenant-b', license_plate: 'MB-02' };
    const requestedCompanies: string[] = [];
    mock.method(Date, 'now', () => now);
    mock.method(fleetRepository, 'findFleetOverviewRows', async (companyId: string) => {
      requestedCompanies.push(companyId);
      return companyId === 'tenant-a' ? [callerVehicle] : [otherTenantVehicle];
    });
    mock.method(fleetRepository, 'findDriversByCompany', async (companyId: string) => {
      assert.equal(companyId, 'tenant-a');
      return [];
    });

    const overview = await fleetService.getFleetOverview('tenant-a');
    const vehicle = overview.vehicles[0];

    assert.deepEqual(requestedCompanies, ['tenant-a']);
    assert.equal(vehicle.id, 'vehicle-a');
    assert.equal(vehicle.company_id, 'tenant-a');
    assert.equal(vehicle.telemetry.provenance, 'unavailable');
    assert.match(vehicle.telemetry.reason ?? '', /future/i);
    assert.equal(vehicle.telemetry.fuel_pct, null);
    assert.equal(vehicle.telemetry.odometer_km, null);
    assert.equal(vehicle.diagnostics.provenance, 'unavailable');
    assert.deepEqual(vehicle.diagnostics.active_dtcs, []);
    assert.equal(vehicle.maintenance.provenance, 'unavailable');
    assert.equal(vehicle.maintenance.state, null);
    assert.equal(vehicle.health.state, 'unavailable');
    assert.equal(vehicle.health.percent, null);
    assert.equal(overview.summary.operational_vehicles, 0);
    assert.equal(overview.summary.attention_vehicles, 0);
  });
});
