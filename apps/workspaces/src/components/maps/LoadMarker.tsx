'use client';

import React, { useMemo } from 'react';
import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import { escapeHtml, getFuelStatusColor, isExcessiveIdle } from './tracking.utils';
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
  const {
    position,
    speed_kmh,
    aetr,
    trip_status,
    plate,
    driver_name,
    route,
    fuel_pct,
    fuel_rate_lh,
    rpm,
    coolant_temp_c,
    is_idling,
    idle_duration_min,
    odometer_km,
  } = vehicle;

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
    const isExcessiveIdle = Boolean(is_idling && (idle_duration_min ?? 0) >= 15);
    const borderColor = isExcessiveIdle ? '#f59e0b' : statusColor;
    const idleRing = isExcessiveIdle ? 'ring-4 ring-amber-500/80 ring-offset-2 animate-pulse' : '';

    const fuelColor =
      fuel_pct !== null && fuel_pct !== undefined
        ? fuel_pct > 35
          ? '#10b981'
          : fuel_pct > 15
          ? '#f59e0b'
          : '#ef4444'
        : '#94a3b8';

    const vitalsBadge = isExcessiveIdle
      ? `<span class="bg-amber-500 text-slate-950 font-black px-1.5 py-0.2 rounded text-[9px] animate-pulse">⚠️ IDLE ${idle_duration_min}m</span>`
      : `<span style="color: ${fuelColor}">⛽ ${fuel_pct !== null && fuel_pct !== undefined ? `${fuel_pct}%` : '--'}</span><span class="text-slate-400">·</span><span class="text-slate-200">${rpm !== null && rpm !== undefined ? `${rpm}` : '--'} RPM</span>`;

    return L.divIcon({
      className: 'vectra-vehicle-marker-divicon',
      html: `<div class="flex flex-col items-center pointer-events-auto">
        <div class="relative w-9 h-9 rounded-full bg-slate-900 border-[2.5px] shadow-xl flex items-center justify-center transition-transform hover:scale-110 ${ringPulse} ${idleRing}" style="border-color: ${borderColor};">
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
        </div>
        <div class="mt-1 whitespace-nowrap px-1.5 py-0.5 rounded-full bg-slate-950/90 border border-slate-700/80 shadow-md text-[9px] font-mono font-semibold flex items-center gap-1 text-white">
          ${vitalsBadge}
        </div>
      </div>`,
      iconSize: [84, 58],
      iconAnchor: [42, 18],
      popupAnchor: [0, -18],
    });
  }, [plate, speed_kmh, aetrStatus, isSelected, statusColor, isMoving, ringPulse, fuel_pct, rpm, is_idling, idle_duration_min]);

  return (
    <Marker position={[position.lat, position.lng]} icon={customVehicleIcon}>
      <Popup className="vectra-map-popup" minWidth={260}>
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
              
              {/* Tachograph & Card State Badges */}
              <div className="flex items-center gap-1 mt-1 flex-wrap">
                {vehicle.tachograph_mode && (
                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] text-[9px] font-bold uppercase tracking-wider
                    ${vehicle.tachograph_mode === 'rest' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300' :
                      vehicle.tachograph_mode === 'drive' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400' :
                      vehicle.tachograph_mode === 'work' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400' :
                      'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'}
                  `}>
                    {vehicle.tachograph_mode}
                  </span>
                )}
                {vehicle.driver_card_present === true && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] text-[9px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    Card: {vehicle.driver_card_id || 'OK'}
                  </span>
                )}
                {vehicle.driver_card_present === false && speed_kmh > 5 && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] text-[9px] font-bold bg-rose-500 text-white animate-pulse shadow-sm">
                    NO DRIVER CARD
                  </span>
                )}
              </div>

              {aetrStatus === 'ok' ? (
                <span className="inline-flex items-center text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                  AETR OK
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-1 ${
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

          {/* CAN-bus Engine & Vitals Section (TELE-01, TELE-02, ETA-02) */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span>CAN-bus Vitals</span>
                {is_idling && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                      (idle_duration_min ?? 0) >= 15
                        ? 'bg-amber-500 text-slate-950 animate-pulse'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                    }`}
                  >
                    Idling {(idle_duration_min ?? 0) > 0 ? `${idle_duration_min}m` : ''}
                  </span>
                )}
              </span>
              {odometer_km && (
                <span className="text-[10px] text-slate-400 font-mono">
                  {odometer_km.toLocaleString()} km
                </span>
              )}
            </div>

            {/* Fuel gauge & rate */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-slate-500 dark:text-slate-400">Fuel Level</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {fuel_pct ?? '--'}%
                  {fuel_rate_lh !== null && fuel_rate_lh !== undefined && (
                    <span className="text-slate-400 font-normal ml-1">({fuel_rate_lh} L/h)</span>
                  )}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    (fuel_pct ?? 0) > 35
                      ? 'bg-emerald-500'
                      : (fuel_pct ?? 0) > 15
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, fuel_pct ?? 0))}%` }}
                />
              </div>
            </div>

            {/* RPM & Coolant Temp */}
            <div className="grid grid-cols-2 gap-2 text-[10px] pt-1">
              <div className="p-1.5 rounded bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <span className="text-slate-400 block text-[9px]">Engine RPM</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {rpm !== null && rpm !== undefined ? `${rpm.toLocaleString()} rpm` : 'N/A'}
                </span>
              </div>
              <div className="p-1.5 rounded bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <span className="text-slate-400 block text-[9px]">Coolant Temp</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {coolant_temp_c !== null && coolant_temp_c !== undefined ? `${coolant_temp_c} °C` : 'N/A'}
                </span>
              </div>
            </div>
          </div>

          {/* Corridor Info */}
          {route && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex flex-col gap-1 text-slate-600 dark:text-slate-400 mb-1">
                <div className="flex items-center justify-between">
                  <span className="truncate font-medium">
                    {route.origin} → {route.destination}
                  </span>
                  <span className="text-[10px] text-slate-500 whitespace-nowrap ml-2 font-bold">
                    ETA {fmtEta(route.eta)}
                  </span>
                </div>
                {route.aetr_delay_min && route.aetr_delay_min > 0 ? (
                  <div className="flex justify-end">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400" title={route.rest_explanation}>
                      +{route.aetr_delay_min}m AETR Rest Factored In
                    </span>
                  </div>
                ) : null}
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
  stopType: 'pickup' | 'delivery' | 'relay';
  status: string;
  locationName: string;
  coordinates: [number, number];
  isDetour?: boolean;
}

export function StopPinMarker({
  stopNumber,
  stopType,
  status,
  locationName,
  coordinates,
  isDetour = false,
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
  const isRelay = stopType === 'relay';

  const borderClass = isDetour
    ? 'border-indigo-500 text-indigo-700 dark:text-indigo-300'
    : isPickup
    ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
    : isRelay
    ? 'border-purple-500 text-purple-700 dark:text-purple-400'
    : 'border-blue-500 text-blue-700 dark:text-blue-400';
  const bgClass = isFinished
    ? 'opacity-70 bg-slate-100 dark:bg-slate-800'
    : 'bg-white dark:bg-slate-900';
  const ringPulse = isDetour
    ? 'ring-4 ring-indigo-500/60 scale-110'
    : isArrived
    ? 'ring-2 ring-emerald-400 ring-offset-1 animate-pulse'
    : '';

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
              {isDetour ? `+${stopType.toUpperCase()} (DETOUR)` : `Stop #${stopNumber} · ${stopType}`}
            </span>
            <div className="flex items-center gap-1">
              {isDetour && (
                <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-indigo-500/20 text-indigo-600 dark:text-indigo-400">
                  Detour
                </span>
              )}
              <span className="capitalize text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {status}
              </span>
            </div>
          </div>
          <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">{locationName}</p>
          <p className="text-[10px] text-slate-400 font-mono">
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
