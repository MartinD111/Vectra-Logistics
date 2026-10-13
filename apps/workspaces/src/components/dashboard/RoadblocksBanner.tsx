'use client';

import React, { useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, Play, Check, Wrench } from 'lucide-react';

export interface RoadblockItem {
  id: string;
  title: string;
  description: string;
  status?: 'awaiting_approval' | 'failed';
  qualityStatus?: 'missing';
}

export interface RoadblocksBannerProps {
  items: RoadblockItem[];
  summaryState: 'loading' | 'error' | 'success';
  onRefresh: () => void;
  onApprove?: (id: string) => void;
  onRetry?: (id: string) => void;
  onResolve?: (id: string) => void;
}

export function RoadblocksBanner({ items, summaryState, onRefresh, onRetry, onApprove, onResolve }: RoadblocksBannerProps) {
  const [confirmRetryId, setConfirmRetryId] = useState<string | null>(null);

  if (summaryState === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex items-center gap-3 p-4 bg-gray-50 dark:bg-slate-900/40 border border-gray-200 dark:border-slate-800 rounded-xl">
        <Loader2 className="w-5 h-5 text-gray-400 animate-spin" />
        <span className="text-sm font-medium text-gray-600 dark:text-gray-300">
          Checking for blockers and pending approvals…
        </span>
      </div>
    );
  }

  if (summaryState === 'error') {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-xl">
        <div className="flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-500" />
          <span className="text-sm font-medium text-red-800 dark:text-red-300">
            Action items couldn’t be loaded.
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 rounded-md text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-950/40 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex items-center gap-3 p-4 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 rounded-xl">
        <CheckCircle2 className="w-5 h-5 text-emerald-500" />
        <span className="text-sm font-medium text-emerald-800 dark:text-emerald-400">
          All clear — no blockers or pending approvals.
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-amber-500" />
        Action Required
      </h3>
      <div className="grid gap-3">
        {items.map((item) => {
          let borderClass = 'border-l-4 border-gray-300';
          let actionButton = null;

          if (item.status === 'awaiting_approval') {
            borderClass = 'border-l-4 border-violet-500';
            actionButton = (
              <button
                onClick={() => onApprove?.(item.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-50 text-violet-600 hover:bg-violet-100 dark:bg-violet-900/30 dark:text-violet-400 dark:hover:bg-violet-900/50 rounded-md text-xs font-semibold transition-colors"
              >
                <Check className="w-3.5 h-3.5" /> Approve Run
              </button>
            );
          } else if (item.status === 'failed') {
            borderClass = 'border-l-4 border-red-500';
            const isConfirming = confirmRetryId === item.id;
            actionButton = isConfirming ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-600 dark:text-red-400 max-w-[200px] leading-tight">
                  This will re-execute the failed program run. Any previous output will be superseded.
                </span>
                <button
                  onClick={() => {
                    onRetry?.(item.id);
                    setConfirmRetryId(null);
                  }}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-md text-xs font-semibold transition-colors"
                >
                  Confirm Retry
                </button>
                <button
                  onClick={() => setConfirmRetryId(null)}
                  className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-300 rounded-md text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmRetryId(item.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50 rounded-md text-xs font-semibold transition-colors"
              >
                <Play className="w-3.5 h-3.5" /> Retry Run
              </button>
            );
          } else if (item.qualityStatus === 'missing') {
            borderClass = 'border-l-4 border-amber-500';
            actionButton = (
              <button
                onClick={() => onResolve?.(item.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 dark:hover:bg-amber-900/50 rounded-md text-xs font-semibold transition-colors"
              >
                <Wrench className="w-3.5 h-3.5" /> Resolve Issue
              </button>
            );
          }

          return (
            <div
              key={item.id}
              className={`bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-lg p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${borderClass}`}
            >
              <div>
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white">{item.title}</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{item.description}</p>
              </div>
              <div className="shrink-0 flex items-center">
                {actionButton}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
