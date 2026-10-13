'use client';

import { AlertCircle, Loader2 } from 'lucide-react';
import type { FleetAnalyticsState } from '../../lib/fleet/fleetAiAnalytics';

export function StatusNotice({ state, onRetry }: { state: FleetAnalyticsState; onRetry: () => void }) {
  const messages: Partial<Record<FleetAnalyticsState, string>> = {
    loading: 'Checking whether live fleet readings are available…',
    error: 'Fleet readings could not be loaded. AI analysis is unavailable until the connection recovers.',
    unavailable: 'Fleet readings are unavailable for this workspace.',
    demo: 'Demo data — generated sample readings are not sent to AI or shown as operational insights.',
    empty: 'No live vehicle readings are available to analyze yet.',
  };
  const isError = state === 'error' || state === 'unavailable';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
        isError
          ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200'
          : 'border-gray-200 bg-gray-50 text-gray-700 dark:border-slate-800 dark:bg-slate-900/40 dark:text-gray-300'
      }`}
    >
      <div className="flex items-center gap-2.5 text-sm">
        {state === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertCircle className="h-4 w-4" />}
        <span>{messages[state] ?? ''}</span>
      </div>
      {isError && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-current/20 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-amber-100 dark:bg-slate-900 dark:hover:bg-amber-950/40"
        >
          Retry
        </button>
      )}
    </div>
  );
}
