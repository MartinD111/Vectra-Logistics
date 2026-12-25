'use client';

import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import 'leaflet/dist/leaflet.css';
import { Route, Zap } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocketEvent } from '@vectra/data';
import { useTelematics } from '@/lib/hooks/useFleet';
import type { TelematicsVehicle, TelematicsSnapshot } from '@/lib/api/fleet.api';
import type { RoutePreviewData } from '@/lib/api/ltl.api';
import MapSkeleton from './MapSkeleton';
import { VehicleMarker, StopPinMarker } from './LoadMarker';
import { UnlocatedLoadsDrawer } from './UnlocatedLoadsDrawer';
import {
  filterValidLoads,
  filterUnlocatedLoads,
  resolveStopCoordinates,
  classifyCorridorLegs,
  SequencedStop,
  CorridorLeg,
} from './tracking.utils';

export { filterValidLoads, filterUnlocatedLoads } from './tracking.utils';

export interface ActiveLoadLocation {
  loadId: string;
  vehicleId: string;
  driverId?: string;
  status: string;
  coordinates: {
    lat: number;
    lng: number;
  };
  timestamp?: string;
}

export interface TrackingLoad {
  id: string;
  props: {
    status?: string;
    vehicle_id?: string;
    plate?: string;
    load_number?: string;
    stops?: string[];
  };
}

export interface TrackingStop {
  id: string;
  props: {
    load?: string;
    address?: string;
    location_name?: string;
    coordinates?: { lat: number; lng: number } | null;
    lat?: number;
    lng?: number;
    sequence_index?: number;
    stop_type?: 'pickup' | 'delivery' | 'relay';
    status?: string;
  };
}

export interface LiveTrackingMapProps {
  selectedLoadId?: string | null;
  onSelectLoad?: (loadId: string) => void;
  loads?: TrackingLoad[];
  stops?: TrackingStop[];
  focusLocation?: { lat: number; lng: number } | null;
  previewRoute?: RoutePreviewData | null;
  onClearPreview?: () => void;
  onCommitPreview?: () => void;
  className?: string;
}

// Dynamically import Leaflet components with ssr: false
const MapContainer = dynamic(
  () => import('./SafeMapContainer').then((mod) => mod.SafeMapContainer),
  { ssr: false, loading: () => <MapSkeleton /> }
);

const TileLayer = dynamic(
  () => import('react-leaflet').then((mod) => mod.TileLayer),
  { ssr: false }
);

const Polyline = dynamic(
  () => import('react-leaflet').then((mod) => mod.Polyline),
  { ssr: false }
);

// Map controller to adjust bounds and view dynamically
const MapController = dynamic(
  () =>
    import('react-leaflet').then((mod) => {
      const Controller = ({
        bounds,
        selectedPos,
      }: {
        bounds?: [number, number][] | null;
        selectedPos?: [number, number] | null;
      }) => {
        const map = mod.useMap();
        useEffect(() => {
          if (!map) return;
          if (selectedPos) {
            map.setView(selectedPos, Math.max(map.getZoom(), 9), { animate: true });
          } else if (bounds && bounds.length > 0) {
            if (bounds.length === 1) {
              map.setView(bounds[0], 8, { animate: true });
            } else {
              // Convert to Leaflet latLngBounds
              const lBounds = bounds as any;
              map.fitBounds(lBounds, { padding: [48, 48], maxZoom: 12 });
            }
          }
        }, [map, bounds, selectedPos]);
        return null;
      };
      return Controller;
    }),
  { ssr: false }
);

export function LiveTrackingMap({
  selectedLoadId,
  onSelectLoad,
  loads = [],
  stops = [],
  previewRoute,
  onClearPreview,
  onCommitPreview,
  className = '',
  focusLocation = null,
}: LiveTrackingMapProps) {
  const queryClient = useQueryClient();
  const [isMounted, setIsMounted] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [socketLocations, setSocketLocations] = useState<Record<string, ActiveLoadLocation>>({});
  const [idleAlerts, setIdleAlerts] = useState<
    Array<{ vehicleId: string; licensePlate: string; idleDurationMin: number; timestamp: string }>
  >([]);

  const { data: telematicsData } = useTelematics();

  const unlocatedLoads = useMemo(() => filterUnlocatedLoads(loads, stops), [loads, stops]);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Listen to socket event load.location.updated
  useSocketEvent<ActiveLoadLocation>('load.location.updated', (payload) => {
    if (!payload || !payload.loadId || !payload.coordinates) return;
    setSocketLocations((prev) => ({
      ...prev,
      [payload.loadId]: payload,
    }));
  });

  // Listen to stop.status.updated for real-time corridor progression
  useSocketEvent<{ stopId: string; status: string }>('stop.status.updated', (_payload) => {
    // Triggers re-render / state sync
  });

  // Listen to telematics.ping.received for real-time CAN-bus vitals (TELE-01, TELE-02)
  useSocketEvent<{ vehicleId: string; licensePlate?: string; data: any }>('telematics.ping.received', (payload) => {
    if (!payload || !payload.vehicleId || !payload.data) return;

    // Update React Query cache for instant sync across tabs and blocks
    queryClient.setQueryData<TelematicsSnapshot>(['telematics'], (old) => {
      if (!old || !old.vehicles) return old;
      return {
        ...old,
        vehicles: old.vehicles.map((v) => {
          if (v.id === payload.vehicleId || v.plate === payload.licensePlate) {
            return {
              ...v,
              position:
                typeof payload.data.lat === 'number' && typeof payload.data.lng === 'number'
                  ? { lat: payload.data.lat, lng: payload.data.lng }
                  : v.position,
              speed_kmh: payload.data.speed_kmh ?? v.speed_kmh,
              fuel_pct: payload.data.fuel_pct ?? v.fuel_pct,
              fuel_rate_lh: payload.data.fuel_rate_lh ?? v.fuel_rate_lh,
              rpm: payload.data.rpm ?? v.rpm,
              coolant_temp_c: payload.data.coolant_temp_c ?? v.coolant_temp_c,
              is_idling: payload.data.is_idling !== undefined ? Boolean(payload.data.is_idling) : v.is_idling,
              idle_duration_min: payload.data.idle_duration_min ?? v.idle_duration_min,
              odometer_km: payload.data.odometer_km ?? v.odometer_km,
            };
          }
          return v;
        }),
      };
    });

    // Also update socket locations if GPS coordinates are present
    if (typeof payload.data.lat === 'number' && typeof payload.data.lng === 'number') {
      setSocketLocations((prev) => ({
        ...prev,
        [payload.vehicleId]: {
          loadId: payload.vehicleId,
          vehicleId: payload.vehicleId,
          status: payload.data.is_idling ? 'idle' : payload.data.speed_kmh > 0 ? 'in_transit' : 'stopped',
          coordinates: { lat: payload.data.lat, lng: payload.data.lng },
          timestamp: payload.data.timestamp,
        },
      }));
    }
  });

  // Listen to telematics.idle.alert (TELE-03)
  useSocketEvent<{ vehicleId: string; licensePlate: string; idleDurationMin: number; timestamp: string }>(
    'telematics.idle.alert',
    (payload) => {
      if (!payload || !payload.vehicleId) return;
      setIdleAlerts((prev) => {
        const filtered = prev.filter((a) => a.vehicleId !== payload.vehicleId);
        return [payload, ...filtered].slice(0, 5);
      });
    }
  );

  // Merge telematics vehicles with socket location overrides
  const vehicles: TelematicsVehicle[] = useMemo(() => {
    const rawVehicles = telematicsData?.vehicles ?? [];
    return rawVehicles.map((v) => {
      // Check if socket location exists for this vehicle or linked load
      const socketUpdate = Object.values(socketLocations).find(
        (loc) => loc.vehicleId === v.id || loc.loadId === v.id
      );
      if (socketUpdate && socketUpdate.coordinates) {
        return {
          ...v,
          position: socketUpdate.coordinates,
          trip_status: (socketUpdate.status.toLowerCase().replace(' ', '_') as any) || v.trip_status,
        };
      }
      return v;
    });
  }, [telematicsData?.vehicles, socketLocations]);

  // Find vehicle linked to selected load if any
  const selectedVehicle = useMemo(() => {
    if (!selectedLoadId) return null;
    return (
      vehicles.find(
        (v) =>
          v.id === selectedLoadId ||
          (loads.find((l) => l.id === selectedLoadId)?.props?.vehicle_id === v.id) ||
          (loads.find((l) => l.id === selectedLoadId)?.props?.plate === v.plate)
      ) || null
    );
  }, [vehicles, selectedLoadId, loads]);

  // Build corridors for loads
  const corridorData = useMemo(() => {
    const activeLoads = selectedLoadId
      ? loads.filter((l) => l.id === selectedLoadId)
      : loads.filter((l) =>
          ['assigned', 'dispatched', 'in_transit'].includes((l.props?.status as string) || '')
        );

    const legsList: { id: string; legs: CorridorLeg[] }[] = [];
    const pinsList: {
      id: string;
      stopNumber: number;
      stopType: 'pickup' | 'delivery' | 'relay';
      status: string;
      locationName: string;
      coordinates: [number, number];
    }[] = [];

    activeLoads.forEach((load) => {
      const loadStops = stops.filter(
        (st) =>
          st.props?.load === load.id ||
          (Array.isArray(load.props?.stops) && load.props?.stops.includes(st.id))
      );

      const sequenced: SequencedStop[] = loadStops
        .map((st) => {
          const sp = st.props || st;
          const coords = resolveStopCoordinates({
            address: sp.address,
            location_name: sp.location_name,
            coordinates:
              sp.coordinates ||
              (typeof sp.lat === 'number' && typeof sp.lng === 'number'
                ? { lat: sp.lat, lng: sp.lng }
                : null),
          });
          return {
            id: st.id,
            sequence_index: typeof sp.sequence_index === 'number' ? sp.sequence_index : 0,
            stop_type: (sp.stop_type || 'delivery') as 'pickup' | 'delivery',
            status: sp.status || 'pending',
            location_name: sp.location_name || sp.address || 'Stop',
            address: sp.address || '',
            coordinates: coords,
          };
        })
        .sort((a, b) => a.sequence_index - b.sequence_index);

      // Link vehicle position if available
      const linkedVehicle = vehicles.find(
        (v) =>
          v.id === load.id ||
          load.props?.vehicle_id === v.id ||
          load.props?.plate === v.plate
      );

      const vehiclePos = linkedVehicle?.position || null;
      const legs = classifyCorridorLegs(sequenced, vehiclePos);
      if (legs.length > 0) {
        legsList.push({ id: load.id, legs });
      }

      sequenced.forEach((st, idx) => {
        if (st.coordinates) {
          pinsList.push({
            id: st.id,
            stopNumber: idx + 1,
            stopType: st.stop_type,
            status: st.status,
            locationName: st.location_name,
            coordinates: [st.coordinates.lat, st.coordinates.lng],
          });
        }
      });
    });

    return { legsList, pinsList };
  }, [loads, stops, selectedLoadId, vehicles]);

  // Aggregate all active points for framing
  const allPoints = useMemo(() => {
    // If previewRoute is active, focus bounds specifically on preview route points
    if (previewRoute && previewRoute.proposedStops && previewRoute.proposedStops.length > 0) {
      const previewPts: [number, number][] = [];
      previewRoute.proposedStops.forEach((s) => {
        if (
          typeof s.lat === 'number' &&
          typeof s.lng === 'number' &&
          !isNaN(s.lat) &&
          !isNaN(s.lng)
        ) {
          previewPts.push([s.lat, s.lng]);
        }
      });
      if (previewPts.length > 0) return previewPts;
    }

    const pts: [number, number][] = [];
    vehicles.forEach((v) => {
      if (
        v.position &&
        typeof v.position.lat === 'number' &&
        typeof v.position.lng === 'number' &&
        !isNaN(v.position.lat) &&
        !isNaN(v.position.lng)
      ) {
        pts.push([v.position.lat, v.position.lng]);
      }
    });

    corridorData.pinsList.forEach((pin) => {
      pts.push(pin.coordinates);
    });

    if (focusLocation) pts.push([focusLocation.lat, focusLocation.lng]);

    return pts;
  }, [vehicles, corridorData.pinsList, previewRoute, focusLocation]);

  if (!isMounted) {
    return <MapSkeleton />;
  }

  const defaultCenter: [number, number] = [46.0569, 14.5058]; // Ljubljana / Central Europe
  const selectedPos: [number, number] | null = focusLocation
    ? [focusLocation.lat, focusLocation.lng]
    : selectedVehicle?.position
    ? [selectedVehicle.position.lat, selectedVehicle.position.lng]
    : null;

  return (
    <div
      className={`relative w-full h-full min-h-[450px] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 ${className}`}
    >
      <MapContainer
        center={defaultCenter}
        zoom={6}
        style={{ width: '100%', height: '100%', minHeight: '450px' }}
        aria-label="Live Fleet Tracking Map"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Dynamic map framing */}
        <MapController bounds={allPoints.length > 0 ? allPoints : null} selectedPos={selectedPos} />

        {/* Corridor Polylines (muted when previewRoute active) */}
        {corridorData.legsList.map((entry) =>
          entry.legs.map((leg, idx) => (
            <Polyline
              key={`${entry.id}-leg-${idx}`}
              positions={[leg.from, leg.to]}
              pathOptions={{
                color: previewRoute ? '#94a3b8' : leg.color,
                weight: leg.weight,
                opacity: previewRoute ? 0.35 : leg.opacity,
                dashArray: leg.dashArray,
              }}
            />
          ))
        )}

        {/* Base Corridor Polyline for preview route if provided */}
        {previewRoute?.baseStops && previewRoute.baseStops.length > 1 && (
          <Polyline
            positions={previewRoute.baseStops.map((b) => [b.lat, b.lng])}
            pathOptions={{
              color: '#94a3b8',
              weight: 3,
              opacity: 0.35,
            }}
          />
        )}

        {/* Detour Route Polyline */}
        {previewRoute?.proposedStops && previewRoute.proposedStops.length > 1 && (
          <Polyline
            positions={previewRoute.proposedStops.map((s) => [s.lat, s.lng])}
            pathOptions={{
              color: '#6366f1',
              weight: 4,
              opacity: 0.95,
              dashArray: '8, 8',
            }}
          />
        )}

        {/* Existing Sequenced Stop Pins (hidden or normal when not previewing) */}
        {!previewRoute &&
          corridorData.pinsList.map((pin) => (
            <StopPinMarker
              key={pin.id}
              stopNumber={pin.stopNumber}
              stopType={pin.stopType}
              status={pin.status}
              locationName={pin.locationName}
              coordinates={pin.coordinates}
            />
          ))}

        {/* Route Preview Proposed Stop Pins */}
        {previewRoute?.proposedStops?.map((stop, idx) => (
          <StopPinMarker
            key={`preview-stop-${idx}-${stop.lat}-${stop.lng}`}
            stopNumber={stop.sequence_index || idx + 1}
            stopType={stop.stop_type}
            status="preview"
            locationName={stop.location_name}
            coordinates={[stop.lat, stop.lng]}
            isDetour={Boolean(stop.is_detour)}
          />
        ))}

        {/* Live Vehicle Telematics Markers */}
        {vehicles.map((v) => {
          const isSelected =
            selectedLoadId === v.id ||
            selectedVehicle?.id === v.id ||
            loads.find((l) => l.id === selectedLoadId)?.props?.vehicle_id === v.id;

          const linkedLoad = loads.find(
            (l) =>
              l.id === v.id ||
              l.props?.vehicle_id === v.id ||
              l.props?.plate === v.plate
          );

          return (
            <VehicleMarker
              key={v.id}
              vehicle={v}
              loadId={linkedLoad?.id}
              loadNumber={linkedLoad?.props?.load_number || linkedLoad?.id}
              isSelected={isSelected}
              onInspectLoad={onSelectLoad}
            />
          );
        })}
      </MapContainer>

      {/* Floating Preview HUD Overlay */}
      {previewRoute && (
        <div className="absolute top-4 right-4 z-[1000] bg-card/95 backdrop-blur-md border border-border shadow-xl rounded-xl p-3.5 flex items-center gap-4 text-xs">
          <div>
            <div className="flex items-center gap-1.5 font-bold text-foreground">
              <Route className="w-3.5 h-3.5 text-indigo-500" />
              <span>Detour Preview: {previewRoute.label}</span>
            </div>
            <div className="flex items-center gap-3 text-muted-foreground mt-0.5 text-[11px] font-mono">
              <span>Detour: +{previewRoute.detour_km} km (+{previewRoute.detour_min}m)</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Net Margin: +€{previewRoute.margin_eur.toLocaleString()}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onClearPreview && (
              <button
                type="button"
                onClick={onClearPreview}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-muted/50 hover:bg-muted text-muted-foreground text-xs font-medium transition"
              >
                Exit Preview
              </button>
            )}
            {onCommitPreview && (
              <button
                type="button"
                onClick={onCommitPreview}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs flex items-center gap-1 shadow-sm transition"
              >
                <Zap className="w-3.5 h-3.5" />
                Commit Route
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unlocated Loads Drawer & Missing Signals Pill */}
      {!previewRoute && (
        <UnlocatedLoadsDrawer
          unlocatedLoads={unlocatedLoads}
          onInspectLoad={onSelectLoad}
          isOpen={isDrawerOpen}
          onToggle={() => setIsDrawerOpen((prev) => !prev)}
        />
      )}

      {/* Real-time Idle Alerts Banner (TELE-03) */}
      {idleAlerts.length > 0 && (
        <div className="absolute top-4 left-4 z-[1000] max-w-sm space-y-1.5 pointer-events-auto">
          {idleAlerts.map((alert) => (
            <div
              key={`${alert.vehicleId}-${alert.timestamp}`}
              className="bg-amber-500/95 text-slate-950 px-3 py-2 rounded-xl shadow-lg border border-amber-600 backdrop-blur-sm flex items-center justify-between gap-3 text-xs font-semibold animate-in fade-in slide-in-from-top-2"
            >
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                <span>
                  <strong>{alert.licensePlate}</strong> idling {alert.idleDurationMin}m (exceeds 15m)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIdleAlerts((prev) => prev.filter((a) => a.vehicleId !== alert.vehicleId))}
                className="text-slate-900/70 hover:text-slate-950 font-bold ml-1 text-sm leading-none"
                title="Dismiss"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Empty state overlay when no vehicle signals or active points exist */}
      {allPoints.length === 0 && (
        <div className="absolute inset-0 bg-slate-900/20 backdrop-blur-[2px] flex items-center justify-center pointer-events-none z-[1000] p-6">
          <div className="bg-white/95 dark:bg-slate-900/95 max-w-sm text-center p-5 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 pointer-events-auto">
            <h4 className="font-bold text-sm text-slate-900 dark:text-white mb-1">
              No Active Vehicle GPS Signals
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Live coordinates will appear when Samsara or Geotab connectors transmit fixes, or
              simulated demo vehicles are active.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default LiveTrackingMap;
