'use client';

import React from 'react';
import { Truck, Cpu } from 'lucide-react';

export interface OperatingModelWidgetsProps {
  project: {
    id: string;
    type: string;
    [key: string]: any;
  };
}

export function OperatingModelWidgets({ project }: OperatingModelWidgetsProps) {
  if (project.type === 'logistics') {
    return (
      <div className="saas-card bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 border-t-4 border-t-blue-500 rounded-xl p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-4 border-b border-gray-100 dark:border-slate-800 pb-3">
          <div className="p-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg">
            <Truck className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-gray-900 dark:text-white">LTL Load Assignment Summary</h3>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-lg">
            <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Pending Loads</div>
            <div className="text-lg font-bold text-gray-900 dark:text-white">12</div>
          </div>
          <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-lg">
            <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">In Transit</div>
            <div className="text-lg font-bold text-gray-900 dark:text-white">45</div>
          </div>
          <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-lg">
            <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Delivered Today</div>
            <div className="text-lg font-bold text-gray-900 dark:text-white">8</div>
          </div>
          <div className="p-3 bg-gray-50 dark:bg-slate-800 rounded-lg">
            <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Exceptions</div>
            <div className="text-lg font-bold text-amber-600 dark:text-amber-400">2</div>
          </div>
        </div>
      </div>
    );
  }

  if (project.type === 'generic') {
    return (
      <div className="saas-card bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 border-t-4 border-t-indigo-500 rounded-xl p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-4 border-b border-gray-100 dark:border-slate-800 pb-3">
          <div className="p-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg">
            <Cpu className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-gray-900 dark:text-white">Program Execution Queue</h3>
        </div>
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-slate-800 rounded-lg">
            <div className="flex items-center gap-3">
              <span className="flex h-2 w-2 rounded-full bg-emerald-500"></span>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Data Extraction Pipeline</span>
            </div>
            <span className="text-xs text-gray-500 dark:text-gray-400">Running (45s)</span>
          </div>
          <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-slate-800 rounded-lg">
            <div className="flex items-center gap-3">
              <span className="flex h-2 w-2 rounded-full bg-amber-500"></span>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Invoice Reconciliation</span>
            </div>
            <span className="text-xs text-gray-500 dark:text-gray-400">Queued</span>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
