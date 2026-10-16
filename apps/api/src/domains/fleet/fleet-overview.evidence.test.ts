import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveVehicleHealth, normalizeDiagnostics, normalizeMaintenance, normalizeTelemetryProvenance } from './fleet-overview.evidence';
import type { FleetOverviewVehicleRow } from './fleet.types';

const now = new Date('2026-10-15T12:00:00.000Z').getTime();
const row = (patch: Partial<FleetOverviewVehicleRow> = {}): FleetOverviewVehicleRow => ({
  id: 'vehicle-a', company_id: 'tenant-a', license_plate: 'LJ-01', vehicle_type: 'truck', max_weight_kg: 1,
  max_volume_m3: 1, max_pallets: 1, created_at: new Date(now), updated_at: new Date(now),
  telemetry_timestamp: new Date(now - 1_000), telemetry_provenance: 'verified_live', telemetry_fuel_pct: 10,
  telemetry_odometer_km: 100, telemetry_dtc_codes: [], maintenance_status: 'upcoming', maintenance_target_odometer_km: 200, ...patch,
});

describe('Fleet overview evidence policy', () => {
  test('keeps exact-now live, future unavailable, and non-operational provenance states distinct', () => {
    const exactNow = normalizeTelemetryProvenance('verified_live', new Date(now), now);
    const oneMillisecondFuture = normalizeTelemetryProvenance('verified_live', new Date(now + 1), now);
    const materiallyFuture = normalizeTelemetryProvenance('verified_live', new Date(now + 60 * 60_000), now);
    assert.equal(exactNow.provenance, 'live');
    assert.equal(oneMillisecondFuture.provenance, 'unavailable');
    assert.match(oneMillisecondFuture.reason ?? '', /future/i);
    assert.equal(materiallyFuture.provenance, 'unavailable');
    assert.match(materiallyFuture.reason ?? '', /future/i);
    assert.equal(normalizeTelemetryProvenance(null, null, now).provenance, 'empty');
    assert.equal(normalizeTelemetryProvenance('demo', new Date(now), now).provenance, 'demo');
    assert.equal(normalizeTelemetryProvenance('unverified', new Date(now), now).provenance, 'unavailable');
    assert.equal(normalizeTelemetryProvenance('verified_live', new Date(now - 31 * 60_000), now).provenance, 'stale');
  });

  test('derives bounded health only from fresh verified DTC and maintenance evidence', () => {
    const telemetry = normalizeTelemetryProvenance('verified_live', new Date(now), now);
    const diagnostics = normalizeDiagnostics([{ code: 'P1', severity: 'critical', active: true }], telemetry);
    const maintenance = normalizeMaintenance(row({ maintenance_status: 'overdue' }), telemetry);
    assert.deepEqual(deriveVehicleHealth(telemetry, diagnostics, maintenance).percent, 35);
  });

  test('rejects malformed, unknown, and resolved diagnostics plus non-comparable maintenance', () => {
    const telemetry = normalizeTelemetryProvenance('verified_live', new Date(now), now);
    assert.equal(normalizeDiagnostics([{ code: 'P1', severity: 'unknown', active: true }], telemetry).provenance, 'unavailable');
    assert.equal(normalizeDiagnostics([{ code: 'P1', severity: 'warning', active: false }], telemetry).active_dtcs.length, 0);
    assert.equal(normalizeMaintenance(row({ telemetry_odometer_km: null }), telemetry).provenance, 'unavailable');
  });

  test('does not derive diagnostics, maintenance, or health from future telemetry', () => {
    const telemetry = normalizeTelemetryProvenance('verified_live', new Date(now + 1), now);
    const diagnostics = normalizeDiagnostics([{ code: 'P1', severity: 'critical', active: true }], telemetry);
    const maintenance = normalizeMaintenance(row({ maintenance_status: 'overdue' }), telemetry);
    const health = deriveVehicleHealth(telemetry, diagnostics, maintenance);

    assert.equal(telemetry.provenance, 'unavailable');
    assert.equal(diagnostics.provenance, 'unavailable');
    assert.deepEqual(diagnostics.active_dtcs, []);
    assert.equal(maintenance.provenance, 'unavailable');
    assert.equal(maintenance.state, null);
    assert.deepEqual(health, {
      state: 'unavailable', percent: null, reason: 'Telemetry source timestamp is in the future',
      inputs: { active_dtcs: [], service_state: null },
    });
  });
});
