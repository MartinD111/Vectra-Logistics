'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import {
  Activity, AlertTriangle, Fuel, Clock, ShieldCheck, ChevronRight, Truck, Info,
} from 'lucide-react';
import { fleetApi, type TelematicsVehicle } from '../../lib/api/fleet.api';
import { useAuth } from '../../context/AuthContext';

export interface FleetHealthVitals {
  criticalDtcCount: number;
  criticalDtcPlates: string[];
  lowFuelCount: number | null;
  lowFuelVehicles: Array<{ plate: string; fuel_pct: number }>;
  activeIdleCount: number | null;
  activeIdleVehicles: Array<{ plate: string; idle_duration_min: number }>;
  safetyAverage: number | null;
  safetyTier: 'emerald' | 'blue' | 'amber' | 'red' | null;
  totalVehicles: number;
}

type FleetHealthException = {
  severity?: string;
  kind?: string;
  detail?: Record<string, unknown> | null;
};

export type TelematicsDisplayState = 'loading' | 'error' | 'unavailable' | 'demo' | 'empty' | 'live';
export type ExceptionsDisplayState = 'loading' | 'error' | 'unavailable' | 'empty' | 'available';

export function getTelematicsDisplayState(
  isLoading: boolean,
  isError: boolean,
  snapshot?: { demo: boolean; vehicles: readonly unknown[] },
): TelematicsDisplayState {
  if (isLoading) return 'loading';
  if (isError) return 'error';
  if (!snapshot) return 'unavailable';
  if (snapshot.demo) return 'demo';
  return snapshot.vehicles.length > 0 ? 'live' : 'empty';
}

export function getExceptionsDisplayState(
  isLoading: boolean,
  isError: boolean,
  exceptions?: FleetHealthException[],
): ExceptionsDisplayState {
  if (isLoading) return 'loading';
  if (isError) return 'error';
  if (!exceptions) return 'unavailable';
  return exceptions.length > 0 ? 'available' : 'empty';
}

export function computeFleetHealthVitals(
  vehicles: TelematicsVehicle[],
  exceptions: FleetHealthException[] = [],
): FleetHealthVitals {
  // 1. Critical DTCs: exceptions with severity 'critical' or kind 'engine_fault'
  const criticalExceptions = exceptions.filter(
    (e) => e.severity === 'critical' || e.kind === 'engine_fault'
  );
  const criticalDtcPlates = Array.from(
    new Set(
      criticalExceptions
        .map((exception) => {
          const plate = exception.detail?.license_plate ?? exception.detail?.plate;
          return typeof plate === 'string' ? plate : '';
        })
        .filter((plate) => plate.length > 0)
    )
  );
  const criticalDtcCount = Math.max(criticalExceptions.length, criticalDtcPlates.length);

  // 2. Low Fuel (<15%)
  const fuelReadings = vehicles.filter((vehicle) =>
    typeof vehicle.fuel_pct === 'number' && Number.isFinite(vehicle.fuel_pct)
  );
  const lowFuelVehicles = fuelReadings
    .filter((vehicle) => (vehicle.fuel_pct as number) < 15)
    .map((v) => ({ plate: v.plate, fuel_pct: v.fuel_pct as number }));

  // 3. Active Idling (>15m)
  const idleReadings = vehicles.filter((vehicle) =>
    typeof vehicle.is_idling === 'boolean' &&
    typeof vehicle.idle_duration_min === 'number' &&
    Number.isFinite(vehicle.idle_duration_min)
  );
  const activeIdleVehicles = idleReadings
    .filter((vehicle) => vehicle.is_idling && (vehicle.idle_duration_min as number) >= 15)
    .map((v) => ({ plate: v.plate, idle_duration_min: v.idle_duration_min ?? 0 }));

  // 4. Fleet Safety Average
  const scores = vehicles
    .map((v) => v.safetyScore)
    .filter((score): score is number => typeof score === 'number' && Number.isFinite(score));
  const safetyAverage = scores.length > 0
    ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
    : null;

  let safetyTier: FleetHealthVitals['safetyTier'] = null;
  if (safetyAverage !== null) {
    if (safetyAverage >= 90) safetyTier = 'emerald';
    else if (safetyAverage >= 75) safetyTier = 'blue';
    else if (safetyAverage >= 60) safetyTier = 'amber';
    else safetyTier = 'red';
  }

  return {
    criticalDtcCount,
    criticalDtcPlates,
    lowFuelCount: fuelReadings.length > 0 ? lowFuelVehicles.length : null,
    lowFuelVehicles,
    activeIdleCount: idleReadings.length > 0 ? activeIdleVehicles.length : null,
    activeIdleVehicles,
    safetyAverage,
    safetyTier,
    totalVehicles: vehicles.length,
  };
}

export function FleetHealthWidget() {
  const router = useRouter();
  const { user } = useAuth();
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  const {
    data: snapshot,
    isLoading: loadingTelematics,
    isError: telematicsError,
  } = useQuery({
    queryKey: ['fleet', user?.company_id, 'telematics'],
    queryFn: fleetApi.telematics,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  const {
    data: exceptions,
    isLoading: loadingExceptions,
    isError: exceptionsError,
  } = useQuery({
    queryKey: ['fleet', user?.company_id, 'exceptions'],
    queryFn: fleetApi.listExceptions,
    staleTime: 15_000,
  });

  const telemetryState = getTelematicsDisplayState(
    loadingTelematics,
    telematicsError,
    snapshot,
  );
  const exceptionsState = getExceptionsDisplayState(
    loadingExceptions,
    exceptionsError,
    exceptions,
  );

  const vitals = useMemo(() => {
    return computeFleetHealthVitals(snapshot?.vehicles ?? [], exceptions ?? []);
  }, [snapshot?.vehicles, exceptions]);

  const tierColors = {
    emerald: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800',
    blue: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800',
    amber: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800',
    red: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800',
  };

  const exceptionsAvailable = exceptionsState === 'empty' || exceptionsState === 'available';
  const criticalDtcCount = exceptionsAvailable ? vitals.criticalDtcCount : null;
  const telemetryNotices: Record<Exclude<TelematicsDisplayState, 'live'>, string> = {
    loading: 'Loading fleet telemetry…',
    error: 'Fleet telemetry could not be loaded. Current vehicle health is unavailable.',
    unavailable: 'Fleet telemetry is unavailable. No current vehicle health can be confirmed.',
    demo: 'Generated sample readings are not live fleet data. Operational telematics metrics are hidden.',
    empty: 'No vehicles are reporting telemetry for this workspace.',
  };

  return (
    <div className="w-full rounded-2xl border border-gray-200 dark:border-dark-border bg-white dark:bg-dark-card shadow-sm overflow-hidden transition">
      {/* Top Banner Bar */}
      <div className="px-5 py-3.5 bg-gradient-to-r from-gray-50 to-white dark:from-slate-800/60 dark:to-dark-card border-b border-gray-100 dark:border-dark-border/60 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
              Fleet health
              {telemetryState === 'demo' && (
                <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 rounded-full">
                  Demo data
                </span>
              )}
              {telemetryState === 'live' && vitals.totalVehicles > 0 && (
                <span className="text-[11px] font-normal text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                  {vitals.totalVehicles} reporting vehicles
                </span>
              )}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Vehicle telemetry and reported fleet exceptions
            </p>
          </div>
        </div>

        {telemetryState === 'live' && (
          <button
            type="button"
            onClick={() => router.push('/dispatch')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 transition"
          >
            <span>Open dispatch</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {telemetryState !== 'live' && (
        <div
          role={telemetryState === 'error' ? 'alert' : 'status'}
          className={`mx-5 mt-4 rounded-xl border px-4 py-3 text-sm ${telemetryState === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200' : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200'}`}
        >
          {telemetryNotices[telemetryState]}
        </div>
      )}

      {/* 4 KPI Hero Tiles */}
      <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Tile 1: Critical DTCs */}
        <div
          onClick={() => { if (criticalDtcCount !== null && criticalDtcCount > 0) router.push('/dispatch?filter=critical_dtc'); }}
          onMouseEnter={() => setActiveTooltip('dtc')}
          onMouseLeave={() => setActiveTooltip(null)}
          className={`relative p-4 rounded-xl border border-gray-200/80 dark:border-dark-border/80 bg-gray-50/50 dark:bg-slate-800/30 transition group ${criticalDtcCount !== null && criticalDtcCount > 0 ? 'cursor-pointer hover:border-rose-400 dark:hover:border-rose-600' : ''}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Critical DTCs</span>
            {criticalDtcCount !== null && criticalDtcCount > 0 ? (
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
              </span>
            ) : (
              <span className={`w-2 h-2 rounded-full ${criticalDtcCount === null ? 'bg-gray-400' : 'bg-emerald-500'}`} />
            )}
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl font-black ${criticalDtcCount !== null && criticalDtcCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-gray-900 dark:text-white'}`}>
              {loadingExceptions ? '…' : criticalDtcCount ?? '—'}
            </span>
            <span className="text-xs text-gray-500">
              {criticalDtcCount === null ? 'status unavailable' : criticalDtcCount === 1 ? 'critical exception' : 'critical exceptions'}
            </span>
          </div>

          <div className="mt-1 flex items-center gap-1 text-[11px] text-gray-500 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition">
            <AlertTriangle className="w-3 h-3 text-rose-500" />
            <span>
              {criticalDtcCount === null
                ? exceptionsState === 'error' ? 'Could not load exception status' : 'Exception status unavailable'
                : criticalDtcCount > 0 ? 'Critical engine-fault exceptions reported' : 'No critical engine-fault exceptions reported'}
            </span>
          </div>

          {activeTooltip === 'dtc' && criticalDtcCount !== null && vitals.criticalDtcPlates.length > 0 && (
            <div className="absolute z-20 left-4 right-4 bottom-full mb-2 p-2.5 bg-gray-900 text-white text-xs rounded-lg shadow-xl pointer-events-none">
              <div className="font-semibold text-rose-400 mb-1">Affected Vehicles:</div>
              <div className="flex flex-wrap gap-1">
                {vitals.criticalDtcPlates.map((p) => (
                  <span key={p} className="px-1.5 py-0.5 rounded bg-gray-800 text-[10px] font-mono">
                    {p}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {telemetryState === 'live' && <>
        {/* Tile 2: Low Fuel (<15%) */}
        <div
          onClick={() => router.push('/dispatch?filter=low_fuel')}
          onMouseEnter={() => setActiveTooltip('fuel')}
          onMouseLeave={() => setActiveTooltip(null)}
          className="relative p-4 rounded-xl border border-gray-200/80 dark:border-dark-border/80 bg-gray-50/50 dark:bg-slate-800/30 hover:border-amber-400 dark:hover:border-amber-600 transition cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Low Fuel (&lt;15%)</span>
            <Fuel className={`w-4 h-4 ${vitals.lowFuelCount !== null && vitals.lowFuelCount > 0 ? 'text-amber-500' : 'text-gray-400'}`} />
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl font-black ${vitals.lowFuelCount !== null && vitals.lowFuelCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-900 dark:text-white'}`}>
              {vitals.lowFuelCount ?? '—'}
            </span>
            <span className="text-xs text-gray-500">trucks low</span>
          </div>

          <div className="mt-1 flex items-center gap-1 text-[11px] text-gray-500 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition">
            <Info className="w-3 h-3 text-amber-500" />
            <span>
              {vitals.lowFuelCount === null
                ? 'Fuel readings unavailable'
                : vitals.lowFuelCount > 0 ? 'Low fuel readings reported' : 'No reported fuel readings below 15%'}
            </span>
          </div>

          {activeTooltip === 'fuel' && vitals.lowFuelVehicles.length > 0 && (
            <div className="absolute z-20 left-4 right-4 bottom-full mb-2 p-2.5 bg-gray-900 text-white text-xs rounded-lg shadow-xl pointer-events-none">
              <div className="font-semibold text-amber-400 mb-1">Vehicles Under 15%:</div>
              <div className="space-y-0.5">
                {vitals.lowFuelVehicles.map((v) => (
                  <div key={v.plate} className="flex justify-between text-[11px]">
                    <span className="font-mono">{v.plate}</span>
                    <span className="text-amber-300 font-bold">{v.fuel_pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Tile 3: Active Idling (>15m) */}
        <div
          onClick={() => router.push('/dispatch?filter=idling')}
          onMouseEnter={() => setActiveTooltip('idle')}
          onMouseLeave={() => setActiveTooltip(null)}
          className="relative p-4 rounded-xl border border-gray-200/80 dark:border-dark-border/80 bg-gray-50/50 dark:bg-slate-800/30 hover:border-blue-400 dark:hover:border-blue-600 transition cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Active Idle (&gt;15m)</span>
            <Clock className={`w-4 h-4 ${vitals.activeIdleCount !== null && vitals.activeIdleCount > 0 ? 'text-blue-500' : 'text-gray-400'}`} />
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl font-black ${vitals.activeIdleCount !== null && vitals.activeIdleCount > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-gray-900 dark:text-white'}`}>
              {vitals.activeIdleCount ?? '—'}
            </span>
            <span className="text-xs text-gray-500">stationary engine</span>
          </div>

          <div className="mt-1 flex items-center gap-1 text-[11px] text-gray-500 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition">
            <Truck className="w-3 h-3 text-blue-500" />
            <span>
              {vitals.activeIdleCount === null
                ? 'Idle readings unavailable'
                : vitals.activeIdleCount > 0 ? 'Extended idling reported' : 'No reported idling over 15 minutes'}
            </span>
          </div>

          {activeTooltip === 'idle' && vitals.activeIdleVehicles.length > 0 && (
            <div className="absolute z-20 left-4 right-4 bottom-full mb-2 p-2.5 bg-gray-900 text-white text-xs rounded-lg shadow-xl pointer-events-none">
              <div className="font-semibold text-blue-400 mb-1">Idling Beyond 15m:</div>
              <div className="space-y-0.5">
                {vitals.activeIdleVehicles.map((v) => (
                  <div key={v.plate} className="flex justify-between text-[11px]">
                    <span className="font-mono">{v.plate}</span>
                    <span className="text-blue-300 font-bold">{v.idle_duration_min} min</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Tile 4: Fleet Safety Average */}
        <div
          onClick={() => router.push('/dispatch?view=safety')}
          className="p-4 rounded-xl border border-gray-200/80 dark:border-dark-border/80 bg-gray-50/50 dark:bg-slate-800/30 hover:border-emerald-400 dark:hover:border-emerald-600 transition cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Fleet Safety Score</span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-gray-900 dark:text-white">
              {vitals.safetyAverage ?? '—'}
            </span>
            {vitals.safetyAverage !== null && <span className="text-xs text-gray-400">/ 100</span>}
            {vitals.safetyTier && (
              <span className={`ml-auto px-2 py-0.5 text-[10px] font-bold rounded-full border ${tierColors[vitals.safetyTier]}`}>
                {vitals.safetyTier.toUpperCase()}
              </span>
            )}
          </div>

          <div className="mt-1 flex items-center gap-1 text-[11px] text-gray-500 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition">
            <span>{vitals.safetyAverage === null ? 'Safety scores unavailable' : 'Average of reported driver scores'}</span>
          </div>
        </div>
        </>}
      </div>
    </div>
  );
}
