process.env.NODE_ENV = 'test';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveVehicleCapacity,
  deriveVolumeM3,
  simulateRouteLegCapacity,
  VEHICLE_PRESETS,
  VehicleCapacityLimits,
} from './capacity';
import { CollectionRecordRow } from '../records/records.types';

function mockRecord(id: string, props: Record<string, unknown>): CollectionRecordRow {
  return {
    id,
    company_id: 'test-company',
    collection_id: 'test-collection',
    parent_record_id: null,
    props,
    body: {},
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  };
}

describe('Multi-Dimensional Capacity Calculator & Leg Simulator', () => {
  describe('resolveVehicleCapacity', () => {
    it('resolves standard vehicle presets: semi-trailer, rigid 18t, van 3.5t', () => {
      // Default / semi-trailer
      const def = resolveVehicleCapacity({});
      assert.deepEqual(def, { maxWeightKg: 24000, maxPallets: 33, maxVolumeM3: 90.0 });

      const semi = resolveVehicleCapacity({ vehicle_preset: 'semi_trailer_24t' });
      assert.deepEqual(semi, { maxWeightKg: 24000, maxPallets: 33, maxVolumeM3: 90.0 });

      const rigid = resolveVehicleCapacity({ vehicle_preset: 'rigid_18t' });
      assert.deepEqual(rigid, { maxWeightKg: 10000, maxPallets: 18, maxVolumeM3: 45.0 });

      const van = resolveVehicleCapacity({ vehicle_preset: 'van_3_5t' });
      assert.deepEqual(van, { maxWeightKg: 1200, maxPallets: 4, maxVolumeM3: 14.0 });
    });

    it('respects custom manual capacity overrides', () => {
      const custom = resolveVehicleCapacity({
        vehicle_preset: 'semi_trailer_24t',
        max_weight_kg: 22000,
        max_pallets: 30,
        max_volume_m3: 85.5,
      });
      assert.deepEqual(custom, { maxWeightKg: 22000, maxPallets: 30, maxVolumeM3: 85.5 });
    });
  });

  describe('deriveVolumeM3', () => {
    it('returns explicit volume rounded to 1 decimal place', () => {
      assert.equal(deriveVolumeM3({ volume_m3: 15.54 }), 15.5);
      assert.equal(deriveVolumeM3({ volume_m3: 32.0 }), 32.0);
    });

    it('derives volume from EUR pallet count (1 EUR pallet = 2.4 m3)', () => {
      // 10 pallets * 2.4 = 24.0 m3
      assert.equal(deriveVolumeM3({ pallets: 10 }), 24.0);
      // 5 pallets * 2.4 = 12.0 m3
      assert.equal(deriveVolumeM3({ pallets: 5 }), 12.0);
    });

    it('derives volume from cargo density fallback (1,000 kg ≈ 3.5 m3)', () => {
      // 4000 kg -> (4000/1000)*3.5 = 14.0 m3
      assert.equal(deriveVolumeM3({ weight: 4000 }), 14.0);
      // 2500 kg -> (2500/1000)*3.5 = 8.75 -> 8.8 m3
      assert.equal(deriveVolumeM3({ weight: 2500 }), 8.8);
    });

    it('returns 0 when no volumetric or cargo information is provided', () => {
      assert.equal(deriveVolumeM3({}), 0);
      assert.equal(deriveVolumeM3({ volume_m3: -5, pallets: 0, weight: 0 }), 0);
    });
  });

  describe('simulateRouteLegCapacity', () => {
    const limits: VehicleCapacityLimits = VEHICLE_PRESETS.semi_trailer_24t;

    it('simulates 4-stop route correctly computing onboard cargo, remaining capacity, and bottleneck spare', () => {
      // Stop 1: Pickup A 6,000kg 8pal
      // Stop 2: Pickup B 9,000kg 12pal
      // Stop 3: Delivery A 6,000kg 8pal
      // Stop 4: Delivery B 9,000kg 12pal
      const stops: CollectionRecordRow[] = [
        mockRecord('s1', {
          sequence_index: 1,
          stop_type: 'pickup',
          weight: 6000,
          pallets: 8,
          volume_m3: 19.2,
        }),
        mockRecord('s2', {
          sequence_index: 2,
          stop_type: 'pickup',
          weight: 9000,
          pallets: 12,
          volume_m3: 28.8,
        }),
        mockRecord('s3', {
          sequence_index: 3,
          stop_type: 'delivery',
          weight: 6000,
          pallets: 8,
          volume_m3: 19.2,
        }),
        mockRecord('s4', {
          sequence_index: 4,
          stop_type: 'delivery',
          weight: 9000,
          pallets: 12,
          volume_m3: 28.8,
        }),
      ];

      const sim = simulateRouteLegCapacity(limits, stops);

      assert.equal(sim.hasOverload, false);
      assert.equal(sim.peakOnboardWeightKg, 15000);
      assert.equal(sim.peakOnboardPallets, 20);
      assert.equal(sim.peakOnboardVolumeM3, 48.0);

      // Leg 1: Stop 1 -> Stop 2 (Onboard: 6,000 kg, 8 pal)
      assert.equal(sim.legs[0].onboardWeightKg, 6000);
      assert.equal(sim.legs[0].remainingWeightKg, 18000);
      assert.equal(sim.legs[0].isOverloaded, false);

      // Leg 2: Stop 2 -> Stop 3 (Onboard: 15,000 kg, 20 pal) -> Bottleneck!
      assert.equal(sim.legs[1].onboardWeightKg, 15000);
      assert.equal(sim.legs[1].remainingWeightKg, 9000);
      assert.equal(sim.legs[1].isOverloaded, false);

      // Leg 3: Stop 3 -> Stop 4 (Onboard: 9,000 kg, 12 pal)
      assert.equal(sim.legs[2].onboardWeightKg, 9000);
      assert.equal(sim.legs[2].remainingWeightKg, 15000);
      assert.equal(sim.legs[2].isOverloaded, false);

      // Bottleneck spare capacity across entire route
      assert.equal(sim.bottleneckSpareWeightKg, 9000);
      assert.equal(sim.bottleneckSparePallets, 13); // 33 - 20
      assert.equal(sim.bottleneckSpareVolumeM3, 42.0); // 90 - 48
    });

    it('detects intermediate overload when intermediate pickup pushes trailer over capacity even if final leg is empty', () => {
      // Semi trailer max weight: 24,000 kg
      // Stop 1: Pickup 18,000 kg
      // Stop 2: Pickup 10,000 kg -> 28,000 kg > 24,000 kg! OVERLOAD on Leg 2
      // Stop 3: Delivery 18,000 kg -> 10,000 kg
      // Stop 4: Delivery 10,000 kg -> 0 kg
      const stops: CollectionRecordRow[] = [
        mockRecord('s1', { sequence_index: 1, stop_type: 'pickup', weight: 18000, pallets: 15 }),
        mockRecord('s2', { sequence_index: 2, stop_type: 'pickup', weight: 10000, pallets: 10 }),
        mockRecord('s3', { sequence_index: 3, stop_type: 'delivery', weight: 18000, pallets: 15 }),
        mockRecord('s4', { sequence_index: 4, stop_type: 'delivery', weight: 10000, pallets: 10 }),
      ];

      const sim = simulateRouteLegCapacity(limits, stops);

      assert.equal(sim.hasOverload, true);
      assert.equal(sim.legs[1].isOverloaded, true);
      assert.equal(sim.legs[1].remainingWeightKg, -4000);
      assert.equal(sim.bottleneckSpareWeightKg, 0); // clamped to 0
    });

    it('inherits cargo metrics from linked shipment when stop metrics are not explicitly specified', () => {
      const shipments: CollectionRecordRow[] = [
        mockRecord('sh-1', { weight: 5000, pallets: 6, volume_m3: 14.4 }),
      ];

      const stops: CollectionRecordRow[] = [
        mockRecord('s1', { sequence_index: 1, stop_type: 'pickup', shipment: 'sh-1' }),
        mockRecord('s2', { sequence_index: 2, stop_type: 'delivery', shipment: 'sh-1' }),
      ];

      const sim = simulateRouteLegCapacity(limits, stops, shipments);

      assert.equal(sim.hasOverload, false);
      assert.equal(sim.peakOnboardWeightKg, 5000);
      assert.equal(sim.peakOnboardPallets, 6);
      assert.equal(sim.peakOnboardVolumeM3, 14.4);
      assert.equal(sim.legs[0].onboardWeightKg, 5000);
      assert.equal(sim.bottleneckSpareWeightKg, 19000);
      assert.equal(sim.bottleneckSparePallets, 27);
    });
  });
});
