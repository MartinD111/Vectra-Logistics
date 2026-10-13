import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeFleetVehicles } from './dashboardSummary';
import type { FleetVehicle } from '@/lib/api/fleet.api';

const vehicle = (id: string, max_weight_kg: number, max_volume_m3: number): FleetVehicle => ({
  id,
  company_id: 'company-1',
  license_plate: `${id}-plate`,
  vehicle_type: 'Curtainsider',
  max_weight_kg,
  max_volume_m3,
  max_pallets: 0,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

test('summarizes only the supplied saved fleet vehicles', () => {
  assert.deepEqual(summarizeFleetVehicles([
    vehicle('vehicle-1', 18000, 86),
    vehicle('vehicle-2', 24000, 92.5),
  ]), {
    vehicleCount: 2,
    payloadCapacityKg: 42000,
    volumeCapacityM3: 178.5,
  });
});

test('returns honest zero totals for an empty fleet', () => {
  assert.deepEqual(summarizeFleetVehicles([]), {
    vehicleCount: 0,
    payloadCapacityKg: 0,
    volumeCapacityM3: 0,
  });
});
