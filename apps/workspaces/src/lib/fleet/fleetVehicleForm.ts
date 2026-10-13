import type { CreateFleetVehicleInput } from '@/lib/api/fleet.api';

export interface FleetVehicleFormValues {
  license_plate: string;
  vehicle_type: string;
  max_weight_kg: string;
  max_volume_m3: string;
  max_pallets: string;
}

function parseCapacity(value: string, label: string, integer = false): number {
  const parsed = value.trim() === '' ? 0 : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || (integer && !Number.isInteger(parsed))) {
    throw new Error(`${label} must be a valid non-negative ${integer ? 'whole number' : 'number'}.`);
  }
  return parsed;
}

export function toCreateFleetVehicleInput(values: FleetVehicleFormValues): CreateFleetVehicleInput {
  const license_plate = values.license_plate.trim();
  const vehicle_type = values.vehicle_type.trim();
  if (!license_plate || !vehicle_type) {
    throw new Error('Registration and vehicle type are required.');
  }

  return {
    license_plate,
    vehicle_type,
    max_weight_kg: parseCapacity(values.max_weight_kg, 'Maximum weight'),
    max_volume_m3: parseCapacity(values.max_volume_m3, 'Volume'),
    max_pallets: parseCapacity(values.max_pallets, 'Pallet count', true),
  };
}

export function isFleetVehicleFormValid(values: FleetVehicleFormValues): boolean {
  try {
    toCreateFleetVehicleInput(values);
    return true;
  } catch {
    return false;
  }
}
