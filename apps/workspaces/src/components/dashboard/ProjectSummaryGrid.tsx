'use client';

import React from 'react';
import { useCustomerView } from '../../lib/hooks/useCustomerView';
import { MetricQualityBadge } from '../metrics/MetricQualityBadge';
import { MetricQualityStatus } from '../../lib/api/metrics.api';
import { RefreshCw, TrendingUp, TrendingDown, Minus } from 'lucide-react';

export interface ProjectMetric {
  id: string;
  name: string;
  value: string;
  qualityStatus: MetricQualityStatus;
  trend?: 'up' | 'down' | 'flat';
}

export interface ProjectSummary {
  id: string;
  name: string;
  progress: number;
  metrics: ProjectMetric[];
  hasStaleOrMissingMetrics?: boolean;
}

export interface ProjectSummaryGridProps {
  projects: ProjectSummary[];
  onProjectClick?: (projectId: string) => void;
  onRecalculate?: (projectId: string) => void;
}

export function ProjectSummaryGrid({ projects, onProjectClick, onRecalculate }: ProjectSummaryGridProps) {
  const { isCustomerView } = useCustomerView();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {projects.map((project) => (
        <div
          key={project.id}
          onClick={() => onProjectClick?.(project.id)}
          className="saas-card cursor-pointer bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-5 hover:shadow-lg hover:scale-[1.01] transition-all duration-200"
        >
          <div className="flex justify-between items-start mb-4">
            <h3 className="font-bold text-gray-900 dark:text-white truncate" title={project.name}>
              {project.name}
            </h3>
          </div>

          <div className="mb-5">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-gray-500 dark:text-gray-400">Progress</span>
              <span className="font-bold text-gray-700 dark:text-gray-300">{project.progress}%</span>
            </div>
            <div className="w-full bg-gray-100 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
              <div
                className="bg-primary-500 h-2 rounded-full transition-all duration-500"
                style={{ width: `${project.progress}%` }}
              />
            </div>
          </div>

          <div className="space-y-3">
            {project.metrics.slice(0, 4).map((metric) => (
              <div key={metric.id} className="flex items-center justify-between">
                <div className="flex items-center gap-2 overflow-hidden">
                  <span className="text-sm text-gray-600 dark:text-gray-400 truncate">{metric.name}</span>
                  <MetricQualityBadge status={metric.qualityStatus} />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-semibold text-gray-900 dark:text-white">{metric.value}</span>
                  {metric.trend === 'up' && <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />}
                  {metric.trend === 'down' && <TrendingDown className="w-3.5 h-3.5 text-red-500" />}
                  {metric.trend === 'flat' && <Minus className="w-3.5 h-3.5 text-gray-400" />}
                </div>
              </div>
            ))}
          </div>

          {!isCustomerView && project.hasStaleOrMissingMetrics && (
            <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-800 flex justify-end">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onRecalculate?.(project.id);
                }}
                className="flex items-center gap-1.5 text-xs font-semibold text-primary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Recalculate Metrics
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
