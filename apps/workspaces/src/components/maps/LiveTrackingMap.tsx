'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useSocketEvent } from '@vectra/data';
import MapSkeleton from './MapSkeleton';
import LoadMarker, { LoadMarkerProps } from './LoadMarker';

// Requirement: Dynamically import react-leaflet components with ssr: false to prevent SSR window issues
const MapContainer = dynamic(
  () => import('react-leaflet').then((mod) => mod.MapContainer),
  { ssr: false, loading: () => <MapSkeleton /> }
);

const TileLayer = dynamic(
  () => import('react-leaflet').then((mod) => mod.TileLayer),
  { ssr: false }
);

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

export function filterValidLoads<T extends { coordinates?: { lat?: number; lng?: number } | null }>(loads: T[]): T[] {
  if (!Array.isArray(loads)) return [];
  return loads.filter(
    (item) =>
      item &&
      item.coordinates &&
      typeof item.coordinates.lat === 'number' &&
      typeof item.coordinates.lng === 'number' &&
      !isNaN(item.coordinates.lat) &&
      !isNaN(item.coordinates.lng)
  );
}

export function LiveTrackingMap() {
  const [activeLoads, setActiveLoads] = useState<ActiveLoadLocation[]>([]);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Requirement: Listen to socket event load.location.updated
  useSocketEvent<ActiveLoadLocation>('load.location.updated', (payload) => {
    if (!payload || !payload.loadId) return;

    setActiveLoads((prev) => {
      const existingIndex = prev.findIndex((item) => item.loadId === payload.loadId);
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = payload;
        return updated;
      }
      return [...prev, payload];
    });
  });

  if (!isMounted) {
    return <MapSkeleton />;
  }

  const validActiveLoads = filterValidLoads(activeLoads);
  const defaultCenter: [number, number] = [45.8153, 15.9665]; // Zagreb / Europe default

  return (
    <div className="relative w-full h-full min-h-[400px] rounded-md overflow-hidden border border-slate-200 dark:border-slate-800">
      <MapContainer
        center={defaultCenter}
        zoom={6}
        style={{ width: '100%', height: '100%', minHeight: '400px' }}
        aria-label="Live Tracking Map"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {validActiveLoads.map((item) => (
          <LoadMarker
            key={item.loadId}
            load={{
              id: item.loadId,
              name: `Load ${item.loadId}`,
              driverName: item.driverId,
              vehicleId: item.vehicleId,
            }}
            coordinates={item.coordinates}
            status={item.status}
          />
        ))}
      </MapContainer>

      {/* Requirement: Empty state when no active loads/signals */}
      {validActiveLoads.length === 0 && (
        <div className="absolute inset-0 bg-slate-900/10 backdrop-blur-[1px] flex items-center justify-center pointer-events-none z-[1000]">
          <div className="bg-white/90 dark:bg-slate-900/90 px-4 py-2 rounded-md shadow-md border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-300">
            No active GPS signals
          </div>
        </div>
      )}
    </div>
  );
}

export default LiveTrackingMap;
