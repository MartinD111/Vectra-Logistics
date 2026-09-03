import assert from 'node:assert';
import {
  escapeHtml,
  filterValidLoads,
  resolveStopCoordinates,
  classifyCorridorLegs,
  filterUnlocatedLoads,
  SequencedStop,
} from './tracking.utils';

console.log('Running tracking.utils unit tests...');

// 1. escapeHtml tests (Security threat T-67-01: DOM/XSS injection mitigation)
assert.strictEqual(
  escapeHtml('<script>alert(1)</script>'),
  '&lt;script&gt;alert(1)&lt;/script&gt;',
  'Script tags must be escaped'
);
assert.strictEqual(
  escapeHtml('"><img src=x onerror=alert(1)>'),
  '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;',
  'Attributes and tags must be escaped'
);
assert.strictEqual(escapeHtml("Driver's Load & 'Special'"), 'Driver&#39;s Load &amp; &#39;Special&#39;');
assert.strictEqual(escapeHtml(''), '');

// 2. filterValidLoads tests
const testLoads = [
  { id: '1', coordinates: { lat: 45.5, lng: 13.7 } },
  { id: '2', coordinates: { lat: null as any, lng: 13.7 } },
  { id: '3', coordinates: { lat: NaN, lng: 13.7 } },
  { id: '4', coordinates: undefined },
  { id: '5', coordinates: { lat: '45.5' as any, lng: 13.7 } },
  { id: '6', coordinates: { lat: 95.0, lng: 13.7 } }, // out of range lat > 90
  { id: '7', coordinates: { lat: -45.0, lng: 195.0 } }, // out of range lng > 180
  { id: '8', coordinates: { lat: -45.0, lng: -185.0 } }, // out of range lng < -180
];
const valid = filterValidLoads(testLoads);
assert.strictEqual(valid.length, 1, 'Only 1 load with valid in-range coordinates should pass');
assert.strictEqual(valid[0].id, '1');
assert.strictEqual(filterValidLoads([]).length, 0);
assert.strictEqual(filterValidLoads(null as any).length, 0);

// 3. resolveStopCoordinates tests
// Provided valid coords
const stopWithCoords = {
  address: 'Unknown Road 12',
  location_name: 'Custom Depot',
  coordinates: { lat: 46.12, lng: 14.8 },
};
const res1 = resolveStopCoordinates(stopWithCoords);
assert.deepStrictEqual(res1, { lat: 46.12, lng: 14.8 });

// Hub fallback match: Munich
const stopMunich = {
  address: 'Munich Hub, DE',
  location_name: 'Logistics Terminal Munchen',
};
const resMunich = resolveStopCoordinates(stopMunich);
assert.ok(resMunich !== null, 'Munich hub should resolve');
assert.strictEqual(resMunich?.lat, 48.135);
assert.strictEqual(resMunich?.lng, 11.582);

// Hub fallback match: Koper
const stopKoper = {
  address: 'Vojkovo Nabrezje 38',
  location_name: 'Port of Koper Container Depot',
};
const resKoper = resolveStopCoordinates(stopKoper);
assert.ok(resKoper !== null, 'Koper hub should resolve');
assert.strictEqual(resKoper?.lat, 45.548);
assert.strictEqual(resKoper?.lng, 13.730);

// Unresolvable
const stopUnknown = {
  address: 'Some unknown road in the woods',
  location_name: 'Hidden Warehouse',
};
assert.strictEqual(resolveStopCoordinates(stopUnknown), null);

// 4. classifyCorridorLegs tests
const stops: SequencedStop[] = [
  {
    id: 's1',
    sequence_index: 1,
    stop_type: 'pickup',
    status: 'departed',
    location_name: 'Port of Koper',
    address: 'Koper',
    coordinates: { lat: 45.548, lng: 13.730 },
  },
  {
    id: 's2',
    sequence_index: 2,
    stop_type: 'delivery',
    status: 'pending',
    location_name: 'Ljubljana Distribution Hub',
    address: 'Ljubljana',
    coordinates: { lat: 46.056, lng: 14.505 },
  },
  {
    id: 's3',
    sequence_index: 3,
    stop_type: 'delivery',
    status: 'pending',
    location_name: 'Munich Terminal',
    address: 'Munich',
    coordinates: { lat: 48.135, lng: 11.582 },
  },
];

// Test with vehicle position between stop 1 and stop 2
const vehiclePos = { lat: 45.8, lng: 14.1 };
const legsWithVehicle = classifyCorridorLegs(stops, vehiclePos);
// Should have: s1 -> vehicle (active), vehicle -> s2 (active), s2 -> s3 (upcoming)
assert.strictEqual(legsWithVehicle.length, 3, 'Should produce 3 legs');
assert.strictEqual(legsWithVehicle[0].status, 'active');
assert.strictEqual(legsWithVehicle[0].color, '#3b82f6');
assert.strictEqual(legsWithVehicle[1].status, 'active');
assert.strictEqual(legsWithVehicle[2].status, 'upcoming');
assert.strictEqual(legsWithVehicle[2].color, '#cbd5e1');

// Test without vehicle position
const legsWithoutVehicle = classifyCorridorLegs(stops, null);
// s1 -> s2 (active because s1 is departed and s2 is pending), s2 -> s3 (upcoming)
assert.strictEqual(legsWithoutVehicle.length, 2);
assert.strictEqual(legsWithoutVehicle[0].status, 'active');
assert.strictEqual(legsWithoutVehicle[1].status, 'upcoming');

// 5. filterUnlocatedLoads tests
const loads = [
  {
    id: 'load-active-no-coords',
    props: {
      status: 'in_transit',
      load_number: 'LD-100',
    },
  },
  {
    id: 'load-active-with-coords',
    props: {
      status: 'dispatched',
      load_number: 'LD-200',
      coordinates: { lat: 45.0, lng: 15.0 },
    },
  },
  {
    id: 'load-draft-no-coords',
    props: {
      status: 'draft',
      load_number: 'LD-300',
    },
  },
  {
    id: 'load-with-resolvable-stop',
    props: {
      status: 'assigned',
      load_number: 'LD-400',
    },
  },
];

const mockStops = [
  {
    id: 'st-400',
    props: {
      load: 'load-with-resolvable-stop',
      location_name: 'Munich Gateway',
      status: 'pending',
    },
  },
];

const unlocated = filterUnlocatedLoads(loads, mockStops);
assert.strictEqual(unlocated.length, 1, 'Only load-active-no-coords should be unlocated');
assert.strictEqual(unlocated[0].id, 'load-active-no-coords');

console.log('All tracking.utils unit tests passed successfully!');
