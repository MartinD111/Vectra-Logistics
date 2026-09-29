'use client';

import React from 'react';
import {
  AlertTriangle,
  RotateCcw,
  Radio,
  CheckCircle2,
  ShieldAlert,
  Globe,
} from 'lucide-react';
import type { TenderStageLoad, ControlTowerFunnelData } from '@/lib/api/tendering.api';
import { TenderCard } from './TenderCard';

interface ControlTowerFunnelProps {
  stages?: ControlTowerFunnelData['stages'];
  searchQuery?: string;
  onCardClick: (load: TenderStageLoad) => void;
  onForceTimeout?: (tenderId: string) => Promise<any>;
  onExtendTimeout?: (tenderId: string, minutes: number) => Promise<any>;
  onWithdraw?: (loadId: string) => Promise<any>;
  onApproveMargin?: (loadId: string) => Promise<any>;
  onStartWaterfall?: (loadId: string) => Promise<any>;
}

export function ControlTowerFunnel({
  stages,
  searchQuery = '',
  onCardClick,
  onForceTimeout,
  onExtendTimeout,
  onWithdraw,
  onApproveMargin,
  onStartWaterfall,
}: ControlTowerFunnelProps) {
  const filterList = (list: TenderStageLoad[] = []) => {
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(
      (item) =>
        item.load_number.toLowerCase().includes(q) ||
        item.origin.toLowerCase().includes(q) ||
        item.destination.toLowerCase().includes(q) ||
        item.active_tender?.carrier_name?.toLowerCase().includes(q) ||
        item.active_tender?.carrier_scac?.toLowerCase().includes(q)
    );
  };

  const columns = [
    {
      key: 'pending_review',
      title: 'Pending Margin Review',
      loads: filterList(stages?.pending_review),
      icon: AlertTriangle,
      color: 'text-amber-500',
      badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
      borderClass: 'border-amber-200/60 dark:border-amber-900/30',
      emptyText: 'No loads pending margin sign-off.',
    },
    {
      key: 'queued',
      title: 'Waterfall Queued',
      loads: filterList(stages?.queued),
      icon: RotateCcw,
      color: 'text-blue-500',
      badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
      borderClass: 'border-blue-200/60 dark:border-blue-900/30',
      emptyText: 'No loads currently queued for autonomous tendering.',
    },
    {
      key: 'active',
      title: 'Active Offer',
      loads: filterList(stages?.active),
      icon: Radio,
      color: 'text-indigo-500 animate-pulse',
      badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
      borderClass: 'border-indigo-200/60 dark:border-indigo-900/30',
      emptyText: 'No active offers currently ticking.',
    },
    {
      key: 'spot_market',
      title: 'Spot Market Exchanges',
      loads: filterList(stages?.spot_market),
      icon: Globe,
      color: 'text-purple-600 dark:text-purple-400',
      badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300',
      borderClass: 'border-purple-200/60 dark:border-purple-900/30',
      emptyText: 'No loads currently active on spot exchanges.',
    },
    {
      key: 'booked',
      title: 'Booked / Accepted',
      loads: filterList(stages?.booked),
      icon: CheckCircle2,
      color: 'text-emerald-500',
      badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
      borderClass: 'border-emerald-200/60 dark:border-emerald-900/30',
      emptyText: 'No carrier-accepted loads in current cycle.',
    },
    {
      key: 'exhausted',
      title: 'Exhausted / Manual',
      loads: filterList(stages?.exhausted),
      icon: ShieldAlert,
      color: 'text-rose-500',
      badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
      borderClass: 'border-rose-200/60 dark:border-rose-900/30',
      emptyText: 'No loads currently requiring manual fallback.',
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-6 gap-3.5 items-start overflow-x-auto pb-4 min-w-[1500px]">
      {columns.map((col) => {
        const Icon = col.icon;
        return (
          <div
            key={col.key}
            className={`flex flex-col rounded-xl bg-slate-50/70 dark:bg-slate-900/40 border ${col.borderClass} p-3 min-w-[240px]`}
          >
            {/* Column Header */}
            <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-200/70 dark:border-dark-border/60">
              <div className="flex items-center gap-1.5 truncate">
                <Icon className={`w-4 h-4 ${col.color}`} />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                  {col.title}
                </span>
              </div>
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${col.badgeClass}`}
              >
                {col.loads.length}
              </span>
            </div>

            {/* Column Cards */}
            <div className="flex flex-col gap-2.5 min-h-[140px]">
              {col.loads.length > 0 ? (
                col.loads.map((load) => (
                  <TenderCard
                    key={load.id}
                    load={load}
                    onCardClick={onCardClick}
                    onForceTimeout={onForceTimeout}
                    onExtendTimeout={onExtendTimeout}
                    onWithdraw={onWithdraw}
                    onApproveMargin={onApproveMargin}
                    onStartWaterfall={onStartWaterfall}
                  />
                ))
              ) : (
                <div className="flex flex-col items-center justify-center p-6 text-center text-xs text-slate-400 bg-white/40 dark:bg-dark-card/20 rounded-lg border border-dashed border-slate-200 dark:border-dark-border/60 h-full min-h-[120px]">
                  <p>{col.emptyText}</p>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
