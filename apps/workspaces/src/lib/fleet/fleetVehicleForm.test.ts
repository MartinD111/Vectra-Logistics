import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFleetVehicleFormValid, toCreateFleetVehicleInput } from './fleetVehicleForm';

test('normalizes vehicle form fields and converts capacities to numbers', () => {
  assert.deepEqual(toCreateFleetVehicleInput({
    license_plate: '  LJ-123  ',
    vehicle_type: '  Curtainsider  ',
    max_weight_kg: '24000',
    max_volume_m3: '92.5',
    max_pallets: '33',
  }), {
    license_plate: 'LJ-123',
    vehicle_type: 'Curtainsider',
    max_weight_kg: 24000,
    max_volume_m3: 92.5,
    max_pallets: 33,
  });
});

test('defaults blank optional capacities to zero', () => {
  assert.deepEqual(toCreateFleetVehicleInput({
    license_plate: 'LJ-123',
    vehicle_type: 'Curtainsider',
    max_weight_kg: '',
    max_volume_m3: '',
    max_pallets: '',
  }), {
    license_plate: 'LJ-123',
    vehicle_type: 'Curtainsider',
    max_weight_kg: 0,
    max_volume_m3: 0,
    max_pallets: 0,
  });
});

test('rejects missing identity fields and invalid capacities', () => {
  assert.throws(() => toCreateFleetVehicleInput({
    license_plate: ' ', vehicle_type: 'Trailer', max_weight_kg: '0', max_volume_m3: '0', max_pallets: '0',
  }), /Registration and vehicle type are required/);
  assert.throws(() => toCreateFleetVehicleInput({
    license_plate: 'LJ-123', vehicle_type: 'Trailer', max_weight_kg: '-1', max_volume_m3: '0', max_pallets: '0',
  }), /Maximum weight must be a valid non-negative number/);
  assert.throws(() => toCreateFleetVehicleInput({
    license_plate: 'LJ-123', vehicle_type: 'Trailer', max_weight_kg: '0', max_volume_m3: '0', max_pallets: '1.5',
  }), /Pallet count must be a valid non-negative whole number/);
});

test('form validity matches required identity and capacity validation', () => {
  assert.equal(isFleetVehicleFormValid({
    license_plate: '', vehicle_type: '', max_weight_kg: '', max_volume_m3: '', max_pallets: '',
  }), false);
  assert.equal(isFleetVehicleFormValid({
    license_plate: '  ', vehicle_type: 'Curtainsider', max_weight_kg: '0', max_volume_m3: '0', max_pallets: '0',
  }), false);
  assert.equal(isFleetVehicleFormValid({
    license_plate: 'LJ-123', vehicle_type: 'Curtainsider', max_weight_kg: '-1', max_volume_m3: '0', max_pallets: '0',
  }), false);
  assert.equal(isFleetVehicleFormValid({
    license_plate: 'LJ-123', vehicle_type: 'Curtainsider', max_weight_kg: '', max_volume_m3: '', max_pallets: '',
  }), true);
});
