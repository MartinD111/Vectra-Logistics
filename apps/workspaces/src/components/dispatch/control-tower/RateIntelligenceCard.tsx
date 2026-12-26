'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import {
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  Info,
  ExternalLink,
  RotateCcw,
  Sliders,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  useLoadRateIntelligence,
  useRefreshLoadRateIntelligence,
} from '@/lib/hooks/useSpotMarket';

interface RateIntelligenceCardProps {
  loadId: string;
  agreedRevenue?: number;
  targetRate?: number;
}

function formatCachedAge(isoString: string): string {
  try {
    const diffMs = Date.now() - new Date(isoString).getTime();
    const diffMins = Math.max(0, Math.floor(diffMs / 60000));
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const hours = Math.floor(diffMins / 60);
    return `${hours}h ${diffMins % 60}m ago`;
  } catch {
    return 'Recently';
  }
}

export function RateIntelligenceCard({
  loadId,
  agreedRevenue,
  targetRate,
}: RateIntelligenceCardProps) {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const integrationsHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/integrations') : '/integrations';
  const [sliderBaseRate, setSliderBaseRate] = useState<number | undefined>(undefined);
  const [isSensitivityOpen, setIsSensitivityOpen] = useState(false);

  const queryParams = sliderBaseRate !== undefined ? { baseRatePerKm: sliderBaseRate } : undefined;
  const { data: intelligence, isLoading, isError, refetch } = useLoadRateIntelligence(
    loadId,
    queryParams
  );
  const refreshMutation = useRefreshLoadRateIntelligence();

  const handleRefresh = async () => {
    try {
      await refreshMutation.mutateAsync({
        loadId,
        params: queryParams,
      });
    } catch (err) {
      console.error('Failed to force refresh rate intelligence:', err);
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 rounded-xl border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card shadow-sm flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-600 dark:text-indigo-400 mr-2" />
        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
          Loading live freight rate intelligence...
        </span>
      </div>
    );
  }

  if (isError || !intelligence) {
    return (
      <div className="p-4 rounded-xl border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card shadow-sm space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
            <TrendingUp className="w-4 h-4 text-indigo-500" />
            <span>Rate Intelligence Unavailable</span>
          </div>
          <button
            onClick={() => refetch()}
            className="text-xs text-indigo-600 hover:text-indigo-700 font-semibold"
          >
            Retry
          </button>
        </div>
        <p className="text-xs text-slate-500">
          Could not load live benchmark rates for this corridor.
        </p>
      </div>
    );
  }

  const { corridor, benchmark, comparison, metadata } = intelligence;
  const isRefreshing = refreshMutation.isPending;

  // Semaphore styling
  const semaphoreConfig = {
    favorable: {
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40',
      icon: CheckCircle2,
      label: 'Favorable Market',
    },
    neutral: {
      badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/40',
      icon: Info,
      label: 'Neutral Spread',
    },
    unfavorable: {
      badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/40',
      icon: AlertTriangle,
      label: 'Unfavorable Spot',
    },
  }[comparison.semaphore] || {
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Info,
    label: 'Neutral',
  };

  const SemaphoreIcon = semaphoreConfig.icon;

  return (
    <div className="p-4 rounded-xl border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card shadow-sm space-y-4">
      {/* Header with Title and Badges */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/40 flex items-center justify-center">
            <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider block">
              Live Rate Intelligence
            </span>
            <span className="text-[11px] text-slate-400">
              {corridor.corridorKey} • {corridor.distanceKm} km ({corridor.resolution.replace('_', ' ')})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Status Semaphore Badge */}
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${semaphoreConfig.badge}`}
          >
            <SemaphoreIcon className="w-3.5 h-3.5" />
            {semaphoreConfig.label}
          </span>

          {/* Simulated Badge */}
          {metadata.isSimulated && (
            <Link
              href={integrationsHref}
              title="Click to configure live exchange credentials"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/40 hover:bg-purple-100 dark:hover:bg-purple-900/60 transition-colors"
            >
              <Sparkles className="w-3 h-3 text-purple-500" />
              <span>Simulated</span>
              <ExternalLink className="w-2.5 h-2.5 opacity-60" />
            </Link>
          )}

          {/* Stale Badge */}
          {metadata.isStale && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800">
              Stale Snapshot
            </span>
          )}
        </div>
      </div>

      {/* Market Spread Bar */}
      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-dark-border space-y-2">
        <div className="flex items-baseline justify-between text-xs">
          <span className="text-slate-500 font-medium">Market Benchmark Spread</span>
          <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
            €{benchmark.ratePerKmEur.toFixed(2)} / km
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2 rounded bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/50">
            <span className="block text-[10px] text-slate-400 font-medium uppercase">Low</span>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 font-mono">
              €{benchmark.minEur.toLocaleString()}
            </span>
          </div>

          <div className="p-2 rounded bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60">
            <span className="block text-[10px] text-indigo-600 dark:text-indigo-400 font-bold uppercase">
              Average
            </span>
            <span className="text-sm font-extrabold text-indigo-700 dark:text-indigo-300 font-mono">
              €{benchmark.avgEur.toLocaleString()}
            </span>
          </div>

          <div className="p-2 rounded bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/50">
            <span className="block text-[10px] text-slate-400 font-medium uppercase">High</span>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 font-mono">
              €{benchmark.maxEur.toLocaleString()}
            </span>
          </div>
        </div>

        {benchmark.providers.length > 0 && (
          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-200/50 dark:border-slate-800">
            <span>
              Source: {benchmark.providers.map((p) => p.provider).join(' + ')}
            </span>
            <span>Confidence: {Math.round(benchmark.confidence * 100)}%</span>
          </div>
        )}
      </div>

      {/* Dual Delta Breakdown */}
      <div className="grid grid-cols-2 gap-3">
        {/* Margin vs Shipper Revenue */}
        <div className="p-3 rounded-lg border border-slate-200/80 dark:border-dark-border bg-slate-50/40 dark:bg-slate-900/30">
          <span className="text-[11px] text-slate-500 font-medium block mb-1">
            Spot Margin
          </span>
          <div className="flex items-baseline gap-1.5">
            <span
              className={`text-base font-bold font-mono ${
                comparison.spotMarginPct >= 15
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : comparison.spotMarginPct >= 10
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {comparison.spotMarginPct.toFixed(1)}%
            </span>
            <span className="text-xs text-slate-500 font-mono">
              (€{comparison.spotMarginEur > 0 ? `+${comparison.spotMarginEur.toFixed(0)}` : comparison.spotMarginEur.toFixed(0)})
            </span>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">
            vs Shipper €{comparison.shipperRevenueEur.toLocaleString()}
          </span>
        </div>

        {/* Carrier Cost Arbitrage */}
        <div className="p-3 rounded-lg border border-slate-200/80 dark:border-dark-border bg-slate-50/40 dark:bg-slate-900/30">
          <span className="text-[11px] text-slate-500 font-medium block mb-1">
            Carrier Arbitrage
          </span>
          {comparison.arbitrageDeltaEur !== undefined ? (
            <>
              <div className="flex items-baseline gap-1">
                <span
                  className={`text-base font-bold font-mono ${
                    comparison.arbitrageDeltaEur >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {comparison.arbitrageDeltaEur >= 0
                    ? `+€${comparison.arbitrageDeltaEur.toFixed(0)}`
                    : `-€${Math.abs(comparison.arbitrageDeltaEur).toFixed(0)}`}
                </span>
              </div>
              <span className="text-[10px] text-slate-400 mt-1 block">
                {comparison.arbitrageDeltaEur >= 0 ? 'Spot cheaper than fleet' : 'Spot above internal fleet'}
              </span>
            </>
          ) : (
            <>
              <span className="text-sm font-semibold text-slate-400">N/A</span>
              <span className="text-[10px] text-slate-400 mt-1 block">
                No internal quote recorded
              </span>
            </>
          )}
        </div>
      </div>

      {/* Recommended Posting Target & Margin Ceiling */}
      <div className="p-3 rounded-lg border border-slate-200/80 dark:border-dark-border bg-slate-50/30 dark:bg-slate-900/20 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Recommended Spot Tender:</span>
          <span className="font-mono font-bold text-slate-900 dark:text-white">
            €{comparison.recommendedPostRateEur.toLocaleString()}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">Margin Ceiling Buy Cap (15%):</span>
          <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
            €{comparison.maxTenderCapEur.toLocaleString()}
          </span>
        </div>

        {/* Ceiling Breached Alert */}
        {comparison.ceilingBreached && (
          <div className="flex items-center gap-2 p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/40 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>
              Warning: Market benchmark rate exceeds 15% margin ceiling cap (€
              {comparison.maxTenderCapEur.toLocaleString()}).
            </span>
          </div>
        )}
      </div>

      {/* Collapsible Sensitivity Tester Slider */}
      <div className="pt-1 border-t border-slate-100 dark:border-dark-border">
        <button
          type="button"
          onClick={() => setIsSensitivityOpen(!isSensitivityOpen)}
          className="flex items-center justify-between w-full text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 py-1 transition-colors"
        >
          <span className="flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-indigo-500" />
            Interactive Sensitivity Tester (What-If)
          </span>
          {isSensitivityOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {isSensitivityOpen && (
          <div className="mt-2.5 p-3 rounded-lg bg-indigo-50/40 dark:bg-slate-900/40 border border-indigo-100 dark:border-slate-800 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  Base Tariff Parameter
                </span>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-900">
                  €{(sliderBaseRate ?? benchmark.ratePerKmEur).toFixed(2)} / km
                </span>
              </div>
              <input
                type="range"
                min="1.20"
                max="2.50"
                step="0.05"
                value={sliderBaseRate ?? benchmark.ratePerKmEur}
                onChange={(e) => setSliderBaseRate(parseFloat(e.target.value))}
                className="w-full accent-indigo-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>€1.20 / km</span>
                <span>€2.50 / km</span>
              </div>
            </div>

            {sliderBaseRate !== undefined && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSliderBaseRate(undefined)}
                  className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Reset to Exchange Default
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Freshness & One-Click Force Refresh */}
      <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-dark-border text-xs text-slate-400">
        <span>Cached {formatCachedAge(metadata.cachedAt)}</span>
        <button
          type="button"
          disabled={isRefreshing}
          onClick={handleRefresh}
          className="flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 disabled:opacity-50 transition-colors"
        >
          {isRefreshing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Refreshing...</span>
            </>
          ) : (
            <>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Refresh Benchmark</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
export default RateIntelligenceCard;
