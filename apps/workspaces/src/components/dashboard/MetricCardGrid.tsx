'use client';

import React from 'react';
import { useCustomerView } from '../../lib/hooks/useCustomerView';
import { MetricQualityBadge } from '../metrics/MetricQualityBadge';
import { MetricQualityStatus } from '../../lib/api/metrics.api';
import { RefreshCw, TrendingUp, TrendingDown, Minus } from 'lucide-react';

export interface DashboardMetric {
  id: string;
  name: string;
  value: string;
  qualityStatus: MetricQualityStatus;
  trend?: 'up' | 'down' | 'flat';
  trendValue?: string;
}

export interface MetricCardGridProps {
  metrics: DashboardMetric[];
  onMetricClick?: (metricId: string) => void;
  onRecalculate?: (metricId: string) => void;
}

export function MetricCardGrid({ metrics, onMetricClick, onRecalculate }: MetricCardGridProps) {
  const { isCustomerView } = useCustomerView();

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {metrics.map((metric) => (
        <div
          key={metric.id}
          onClick={() => onMetricClick?.(metric.id)}
          className="saas-card bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-5 cursor-pointer hover:shadow-md transition-all flex flex-col justify-between"
        >
          <div className="flex items-start justify-between mb-3">
            <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400 line-clamp-2 pr-2">
              {metric.name}
            </h4>
            <div className="shrink-0">
              <MetricQualityBadge status={metric.qualityStatus} />
            </div>
          </div>
          
          <div className="mt-auto">
            <div className="flex items-end gap-2 mb-1">
              <span className="text-2xl font-bold text-gray-900 dark:text-white leading-none">
                {metric.value}
              </span>
            </div>
            
            <div className="flex items-center justify-between mt-3">
              <div className="flex items-center gap-1.5 text-xs">
                {metric.trend === 'up' && (
                  <span className="flex items-center text-emerald-600 dark:text-emerald-400 font-medium">
                    <TrendingUp className="w-3.5 h-3.5 mr-1" />
                    {metric.trendValue || 'Up'}
                  </span>
                )}
                {metric.trend === 'down' && (
                  <span className="flex items-center text-red-600 dark:text-red-400 font-medium">
                    <TrendingDown className="w-3.5 h-3.5 mr-1" />
                    {metric.trendValue || 'Down'}
                  </span>
                )}
                {metric.trend === 'flat' && (
                  <span className="flex items-center text-gray-500 dark:text-gray-400 font-medium">
                    <Minus className="w-3.5 h-3.5 mr-1" />
                    {metric.trendValue || 'No change'}
                  </span>
                )}
              </div>
              
              {!isCustomerView && (metric.qualityStatus === 'stale' || metric.qualityStatus === 'missing') && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onRecalculate?.(metric.id);
                  }}
                  className="flex items-center gap-1 text-xs font-semibold text-primary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors p-1"
                  title="Recalculate"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span className="sr-only sm:not-sr-only sm:inline-block">Recalculate</span>
                </button>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
