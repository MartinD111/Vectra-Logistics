import { CollectionRecordRow } from '../records/records.types';

export interface VehicleCapacityLimits {
  maxWeightKg: number;
  maxPallets: number;
  maxVolumeM3: number;
}

export interface StopCargoDelta {
  stopId: string;
  sequenceIndex: number;
  stopType: 'pickup' | 'delivery' | 'relay';
  deltaWeightKg: number;
  deltaPallets: number;
  deltaVolumeM3: number;
}

export interface RouteLegCapacity {
  fromStopSeq: number;
  toStopSeq: number;
  onboardWeightKg: number;
  onboardPallets: number;
  onboardVolumeM3: number;
  remainingWeightKg: number;
  remainingPallets: number;
  remainingVolumeM3: number;
  isOverloaded: boolean;
}

export interface RouteLegSimulation {
  legs: RouteLegCapacity[];
  peakOnboardWeightKg: number;
  peakOnboardPallets: number;
  peakOnboardVolumeM3: number;
  bottleneckSpareWeightKg: number;
  bottleneckSparePallets: number;
  bottleneckSpareVolumeM3: number;
  hasOverload: boolean;
}

export const VEHICLE_PRESETS: Record<string, VehicleCapacityLimits> = {
  semi_trailer_24t: { maxWeightKg: 24000, maxPallets: 33, maxVolumeM3: 90.0 },
  rigid_18t: { maxWeightKg: 10000, maxPallets: 18, maxVolumeM3: 45.0 },
  van_3_5t: { maxWeightKg: 1200, maxPallets: 4, maxVolumeM3: 14.0 },
};

export function resolveVehicleCapacity(props: Record<string, unknown> = {}): VehicleCapacityLimits {
  const presetKey = String(props.vehicle_preset || 'semi_trailer_24t');
  const preset = VEHICLE_PRESETS[presetKey] || VEHICLE_PRESETS.semi_trailer_24t;

  const maxWeight = Number(props.max_weight_kg);
  const maxPallets = Number(props.max_pallets);
  const maxVolume = Number(props.max_volume_m3);

  return {
    maxWeightKg: !isNaN(maxWeight) && maxWeight > 0 ? maxWeight : preset.maxWeightKg,
    maxPallets: !isNaN(maxPallets) && maxPallets > 0 ? maxPallets : preset.maxPallets,
    maxVolumeM3: !isNaN(maxVolume) && maxVolume > 0 ? Math.round(maxVolume * 10) / 10 : preset.maxVolumeM3,
  };
}

export function deriveVolumeM3(props: {
  volume_m3?: unknown;
  pallets?: unknown;
  weight?: unknown;
} = {}): number {
  const explicit = Number(props.volume_m3);
  if (!isNaN(explicit) && explicit > 0) {
    return Math.round(explicit * 10) / 10;
  }

  const pallets = Number(props.pallets);
  if (!isNaN(pallets) && pallets > 0) {
    // 1 EUR Pallet = 2.4 m3 (standard 2.5m ceiling)
    return Math.round(pallets * 2.4 * 10) / 10;
  }

  const weight = Number(props.weight);
  if (!isNaN(weight) && weight > 0) {
    // Density fallback: 1,000 kg ≈ 3.5 m3
    return Math.round((weight / 1000) * 3.5 * 10) / 10;
  }

  return 0;
}

export function simulateRouteLegCapacity(
  limits: VehicleCapacityLimits,
  stops: CollectionRecordRow[],
  shipments: CollectionRecordRow[] = []
): RouteLegSimulation {
  const sortedStops = [...stops].sort((a, b) => {
    return (Number(a.props?.sequence_index) || 0) - (Number(b.props?.sequence_index) || 0);
  });

  const shipmentMap = new Map<string, CollectionRecordRow>();
  for (const s of shipments) {
    shipmentMap.set(s.id, s);
  }

  let currentWeight = 0;
  let currentPallets = 0;
  let currentVolume = 0;

  const legs: RouteLegCapacity[] = [];
  let peakWeight = 0;
  let peakPallets = 0;
  let peakVolume = 0;

  for (let i = 0; i < sortedStops.length; i++) {
    const stop = sortedStops[i];
    const sp = stop.props || {};
    const stopType = (sp.stop_type as string) || 'pickup';
    const isPickup = stopType === 'pickup';
    const isDelivery = stopType === 'delivery';

    let stopWeight = Number(sp.weight) || 0;
    let stopPallets = Number(sp.pallets) || 0;
    let stopVol = deriveVolumeM3(sp);

    // If stop links to a shipment, inherit shipment metrics if stop props empty
    if (sp.shipment && shipmentMap.has(String(sp.shipment))) {
      const sh = shipmentMap.get(String(sp.shipment))!;
      const shp = sh.props || {};
      if (stopWeight === 0) stopWeight = Number(shp.weight) || 0;
      if (stopPallets === 0) stopPallets = Number(shp.pallets) || 0;
      if (stopVol === 0) stopVol = deriveVolumeM3(shp);
    }

    if (isPickup) {
      currentWeight += stopWeight;
      currentPallets += stopPallets;
      currentVolume += stopVol;
    } else if (isDelivery) {
      currentWeight = Math.max(0, currentWeight - stopWeight);
      currentPallets = Math.max(0, currentPallets - stopPallets);
      currentVolume = Math.max(0, currentVolume - stopVol);
    }

    currentVolume = Math.round(currentVolume * 10) / 10;

    peakWeight = Math.max(peakWeight, currentWeight);
    peakPallets = Math.max(peakPallets, currentPallets);
    peakVolume = Math.max(peakVolume, currentVolume);

    if (i < sortedStops.length - 1) {
      const nextStop = sortedStops[i + 1];
      const remWeight = limits.maxWeightKg - currentWeight;
      const remPallets = limits.maxPallets - currentPallets;
      const remVol = Math.round((limits.maxVolumeM3 - currentVolume) * 10) / 10;
      const isOver = remWeight < 0 || remPallets < 0 || remVol < 0;

      const fromSeq =
        sp.sequence_index !== undefined && sp.sequence_index !== null && !isNaN(Number(sp.sequence_index))
          ? Number(sp.sequence_index)
          : i + 1;
      const toSeq =
        nextStop.props?.sequence_index !== undefined &&
        nextStop.props?.sequence_index !== null &&
        !isNaN(Number(nextStop.props?.sequence_index))
          ? Number(nextStop.props?.sequence_index)
          : i + 2;

      legs.push({
        fromStopSeq: fromSeq,
        toStopSeq: toSeq,
        onboardWeightKg: currentWeight,
        onboardPallets: currentPallets,
        onboardVolumeM3: Math.round(currentVolume * 10) / 10,
        remainingWeightKg: remWeight,
        remainingPallets: remPallets,
        remainingVolumeM3: remVol,
        isOverloaded: isOver,
      });
    }
  }

  const minSpareWeight = legs.length > 0 ? Math.min(...legs.map((l) => l.remainingWeightKg)) : limits.maxWeightKg;
  const minSparePallets = legs.length > 0 ? Math.min(...legs.map((l) => l.remainingPallets)) : limits.maxPallets;
  const minSpareVolume = legs.length > 0 ? Math.min(...legs.map((l) => l.remainingVolumeM3)) : limits.maxVolumeM3;
  const hasOverload = legs.some((l) => l.isOverloaded);

  return {
    legs,
    peakOnboardWeightKg: peakWeight,
    peakOnboardPallets: peakPallets,
    peakOnboardVolumeM3: Math.round(peakVolume * 10) / 10,
    bottleneckSpareWeightKg: Math.max(0, minSpareWeight),
    bottleneckSparePallets: Math.max(0, minSparePallets),
    bottleneckSpareVolumeM3: Math.max(0, Math.round(minSpareVolume * 10) / 10),
    hasOverload,
  };
}
