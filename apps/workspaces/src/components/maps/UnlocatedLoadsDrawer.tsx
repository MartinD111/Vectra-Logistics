'use client';

import React from 'react';
import { AlertTriangle, ChevronUp, ChevronDown, X } from 'lucide-react';

export interface UnlocatedLoadsDrawerProps {
  unlocatedLoads: any[];
  onInspectLoad?: (loadId: string) => void;
  isOpen: boolean;
  onToggle: () => void;
}

export function UnlocatedLoadsDrawer({
  unlocatedLoads,
  onInspectLoad,
  isOpen,
  onToggle,
}: UnlocatedLoadsDrawerProps) {
  if (!unlocatedLoads || unlocatedLoads.length === 0) {
    return null;
  }

  return (
    <div className="absolute bottom-4 left-4 z-[1000] flex flex-col items-start gap-2 pointer-events-auto">
      {/* Expanded Slide-Out Panel */}
      {isOpen && (
        <div className="w-80 max-w-[calc(100vw-2rem)] max-h-[360px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-200">
          {/* Header */}
          <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <h4 className="font-bold text-xs text-slate-900 dark:text-slate-100">
                Unlocated Loads & Missing Signals
              </h4>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                {unlocatedLoads.length}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggle}
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 transition cursor-pointer"
              title="Close panel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* List Items */}
          <div className="overflow-y-auto p-3 space-y-2 divide-y divide-slate-100 dark:divide-slate-800">
            {unlocatedLoads.map((load) => {
              const p = load.props || load;
              const loadNumber = p.load_number || load.id;
              const origin = p.origin || 'N/A';
              const dest = p.destination || 'N/A';
              const carrier =
                p.carrier_name || p.carrier || p.driver_name || p.driver || 'Unassigned';

              return (
                <div key={load.id} className="pt-2 first:pt-0 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                        {loadNumber}
                      </span>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 uppercase tracking-tight">
                        NO GPS FIX
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {origin} → {dest}
                    </p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                      Carrier: {carrier}
                    </p>
                  </div>

                  {onInspectLoad && (
                    <button
                      type="button"
                      onClick={() => onInspectLoad(load.id)}
                      className="mt-0.5 text-xs text-primary-600 dark:text-primary-400 hover:underline font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      Inspect
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Floating Pill Trigger */}
      <button
        type="button"
        onClick={onToggle}
        className="bg-slate-900/90 hover:bg-slate-800 text-white shadow-xl border border-slate-700 px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-2 cursor-pointer transition backdrop-blur-sm"
        aria-expanded={isOpen}
      >
        <AlertTriangle className="w-4 h-4 text-amber-400" />
        <span>{unlocatedLoads.length} Loads Without GPS</span>
        {isOpen ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>
    </div>
  );
}

export default UnlocatedLoadsDrawer;
