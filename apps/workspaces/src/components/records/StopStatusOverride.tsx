'use client';

import React from 'react';
import type { UseMutationResult } from '@tanstack/react-query';
import type { CollectionRecord, UpdateRecordInput } from '@/lib/api/records.api';
import { Lock } from 'lucide-react';

export function StopStatusOverride({
  record,
  onUpdateProps,
}: {
  record: CollectionRecord;
  onUpdateProps: (props: Record<string, unknown>) => void;
}) {
  const currentStatus = String(record.props.status || 'dispatched');
  const isOverridden = !!record.props.manual_override;

  const handleOverride = (newStatus: string) => {
    onUpdateProps({
      ...record.props,
      status: newStatus,
      manual_override: true,
    });
  };

  const clearOverride = () => {
    onUpdateProps({
      ...record.props,
      manual_override: false,
    });
  };

  const statuses = [
    { id: 'dispatched', label: 'Dispatched' },
    { id: 'arrived', label: 'Arrived' },
    { id: 'loaded', label: 'Loaded' },
    { id: 'in_transit', label: 'In Transit' },
    { id: 'delivered', label: 'Delivered' },
  ];

  return (
    <div className="flex flex-col gap-2 w-full mt-1">
      <div className="flex flex-wrap gap-1">
        {statuses.map((s) => {
          const active = currentStatus === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => handleOverride(s.id)}
              className={`rounded-full text-[10px] font-semibold px-2 py-0.5 transition-colors ${
                active
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700'
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      
      {isOverridden && (
        <div className="flex items-center gap-1.5 mt-1 text-[10px] text-amber-600 dark:text-amber-400 font-bold tracking-wide uppercase bg-amber-50 dark:bg-amber-900/20 px-2 py-1 rounded w-fit">
          <Lock className="w-3 h-3" />
          Manual Override
          <button
            type="button"
            onClick={clearOverride}
            className="ml-2 underline text-amber-700 dark:text-amber-300 hover:text-amber-800"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
