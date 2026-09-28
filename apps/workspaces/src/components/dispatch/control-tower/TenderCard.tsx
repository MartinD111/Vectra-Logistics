'use client';

import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Clock,
  FastForward,
  PlusCircle,
  CheckCircle,
  AlertTriangle,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import type { TenderStageLoad } from '@/lib/api/tendering.api';

interface TenderCardProps {
  load: TenderStageLoad;
  onCardClick: (load: TenderStageLoad) => void;
  onForceTimeout?: (tenderId: string) => Promise<any>;
  onExtendTimeout?: (tenderId: string, minutes: number) => Promise<any>;
  onWithdraw?: (loadId: string) => Promise<any>;
  onApproveMargin?: (loadId: string) => Promise<any>;
  onStartWaterfall?: (loadId: string) => Promise<any>;
}

export function TenderCard({
  load,
  onCardClick,
  onForceTimeout,
  onExtendTimeout,
  onWithdraw,
  onApproveMargin,
  onStartWaterfall,
}: TenderCardProps) {
  const activeTender = load.active_tender;

  // Local client-side ticking countdown timer for active offers
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() => {
    if (!activeTender?.expires_at) return 0;
    const diff = Math.floor(
      (new Date(activeTender.expires_at).getTime() - Date.now()) / 1000
    );
    return Math.max(0, diff);
  });

  const [isActionLoading, setIsActionLoading] = useState(false);

  useEffect(() => {
    if (!activeTender?.expires_at) return;

    // Recalculate on mount or prop update
    const calc = () => {
      const diff = Math.floor(
        (new Date(activeTender.expires_at).getTime() - Date.now()) / 1000
      );
      setSecondsRemaining(Math.max(0, diff));
    };
    calc();

    const interval = setInterval(calc, 1000);
    return () => clearInterval(interval);
  }, [activeTender?.expires_at]);

  const formatTimer = (totalSec: number) => {
    if (totalSec <= 0) return '00:00';
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Determine timer status badge styling
  const getTimerStyling = () => {
    if (secondsRemaining > 600) {
      // > 10m
      return {
        pill: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-400 dark:bg-emerald-950/40 dark:border-emerald-800/40',
        bar: 'bg-emerald-500',
      };
    } else if (secondsRemaining > 300) {
      // 5-10m
      return {
        pill: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800/40',
        bar: 'bg-amber-500',
      };
    } else {
      // < 5m
      return {
        pill: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-400 dark:bg-rose-950/40 dark:border-rose-800/40 animate-pulse',
        bar: 'bg-rose-500',
      };
    }
  };

  const timerStyle = getTimerStyling();

  const handleForceTimeout = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeTender || !onForceTimeout) return;
    setIsActionLoading(true);
    try {
      await onForceTimeout(activeTender.id);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleExtend = async (e: React.MouseEvent, min = 15) => {
    e.stopPropagation();
    if (!activeTender || !onExtendTimeout) return;
    setIsActionLoading(true);
    try {
      await onExtendTimeout(activeTender.id, min);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleApproveMargin = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onApproveMargin) return;
    setIsActionLoading(true);
    try {
      await onApproveMargin(load.id);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleStartWaterfall = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onStartWaterfall) return;
    setIsActionLoading(true);
    try {
      await onStartWaterfall(load.id);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleWithdraw = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onWithdraw) return;
    setIsActionLoading(true);
    try {
      await onWithdraw(load.id);
    } finally {
      setIsActionLoading(false);
    }
  };

  return (
    <div
      onClick={() => onCardClick(load)}
      className="p-3.5 rounded-xl border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card hover:border-indigo-400 dark:hover:border-indigo-600 shadow-sm transition-all cursor-pointer flex flex-col gap-2.5 group"
    >
      {/* Top Header: Load ID and Margin Pill */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-sm text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
          {load.load_number}
        </span>
        <div className="flex items-center gap-1.5">
          {load.margin_percent !== undefined && (
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                load.margin_percent >= 15
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-400 dark:bg-emerald-950/30 dark:border-emerald-800/40'
                  : 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/30 dark:border-amber-800/40'
              }`}
            >
              {load.margin_percent.toFixed(1)}% margin
            </span>
          )}
        </div>
      </div>

      {/* Origin -> Destination Route */}
      <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
        <span className="truncate max-w-[90px]">{load.origin}</span>
        <ArrowRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
        <span className="truncate max-w-[90px]">{load.destination}</span>
      </div>

      {/* Cargo and Rates */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-dark-border/60">
        <span>{load.cargo_weight ? `${load.cargo_weight.toLocaleString()} kg` : 'Full Truckload'}</span>
        <span className="font-semibold text-slate-700 dark:text-slate-300">
          €{load.agreed_rate ? load.agreed_rate.toLocaleString() : load.target_rate?.toLocaleString() ?? 0}
        </span>
      </div>

      {/* Active Offer Live Countdown & Carrier Info */}
      {activeTender && (
        <div className="mt-1 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-dark-border flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 truncate">
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                Rank #{activeTender.rank_order}
              </span>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                {activeTender.carrier_name || activeTender.carrier_scac}
              </span>
            </div>
            <div
              className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono font-bold border ${timerStyle.pill}`}
            >
              <Clock className="w-3 h-3" />
              <span>{secondsRemaining > 0 ? formatTimer(secondsRemaining) : 'Expiring...'}</span>
            </div>
          </div>

          {/* Quick Override Action Buttons */}
          <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/50 dark:border-dark-border/50">
            <button
              onClick={handleForceTimeout}
              disabled={isActionLoading}
              title="Force timeout and immediately cascade to next carrier"
              className="flex-1 flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-900/60 transition-colors disabled:opacity-50"
            >
              <FastForward className="w-3 h-3" />
              <span>Skip Carrier</span>
            </button>
            <button
              onClick={(e) => handleExtend(e, 15)}
              disabled={isActionLoading}
              title="Extend timeout by +15 minutes"
              className="flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-400 dark:hover:bg-indigo-900/60 transition-colors disabled:opacity-50"
            >
              <PlusCircle className="w-3 h-3" />
              <span>+15m</span>
            </button>
          </div>
        </div>
      )}

      {/* Pending Review Inline Action */}
      {load.approval_status === 'pending_review' && (
        <div className="mt-1 flex items-center gap-1.5">
          <button
            onClick={handleApproveMargin}
            disabled={isActionLoading}
            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/40 transition-colors disabled:opacity-50"
          >
            <CheckCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Approve & Start</span>
          </button>
        </div>
      )}

      {/* Queued State Inline Action */}
      {load.approval_status === 'approved' &&
        (!load.tender_status ||
          load.tender_status === 'unoffered' ||
          load.tender_status === 'queued') && (
          <div className="mt-1 flex items-center gap-1.5">
            <button
              onClick={handleStartWaterfall}
              disabled={isActionLoading}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/40 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Start Waterfall</span>
            </button>
          </div>
        )}

      {/* Exhausted State Badge / Actions */}
      {(load.tender_status === 'manual_review' ||
        load.tender_status === 'withdrawn' ||
        load.approval_reason === 'WATERFALL_EXHAUSTED') && (
        <div className="mt-1 flex items-center justify-between text-[11px] text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 p-2 rounded-lg border border-rose-200 dark:border-rose-900/40">
          <div className="flex items-center gap-1 truncate font-medium">
            <ShieldAlert className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">
              {load.tender_status === 'withdrawn' ? 'Withdrawn' : 'Carriers Exhausted'}
            </span>
          </div>
          <button
            onClick={handleStartWaterfall}
            disabled={isActionLoading}
            className="px-2 py-0.5 text-[10px] font-semibold rounded bg-white dark:bg-dark-card border border-rose-300 text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition-colors"
          >
            Restart
          </button>
        </div>
      )}
    </div>
  );
}
