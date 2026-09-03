'use client';

import React from 'react';
import { useCustomerView } from '../../lib/hooks/useCustomerView';

// Uses localStorage key: vectra-dashboard-view-mode
export function CustomerViewToggle() {
  const { isCustomerView, setCustomerView } = useCustomerView();

  return (
    <div className="flex bg-gray-100 dark:bg-slate-800 p-1 rounded-lg">
      <button
        onClick={() => setCustomerView(false)}
        className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
          !isCustomerView
            ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow'
            : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
        }`}
      >
        Operator View
      </button>
      <button
        onClick={() => setCustomerView(true)}
        className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
          isCustomerView
            ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow'
            : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
        }`}
      >
        Customer View
      </button>
    </div>
  );
}
