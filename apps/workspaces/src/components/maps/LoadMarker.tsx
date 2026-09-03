'use client';

import React, { useMemo } from 'react';
import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import { escapeHtml } from './tracking.utils';
import { TachographRing } from '../projectPage/FleetTelematicsBlock';
import type { TelematicsVehicle, AetrStatus } from '@/lib/api/fleet.api';

function fmtMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

function fmtEta(iso: string): string {
  if (!iso) return 'N/A';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return today ? time : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
}

export interface VehicleMarkerProps {
  vehicle: TelematicsVehicle;
  loadId?: string;
  loadNumber?: string;
  isSelected?: boolean;
  onInspectLoad?: (loadId: string) => void;
}

export function VehicleMarker({
  vehicle,
  loadId,
  loadNumber,
  isSelected,
  onInspectLoad,
}: VehicleMarkerProps) {
  const { position, speed_kmh, aetr, trip_status, plate, driver_name, route } = vehicle;

  if (
    !position ||
    typeof position.lat !== 'number' ||
    typeof position.lng !== 'number' ||
    isNaN(position.lat) ||
    isNaN(position.lng)
  ) {
    return null;
  }

  const aetrStatus: AetrStatus = aetr?.status || 'ok';
  const statusColor =
    aetrStatus === 'violation'
      ? '#ef4444'
      : aetrStatus === 'warning'
      ? '#f59e0b'
      : '#10b981';

  const isMoving = speed_kmh > 0;
  const ringPulse = isSelected ? 'ring-4 ring-primary-500/60 ring-offset-2 scale-105' : '';

  const customVehicleIcon = useMemo(() => {
    return L.divIcon({
      className: 'vectra-vehicle-marker-divicon',
      html: `<div class="relative w-9 h-9 rounded-full bg-slate-900 border-[2.5px] shadow-xl flex items-center justify-center transition-transform hover:scale-110 ${ringPulse}" style="border-color: ${statusColor};">
        <svg class="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
          <path d="M15 18H9"/>
          <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
          <circle cx="17" cy="18" r="2"/>
          <circle cx="7" cy="18" r="2"/>
        </svg>
        ${
          isMoving
            ? `<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-slate-900 animate-ping"></span><span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-slate-900"></span>`
            : ''
        }
      </div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -18],
    });
  }, [plate, speed_kmh, aetrStatus, isSelected, statusColor, isMoving, ringPulse]);

  return (
    <Marker position={[position.lat, position.lng]} icon={customVehicleIcon}>
      <Popup className="vectra-map-popup" minWidth={240}>
        <div className="bg-white dark:bg-slate-900 p-3 rounded-lg text-slate-900 dark:text-slate-100 shadow-md space-y-2">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h4 className="font-bold text-sm tracking-tight">{plate}</h4>
              {loadNumber && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {loadNumber}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {speed_kmh} km/h
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 capitalize">
                {(trip_status || 'in_transit').replace('_', ' ')}
              </span>
            </div>
          </div>

          {/* Driver & AETR Section */}
          <div className="flex items-center gap-3 pt-1">
            <TachographRing vehicle={vehicle} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {driver_name || 'Driver'}
              </p>
              {aetrStatus === 'ok' ? (
                <span className="inline-flex items-center text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  AETR OK
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-0.5 ${
                    aetrStatus === 'violation'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {aetrStatus === 'violation'
                    ? 'AETR VIOLATION'
                    : `Rest in ${fmtMin(aetr?.remaining_continuous_min ?? 0)}`}
                </span>
              )}
            </div>
          </div>

          {/* Corridor Info */}
          {route && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 mb-1">
                <span className="truncate font-medium">
                  {route.origin} → {route.destination}
                </span>
                <span className="text-[10px] text-slate-500 whitespace-nowrap ml-2">
                  ETA {fmtEta(route.eta)}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-primary-500 rounded-full transition-all"
                  style={{ width: `${route.progress_pct}%` }}
                />
              </div>
            </div>
          )}

          {/* CTA Action button */}
          {loadId && onInspectLoad && (
            <button
              type="button"
              onClick={() => onInspectLoad(loadId)}
              className="w-full mt-2.5 py-1.5 px-3 bg-primary-600 hover:bg-primary-500 text-white rounded text-xs font-semibold shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              Inspect Load
            </button>
          )}
        </div>
      </Popup>
    </Marker>
  );
}

export interface StopPinMarkerProps {
  stopNumber: number;
  stopType: 'pickup' | 'delivery';
  status: string;
  locationName: string;
  coordinates: [number, number];
}

export function StopPinMarker({
  stopNumber,
  stopType,
  status,
  locationName,
  coordinates,
}: StopPinMarkerProps) {
  if (
    !coordinates ||
    typeof coordinates[0] !== 'number' ||
    typeof coordinates[1] !== 'number' ||
    isNaN(coordinates[0]) ||
    isNaN(coordinates[1])
  ) {
    return null;
  }

  const isFinished = status === 'departed' || status === 'delivered' || status === 'completed';
  const isArrived = status === 'arrived';
  const isPickup = stopType === 'pickup';

  const borderClass = isPickup
    ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
    : 'border-blue-500 text-blue-700 dark:text-blue-400';
  const bgClass = isFinished
    ? 'opacity-70 bg-slate-100 dark:bg-slate-800'
    : 'bg-white dark:bg-slate-900';
  const ringPulse = isArrived ? 'ring-2 ring-emerald-400 ring-offset-1 animate-pulse' : '';

  const stopIcon = useMemo(() => {
    return L.divIcon({
      className: 'vectra-stop-pin-divicon',
      html: `<div class="w-6 h-6 rounded-full border-2 shadow-md flex items-center justify-center text-[11px] font-bold ${borderClass} ${bgClass} ${ringPulse}">
        ${isFinished ? '✓' : stopNumber}
      </div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });
  }, [stopNumber, isFinished, borderClass, bgClass, ringPulse]);

  return (
    <Marker position={coordinates} icon={stopIcon}>
      <Popup className="vectra-map-popup">
        <div className="bg-white dark:bg-slate-900 p-2.5 rounded text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider">
              Stop #{stopNumber} · {stopType}
            </span>
            <span className="capitalize text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {status}
            </span>
          </div>
          <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">{locationName}</p>
          <p className="text-[10px] text-slate-400">
            {coordinates[0].toFixed(4)}, {coordinates[1].toFixed(4)}
          </p>
        </div>
      </Popup>
    </Marker>
  );
}

export interface LoadMarkerProps {
  load: {
    id: string;
    name: string;
    driverName?: string;
    vehicleId?: string;
  };
  coordinates: {
    lat: number;
    lng: number;
  };
  status: 'In Transit' | 'Arrived' | 'Delayed' | 'Disconnected' | string;
  isSelected?: boolean;
  onInspectLoad?: (loadId: string) => void;
}

export function LoadMarker({
  load,
  coordinates,
  status,
  isSelected,
  onInspectLoad,
}: LoadMarkerProps) {
  if (
    !coordinates ||
    typeof coordinates.lat !== 'number' ||
    typeof coordinates.lng !== 'number' ||
    isNaN(coordinates.lat) ||
    isNaN(coordinates.lng)
  ) {
    return null;
  }

  const mockVehicle: TelematicsVehicle = {
    id: load.vehicleId || load.id,
    plate: load.name,
    driver_name: load.driverName || 'Driver',
    provider: 'demo',
    trip_status: (status.toLowerCase().replace(' ', '_') as any) || 'in_transit',
    position: coordinates,
    speed_kmh: status.toLowerCase().includes('transit') ? 72 : 0,
    route: null,
    aetr: {
      continuous_drive_min: 120,
      daily_drive_min: 240,
      weekly_drive_min: 1200,
      remaining_continuous_min: 150,
      remaining_daily_min: 300,
      next_rest: 'break_45min',
      status: 'ok',
    },
  };

  return (
    <VehicleMarker
      vehicle={mockVehicle}
      loadId={load.id}
      loadNumber={load.name}
      isSelected={isSelected}
      onInspectLoad={onInspectLoad}
    />
  );
}

export default LoadMarker;
