'use client';

import React, { useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

export function FilterBar() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const updateFilters = useCallback(
    (key: string, value: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value === null) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
      router.replace(`?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  const applyPreset = (preset: string) => {
    const params = new URLSearchParams();
    if (preset === 'Roadblocks & Approvals') {
      params.set('status', 'blocked');
    } else if (preset === 'My Active Projects') {
      params.set('status', 'active');
      // Add logic for 'owner' if user info available
    } else if (preset === 'Missing Data Remediation') {
      params.set('quality', 'missing');
    } else if (preset === 'All Verified') {
      params.set('quality', 'exact');
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const currentStatus = searchParams.get('status') || '';
  const currentQuality = searchParams.get('quality') || '';
  const currentTimePeriod = searchParams.get('period') || '';

  return (
    <div className="sticky top-0 z-10 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-gray-200 dark:border-slate-800 p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-gray-500 dark:text-gray-400 mr-2">Presets:</span>
        {['Roadblocks & Approvals', 'My Active Projects', 'Missing Data Remediation', 'All Verified'].map((preset) => (
          <button
            key={preset}
            onClick={() => applyPreset(preset)}
            className="px-3 py-1 text-xs font-medium bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-300 rounded-full transition-colors"
          >
            {preset}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {/* Placeholder for Project multi-select */}
        <select 
          className="text-sm bg-transparent border-gray-300 dark:border-slate-700 rounded-md shadow-sm focus:border-primary-500 focus:ring-primary-500 dark:bg-slate-800 dark:text-white"
          title="Project"
          onChange={(e) => updateFilters('project', e.target.value || null)}
        >
          <option value="">All Projects</option>
          <option value="p1">Project 1</option>
        </select>

        {/* Placeholder for Owner multi-select */}
        <select 
          className="text-sm bg-transparent border-gray-300 dark:border-slate-700 rounded-md shadow-sm focus:border-primary-500 focus:ring-primary-500 dark:bg-slate-800 dark:text-white"
          title="Owner"
          onChange={(e) => updateFilters('owner', e.target.value || null)}
        >
          <option value="">All Owners</option>
          <option value="o1">Owner 1</option>
        </select>

        <select 
          value={currentStatus}
          onChange={(e) => updateFilters('status', e.target.value || null)}
          className="text-sm bg-transparent border-gray-300 dark:border-slate-700 rounded-md shadow-sm focus:border-primary-500 focus:ring-primary-500 dark:bg-slate-800 dark:text-white"
        >
          <option value="">Any Status</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
          <option value="completed">Completed</option>
        </select>

        <select 
          value={currentQuality}
          onChange={(e) => updateFilters('quality', e.target.value || null)}
          className="text-sm bg-transparent border-gray-300 dark:border-slate-700 rounded-md shadow-sm focus:border-primary-500 focus:ring-primary-500 dark:bg-slate-800 dark:text-white"
        >
          <option value="">Any Quality</option>
          <option value="exact">Exact</option>
          <option value="estimated">Estimated</option>
          <option value="stale">Stale</option>
          <option value="missing">Missing</option>
        </select>

        <select 
          value={currentTimePeriod}
          onChange={(e) => updateFilters('period', e.target.value || null)}
          className="text-sm bg-transparent border-gray-300 dark:border-slate-700 rounded-md shadow-sm focus:border-primary-500 focus:ring-primary-500 dark:bg-slate-800 dark:text-white"
        >
          <option value="">Total Time</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
      </div>
    </div>
  );
}
