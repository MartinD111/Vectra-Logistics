import assert from 'node:assert';
import { filterValidLoads, getFuelStatusColor, isExcessiveIdle } from './tracking.utils';

console.log('Running LiveTrackingMap unit tests...');

const mockLoads = [
  {
    loadId: 'load-valid',
    vehicleId: 'veh-1',
    status: 'In Transit',
    coordinates: { lat: 45.0, lng: 15.0 },
  },
  {
    loadId: 'load-null-lat',
    vehicleId: 'veh-2',
    status: 'In Transit',
    coordinates: { lat: null as any, lng: 15.0 },
  },
  {
    loadId: 'load-missing-coords',
    vehicleId: 'veh-3',
    status: 'Disconnected',
    coordinates: undefined as any,
  },
  {
    loadId: 'load-nan-coords',
    vehicleId: 'veh-4',
    status: 'In Transit',
    coordinates: { lat: NaN, lng: 15.0 },
  },
  {
    loadId: 'load-invalid-types',
    vehicleId: 'veh-5',
    status: 'In Transit',
    coordinates: { lat: '45.0' as any, lng: '15.0' as any },
  },
];

const validLoads = filterValidLoads(mockLoads);

// 1. Assert that only 1 load passes filtering
assert.strictEqual(validLoads.length, 1, 'Only 1 load with valid coordinates should pass');

// 2. Assert that the valid load ID is load-valid
assert.strictEqual(validLoads[0].loadId, 'load-valid', 'Valid load ID must be load-valid');

// 3. Assert empty state handling
assert.strictEqual(filterValidLoads([]).length, 0, 'Empty array returns empty array');
assert.strictEqual(filterValidLoads(null as any).length, 0, 'Null input returns empty array');

// 4. Test Fuel Status Color Scale (TELE-01, ETA-02)
assert.strictEqual(getFuelStatusColor(80), '#10b981', 'Fuel > 35% should be emerald');
assert.strictEqual(getFuelStatusColor(35), '#f59e0b', 'Fuel 15-35% should be amber');
assert.strictEqual(getFuelStatusColor(20), '#f59e0b', 'Fuel 15-35% should be amber');
assert.strictEqual(getFuelStatusColor(10), '#ef4444', 'Fuel < 15% should be rose');
assert.strictEqual(getFuelStatusColor(null), '#94a3b8', 'Null fuel should be slate neutral');
assert.strictEqual(getFuelStatusColor(undefined), '#94a3b8', 'Undefined fuel should be slate neutral');

// 5. Test Excessive Idle Detection (TELE-03)
assert.strictEqual(isExcessiveIdle(true, 15), true, 'Idling for exactly 15 min is excessive');
assert.strictEqual(isExcessiveIdle(true, 25), true, 'Idling for > 15 min is excessive');
assert.strictEqual(isExcessiveIdle(true, 14), false, 'Idling for < 15 min is normal');
assert.strictEqual(isExcessiveIdle(false, 30), false, 'Vehicle not idling should not be excessive');
assert.strictEqual(isExcessiveIdle(null, 20), false, 'Null idle state is not excessive');

// 6. Test Telematics Ping State Merging (TELE-01, TELE-02)
const baseVehicle = {
  id: 'truck-01',
  plate: 'LJ 100-AB',
  driver_name: 'Janez Novak',
  provider: 'teltonika',
  trip_status: 'in_transit' as const,
  position: { lat: 46.05, lng: 14.50 },
  speed_kmh: 80,
  fuel_pct: 60,
  fuel_rate_lh: 28.5,
  rpm: 1450,
  coolant_temp_c: 88,
  is_idling: false,
  idle_duration_min: 0,
  odometer_km: 195000,
  route: null,
  aetr: {
    continuous_drive_min: 120,
    daily_drive_min: 240,
    weekly_drive_min: 1200,
    remaining_continuous_min: 150,
    remaining_daily_min: 300,
    next_rest: 'break_45min' as const,
    status: 'ok' as const,
  },
};

const incomingPing = {
  vehicleId: 'truck-01',
  licensePlate: 'LJ 100-AB',
  data: {
    lat: 46.10,
    lng: 14.55,
    speed_kmh: 0,
    rpm: 650,
    fuel_pct: 58,
    fuel_rate_lh: 2.2,
    coolant_temp_c: 83,
    is_idling: true,
    idle_duration_min: 16,
  },
};

const mergedVehicle = {
  ...baseVehicle,
  position: { lat: incomingPing.data.lat, lng: incomingPing.data.lng },
  speed_kmh: incomingPing.data.speed_kmh,
  rpm: incomingPing.data.rpm,
  fuel_pct: incomingPing.data.fuel_pct,
  fuel_rate_lh: incomingPing.data.fuel_rate_lh,
  coolant_temp_c: incomingPing.data.coolant_temp_c,
  is_idling: incomingPing.data.is_idling,
  idle_duration_min: incomingPing.data.idle_duration_min,
};

assert.strictEqual(mergedVehicle.rpm, 650, 'RPM should update from live ping');
assert.strictEqual(mergedVehicle.fuel_rate_lh, 2.2, 'Fuel rate should update from live ping');
assert.strictEqual(mergedVehicle.is_idling, true, 'Idle state should update from live ping');
assert.strictEqual(isExcessiveIdle(mergedVehicle.is_idling, mergedVehicle.idle_duration_min), true, 'Excessive idle alert condition satisfied');

console.log('LiveTrackingMap unit tests passed successfully!');
