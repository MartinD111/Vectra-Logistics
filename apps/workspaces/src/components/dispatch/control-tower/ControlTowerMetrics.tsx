'use client';

import React from 'react';
import { Radio, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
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
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6">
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
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                {card.subtext}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
