import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFleetHealthVitals,
  getExceptionsDisplayState,
  getTelematicsDisplayState,
} from './FleetHealthWidget';
import type { TelematicsVehicle } from '@/lib/api/fleet.api';

test('computeFleetHealthVitals accurately aggregates fleet health vitals', () => {
  const mockVehicles: TelematicsVehicle[] = [
    {
      id: 'v1',
      plate: 'LJ-101',
      driver_name: 'Marko',
      provider: 'teltonika',
      trip_status: 'in_transit',
      position: { lat: 46.0, lng: 14.5 },
      speed_kmh: 80,
      fuel_pct: 12, // Low fuel (<15%)
      safetyScore: 80,
      fuel_rate_lh: 28.0,
      rpm: 1400,
      coolant_temp_c: 88,
      is_idling: false,
      idle_duration_min: 0,
      odometer_km: 150000,
      route: null,
      aetr: {
        continuous_drive_min: 120,
        daily_drive_min: 240,
        weekly_drive_min: 1200,
        remaining_continuous_min: 150,
        remaining_daily_min: 300,
        next_rest: 'break_45min',
        status: 'ok',
      },
    },
    {
      id: 'v2',
      plate: 'ZG-202',
      driver_name: 'Ivan',
      provider: 'ruptela',
      trip_status: 'idle',
      position: { lat: 45.8, lng: 16.0 },
      speed_kmh: 0,
      fuel_pct: 75,
      safetyScore: 90,
      fuel_rate_lh: 2.1,
      rpm: 600,
      coolant_temp_c: 85,
      is_idling: true,
      idle_duration_min: 22, // Active idle (>15m)
      odometer_km: 98000,
      route: null,
      aetr: {
        continuous_drive_min: 45,
        daily_drive_min: 180,
        weekly_drive_min: 900,
        remaining_continuous_min: 225,
        remaining_daily_min: 360,
        next_rest: 'break_45min',
        status: 'ok',
      },
    },
    {
      id: 'v3',
      plate: 'MB-303',
      driver_name: 'Peter',
      provider: 'teltonika',
      trip_status: 'in_transit',
      position: { lat: 46.5, lng: 15.6 },
      speed_kmh: 65,
      fuel_pct: 8, // Low fuel (<15%)
      safetyScore: null,
      fuel_rate_lh: 29.5,
      rpm: 1350,
      coolant_temp_c: 90,
      is_idling: false,
      idle_duration_min: 0,
      odometer_km: 210000,
      route: null,
      aetr: {
        continuous_drive_min: 90,
        daily_drive_min: 270,
        weekly_drive_min: 1500,
        remaining_continuous_min: 180,
        remaining_daily_min: 270,
        next_rest: 'break_45min',
        status: 'ok',
      },
    },
  ];

  const mockExceptions = [
    {
      severity: 'critical',
      kind: 'engine_fault',
      detail: { plate: 'MB-303', code: 'SPN 100 FMI 1' },
    },
    {
      severity: 'warning',
      kind: 'border_delay',
      detail: { plate: 'LJ-101' },
    },
  ];

  const vitals = computeFleetHealthVitals(mockVehicles, mockExceptions);

  // Assertions:
  // 1. Critical DTCs count should reflect critical engine exceptions
  assert.equal(vitals.criticalDtcCount, 1);
  assert.deepEqual(vitals.criticalDtcPlates, ['MB-303']);

  // 2. Low Fuel (<15%) should count LJ-101 (12%) and MB-303 (8%)
  assert.equal(vitals.lowFuelCount, 2);
  assert.equal(vitals.lowFuelVehicles[0].plate, 'LJ-101');
  assert.equal(vitals.lowFuelVehicles[0].fuel_pct, 12);
  assert.equal(vitals.lowFuelVehicles[1].plate, 'MB-303');
  assert.equal(vitals.lowFuelVehicles[1].fuel_pct, 8);

  // 3. Active Idling (>15m) should count ZG-202 (22m)
  assert.equal(vitals.activeIdleCount, 1);
  assert.equal(vitals.activeIdleVehicles[0].plate, 'ZG-202');
  assert.equal(vitals.activeIdleVehicles[0].idle_duration_min, 22);

  // 4. Total vehicles
  assert.equal(vitals.totalVehicles, 3);
  assert.equal(vitals.safetyAverage, 85);
  assert.equal(vitals.safetyTier, 'blue');
});

test('missing readings and scores stay unavailable instead of becoming reassuring zeros', () => {
  const vitals = computeFleetHealthVitals([]);

  assert.equal(vitals.lowFuelCount, null);
  assert.equal(vitals.activeIdleCount, null);
  assert.equal(vitals.safetyAverage, null);
  assert.equal(vitals.safetyTier, null);
});

test('telematics state distinguishes loading, errors, demo, empty and live snapshots', () => {
  const vehicle = {};

  assert.equal(getTelematicsDisplayState(true, false), 'loading');
  assert.equal(getTelematicsDisplayState(false, true), 'error');
  assert.equal(getTelematicsDisplayState(false, false), 'unavailable');
  assert.equal(getTelematicsDisplayState(false, false, { demo: true, vehicles: [vehicle] }), 'demo');
  assert.equal(getTelematicsDisplayState(false, false, { demo: false, vehicles: [] }), 'empty');
  assert.equal(getTelematicsDisplayState(false, false, { demo: false, vehicles: [vehicle] }), 'live');
});

test('exception state distinguishes loading, errors, unavailable, empty and populated results', () => {
  assert.equal(getExceptionsDisplayState(true, false), 'loading');
  assert.equal(getExceptionsDisplayState(false, true), 'error');
  assert.equal(getExceptionsDisplayState(false, false), 'unavailable');
  assert.equal(getExceptionsDisplayState(false, false, []), 'empty');
  assert.equal(getExceptionsDisplayState(false, false, [{ kind: 'engine_fault' }]), 'available');
});
