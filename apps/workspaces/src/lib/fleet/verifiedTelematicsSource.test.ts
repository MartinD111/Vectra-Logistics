import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TelematicsSnapshot } from '../api/fleet.api';
import type { Row, TelematicsDataMode } from '../miniProgram/blocks';
import { applyVerifiedTelematicsRows, loadVerifiedTelematicsRows } from './verifiedTelematicsSource';

function vehicle(id: string, plate: string) {
  return {
    id,
    plate,
    driver_name: `Driver ${id}`,
    provider: 'samsara',
    trip_status: 'in_transit' as const,
    position: { lat: 46.05, lng: 14.5 },
    speed_kmh: 62,
    fuel_pct: 71,
    rpm: 1200,
    coolant_temp_c: 88,
    is_idling: false,
    idle_duration_min: 0,
    odometer_km: 150000,
    tachograph_mode: 'drive' as const,
    route: null,
    aetr: {
      continuous_drive_min: 30,
      daily_drive_min: 120,
      weekly_drive_min: 800,
      remaining_continuous_min: 240,
      remaining_daily_min: 420,
      next_rest: 'break_45min' as const,
      status: 'ok' as const,
    },
  };
}

const liveSnapshot: TelematicsSnapshot = {
  demo: false,
  provider: 'samsara',
  vehicles: [vehicle('1', 'LJ-111'), vehicle('2', 'ZG-222'), vehicle('3', 'LJ-333')],
};

const options = { limit: 10, vehicleFilter: '' };

test('demo telemetry is blocked and cannot become program input', async () => {
  const result = await loadVerifiedTelematicsRows(
    'fleet_vitals_live',
    async () => ({ ...liveSnapshot, demo: true }),
    options,
  );
  let cleared = 0;
  let rowsSet = false;

  applyVerifiedTelematicsRows(result, () => { rowsSet = true; }, () => { cleared++; });

  assert.equal(result.state, 'demo');
  assert.deepEqual(result.rows, []);
  assert.equal(rowsSet, false);
  assert.equal(cleared, 1);
});

test('synthetic history modes are unavailable without calling any telematics endpoint', async () => {
  const modes: TelematicsDataMode[] = [
    'fuel_and_idle_history',
    'driver_safety_leaderboard',
    'dtc_fault_log',
  ];
  let snapshotCalls = 0;

  for (const mode of modes) {
    const result = await loadVerifiedTelematicsRows(mode, async () => {
      snapshotCalls++;
      return liveSnapshot;
    }, options);
    assert.equal(result.state, 'unsupported');
    assert.deepEqual(result.rows, []);
  }

  assert.equal(snapshotCalls, 0);
});

test('verified live vitals map, filter, and limit rows before they enter the runtime', async () => {
  const result = await loadVerifiedTelematicsRows(
    'fleet_vitals_live',
    async () => liveSnapshot,
    { limit: 1, vehicleFilter: 'lj-' },
  );

  assert.equal(result.state, 'ready');
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.rows[0], {
    vehicle_id: '1',
    plate: 'LJ-111',
    driver_name: 'Driver 1',
    speed_kmh: 62,
    fuel_pct: 71,
    rpm: 1200,
    is_idling: false,
    idle_duration_min: 0,
    odometer_km: 150000,
    tachograph_mode: 'drive',
  });

  let applied: Row[] = [];
  applyVerifiedTelematicsRows(result, (rows) => { applied = rows; }, () => assert.fail('live rows must not be cleared'));
  assert.deepEqual(applied, result.rows);
});

test('no matching live readings clear inputs instead of leaving old rows', async () => {
  const result = await loadVerifiedTelematicsRows(
    'fleet_vitals_live',
    async () => liveSnapshot,
    { limit: 10, vehicleFilter: 'not-a-plate' },
  );
  let cleared = false;

  applyVerifiedTelematicsRows(result, () => assert.fail('empty source must not set input'), () => { cleared = true; });

  assert.equal(result.state, 'empty');
  assert.equal(cleared, true);
});

test('snapshot fetch failures propagate so the view can show a retryable error', async () => {
  await assert.rejects(
    loadVerifiedTelematicsRows('fleet_vitals_live', async () => { throw new Error('network unavailable'); }, options),
    /network unavailable/,
  );
});
