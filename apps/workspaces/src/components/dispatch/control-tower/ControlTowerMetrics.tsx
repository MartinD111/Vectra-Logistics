'use client';

import React from 'react';
import { Radio, CheckCircle2, Clock, AlertTriangle, Globe } from 'lucide-react';
import type { ControlTowerMetrics as MetricsType } from '@/lib/api/tendering.api';

interface ControlTowerMetricsProps {
  metrics?: MetricsType;
  isLoading?: boolean;
}

export function ControlTowerMetrics({ metrics, isLoading }: ControlTowerMetricsProps) {
  const cards = [
    {
      title: 'Active Tenders',
      value: isLoading ? '-' : metrics?.active_tenders_count ?? 0,
      subtext: 'Live timeouts ticking',
      icon: Radio,
      iconColor: 'text-indigo-500 animate-pulse',
      bgColor: 'bg-indigo-50 dark:bg-indigo-950/30',
      borderColor: 'border-indigo-200 dark:border-indigo-900/50',
    },
    {
      title: 'Auto-Tender Win Rate',
      value: isLoading ? '-' : `${metrics?.auto_tender_win_rate ?? 0}%`,
      subtext: 'Carriers accepting autonomous offers',
      icon: CheckCircle2,
      iconColor: 'text-emerald-500',
      bgColor: 'bg-emerald-50 dark:bg-emerald-950/30',
      borderColor: 'border-emerald-200 dark:border-emerald-900/50',
    },
    {
      title: 'Avg Acceptance Time',
      value: isLoading ? '-' : `${metrics?.avg_acceptance_minutes ?? 0}m`,
      subtext: 'Speed to carrier confirmation',
      icon: Clock,
      iconColor: 'text-blue-500',
      bgColor: 'bg-blue-50 dark:bg-blue-950/30',
      borderColor: 'border-blue-200 dark:border-blue-900/50',
    },
    {
      title: 'Pending Margin Review',
      value: isLoading ? '-' : metrics?.pending_margin_review_count ?? 0,
      subtext: '< 15% margin threshold',
      icon: AlertTriangle,
      iconColor: 'text-amber-500',
      bgColor: 'bg-amber-50 dark:bg-amber-950/30',
      borderColor: 'border-amber-200 dark:border-amber-900/50',
    },
    {
      title: 'Active Spot Postings',
      value: isLoading ? '-' : metrics?.active_spot_postings_count ?? 0,
      subtext: 'Live on connected exchanges',
      icon: Globe,
      iconColor: 'text-purple-500',
      bgColor: 'bg-purple-50 dark:bg-purple-950/30',
      borderColor: 'border-purple-200 dark:border-purple-900/50',
      badges: (
        <div className="flex gap-1 ml-2">
          <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">Timo</span>
          <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300">Transp</span>
        </div>
      )
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3 md:gap-4 mb-6">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.title}
            className="p-4 rounded-xl border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card shadow-sm flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {card.title}
              </span>
              <div className={`p-1.5 rounded-lg ${card.bgColor}`}>
                <Icon className={`w-4 h-4 ${card.iconColor}`} />
              </div>
            </div>
            <div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                {card.value}
              </div>
              <div className="mt-1 flex items-center justify-between">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {card.subtext}
                </p>
                {card.badges && card.badges}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
