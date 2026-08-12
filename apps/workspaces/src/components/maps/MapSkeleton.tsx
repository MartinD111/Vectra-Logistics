'use client';

import React from 'react';

export function MapSkeleton() {
  return (
    <div className="w-full h-full min-h-[300px] bg-slate-200 animate-pulse rounded-md dark:bg-slate-800 flex items-center justify-center">
      <span className="text-slate-400 text-sm font-medium">Loading tracking map...</span>
    </div>
  );
}

export default MapSkeleton;
