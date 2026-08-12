import assert from 'node:assert';
import { filterValidLoads } from './LiveTrackingMap';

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

console.log('LiveTrackingMap unit tests passed successfully!');
