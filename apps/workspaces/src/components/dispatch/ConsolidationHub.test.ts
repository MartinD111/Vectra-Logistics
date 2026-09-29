import assert from 'node:assert';
import { arrayMove } from '@dnd-kit/sortable';
import {
  calculateCapacityPercent,
  getCapacityColor,
  buildPreviewRouteFromBundle,
  buildPreviewRouteFromSuggestion,
  LtlBundle,
  LtlSuggestion,
} from '../../lib/api/ltl.api';

console.log('Running ConsolidationHub unit tests...');

// 1. Test calculateCapacityPercent(used, max)
assert.strictEqual(calculateCapacityPercent(0, 24000), 0, 'Zero usage should be 0%');
assert.strictEqual(calculateCapacityPercent(-500, 24000), 0, 'Negative usage should be 0%');
assert.strictEqual(calculateCapacityPercent(12000, 0), 0, 'Zero max should be 0%');
assert.strictEqual(calculateCapacityPercent(12000, -100), 0, 'Negative max should be 0%');
assert.strictEqual(calculateCapacityPercent(12000, 24000), 50, 'Half usage should be 50%');
assert.strictEqual(calculateCapacityPercent(18000, 24000), 75, 'Usage should be 75%');
assert.strictEqual(calculateCapacityPercent(26400, 24000), 110, 'Over capacity should calculate >100%');

// 2. Test getCapacityColor(percent) thresholds (<70% emerald, 70%-90% amber, >90% rose)
const c0 = getCapacityColor(0);
assert.strictEqual(c0.text, 'text-emerald-500');
assert.strictEqual(c0.bg, 'bg-emerald-500');

const c69 = getCapacityColor(69.9);
assert.strictEqual(c69.text, 'text-emerald-500');
assert.strictEqual(c69.bg, 'bg-emerald-500');

const c70 = getCapacityColor(70);
assert.strictEqual(c70.text, 'text-amber-500');
assert.strictEqual(c70.bg, 'bg-amber-500');

const c85 = getCapacityColor(85);
assert.strictEqual(c85.text, 'text-amber-500');
assert.strictEqual(c85.bg, 'bg-amber-500');

const c90 = getCapacityColor(90);
assert.strictEqual(c90.text, 'text-amber-500');
assert.strictEqual(c90.bg, 'bg-amber-500');

const c90_1 = getCapacityColor(90.1);
assert.strictEqual(c90_1.text, 'text-rose-500');
assert.strictEqual(c90_1.bg, 'bg-rose-500');

const c115 = getCapacityColor(115);
assert.strictEqual(c115.text, 'text-rose-500');
assert.strictEqual(c115.bg, 'bg-rose-500');

// 3. Test arrayMove reordering for stateless stop sequencing
interface MockStop {
  id: string;
  name: string;
  sequence_index: number;
}

const initialStops: MockStop[] = [
  { id: 'stop-1', name: 'Origin', sequence_index: 1 },
  { id: 'stop-2', name: 'Detour Pickup', sequence_index: 2 },
  { id: 'stop-3', name: 'Destination', sequence_index: 3 },
];

// Drag stop at index 1 to index 0
const moved = arrayMove(initialStops, 1, 0).map((st, i) => ({
  ...st,
  sequence_index: i + 1,
}));

assert.strictEqual(moved[0].id, 'stop-2', 'stop-2 should now be at index 0');
assert.strictEqual(moved[0].sequence_index, 1, 'First stop sequence_index must be 1');
assert.strictEqual(moved[1].id, 'stop-1', 'stop-1 should now be at index 1');
assert.strictEqual(moved[1].sequence_index, 2, 'Second stop sequence_index must be 2');
assert.strictEqual(moved[2].id, 'stop-3', 'stop-3 should remain at index 2');
assert.strictEqual(moved[2].sequence_index, 3, 'Third stop sequence_index must be 3');

// 4. Test buildPreviewRouteFromBundle flags detour stops correctly
const mockBundle: LtlBundle = {
  bundle_id: 'bundle-xyz',
  shipment_ids: ['sh-1', 'sh-2'],
  stops: [
    {
      stop_type: 'pickup',
      location_name: 'Origin Hub',
      lat: 46.0569,
      lng: 14.5058,
      is_detour: false,
    },
    {
      stop_type: 'pickup',
      location_name: 'Secondary Pickup',
      lat: 46.236,
      lng: 14.355,
      is_detour: true,
    },
    {
      stop_type: 'delivery',
      location_name: 'Final Destination',
      lat: 48.2082,
      lng: 16.3738,
      is_detour: false,
    },
  ],
  metrics: {
    total_revenue: 1200,
    operating_cost: 450,
    margin_eur: 750,
    total_distance: 380,
    detour_pct: 12.5,
  },
};

const bundlePreview = buildPreviewRouteFromBundle(mockBundle);
assert.strictEqual(bundlePreview.opportunityType, 'bundle');
assert.strictEqual(bundlePreview.margin_eur, 750);
assert.strictEqual(bundlePreview.proposedStops.length, 3);
assert.strictEqual(bundlePreview.proposedStops[0].is_detour, false);
assert.strictEqual(bundlePreview.proposedStops[1].is_detour, true, 'Detour stop must be flagged is_detour: true');
assert.strictEqual(bundlePreview.proposedStops[1].sequence_index, 2);

// 5. Test buildPreviewRouteFromSuggestion flags detour stops correctly
const mockSuggestion: LtlSuggestion = {
  id: 'sugg-100',
  company_id: 'comp-1',
  partial_load_id: 'partial-5',
  route_id: 'load-9',
  route_label: 'Koper -> Munich',
  partial_label: 'Ljubljana -> Rosenheim',
  detour_km: 42,
  detour_min: 35,
  added_revenue_eur: 750,
  margin_eur: 630,
  score: 94,
  status: 'suggested',
  created_at: new Date().toISOString(),
  pickup_stop_idx: 1,
  dropoff_stop_idx: 2,
};

const baseStops = [
  { lat: 45.548, lng: 13.73, location_name: 'Koper Port', stop_type: 'pickup' as const },
  { lat: 48.135, lng: 11.582, location_name: 'Munich Hub', stop_type: 'delivery' as const },
];

const suggestionPreview = buildPreviewRouteFromSuggestion(mockSuggestion, baseStops, {
  id: 'partial-5',
  company_id: 'comp-1',
  label: 'Ljubljana -> Rosenheim',
  origin: 'Ljubljana Warehouse',
  destination: 'Rosenheim Cross-Dock',
  weight_kg: 1400,
  offered_rate_eur: 750,
  status: 'unassigned',
  created_at: new Date().toISOString(),
  origin_lat: 46.0569,
  origin_lng: 14.5058,
  dest_lat: 47.856,
  dest_lng: 12.128,
});

assert.strictEqual(suggestionPreview.opportunityType, 'suggestion');
assert.strictEqual(suggestionPreview.detour_km, 42);
assert.strictEqual(suggestionPreview.margin_eur, 630);
assert.strictEqual(suggestionPreview.proposedStops.length, 4, 'Should include 2 base stops and 2 detour stops');

const detourStops = suggestionPreview.proposedStops.filter((s) => s.is_detour);
assert.strictEqual(detourStops.length, 2, 'Must have exactly 2 detour stops');
assert.strictEqual(detourStops[0].stop_type, 'pickup');
assert.strictEqual(detourStops[1].stop_type, 'delivery');

console.log('ConsolidationHub unit tests passed successfully!');
