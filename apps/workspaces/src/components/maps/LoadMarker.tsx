'use client';

import React from 'react';
import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';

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
}

export function LoadMarker({ load, coordinates, status }: LoadMarkerProps) {
  if (!coordinates || typeof coordinates.lat !== 'number' || typeof coordinates.lng !== 'number' || isNaN(coordinates.lat) || isNaN(coordinates.lng)) return null;

  let statusColorClass = 'text-blue-600';
  if (status === 'Arrived' || status === 'arrived') {
    statusColorClass = 'text-emerald-600';
  } else if (status === 'Delayed' || status === 'delayed') {
    statusColorClass = 'text-rose-600';
  } else if (status === 'Disconnected' || status === 'disconnected') {
    statusColorClass = 'text-slate-400';
  }

  const customIcon = L.divIcon({
    className: 'custom-load-marker-icon',
    html: `<div class="w-6 h-6 rounded-full bg-white shadow-md border-2 border-current flex items-center justify-center ${statusColorClass}">
      <div class="w-2 h-2 rounded-full bg-current"></div>
    </div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });

  return (
    <Marker position={[coordinates.lat, coordinates.lng]} icon={customIcon}>
      <Popup className="vectra-map-popup">
        <div className="bg-white shadow-sm p-2 rounded-md border border-slate-100 dark:bg-slate-900 dark:border-slate-800 min-w-[160px]">
          <h4 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">{load.name}</h4>
          {load.driverName && (
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">Driver: {load.driverName}</p>
          )}
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-slate-500">Status:</span>
            <span className={`font-medium ${statusColorClass}`}>{status}</span>
          </div>
        </div>
      </Popup>
    </Marker>
  );
}

export default LoadMarker;
