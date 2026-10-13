import type { FleetVehicle } from '@/lib/api/fleet.api';

export interface DashboardFleetSummary {
  vehicleCount: number;
  payloadCapacityKg: number;
  volumeCapacityM3: number;
}

export function summarizeFleetVehicles(vehicles: FleetVehicle[]): DashboardFleetSummary {
  return vehicles.reduce<DashboardFleetSummary>((summary, vehicle) => ({
    vehicleCount: summary.vehicleCount + 1,
    payloadCapacityKg: summary.payloadCapacityKg + vehicle.max_weight_kg,
    volumeCapacityM3: summary.volumeCapacityM3 + vehicle.max_volume_m3,
  }), {
    vehicleCount: 0,
    payloadCapacityKg: 0,
    volumeCapacityM3: 0,
  });
}
