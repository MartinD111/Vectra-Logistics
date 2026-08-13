'use client';

import React, { useState } from 'react';
import { AlertCircle, RefreshCw, Sliders, Edit3, ChevronDown, ChevronUp, X } from 'lucide-react';

export interface RunErrorDiagnosticsModalProps {
  isOpen: boolean;
  blockName: string;
  stepIndex: number;
  errorMessage: string;
  errorStack?: string;
  stateSnapshot?: Record<string, unknown>;
  onRetryStep: () => void;
  onAdjustVars: () => void;
  onEditBlueprint: () => void;
  onClose: () => void;
}

export function RunErrorDiagnosticsModal({
  isOpen,
  blockName,
  stepIndex,
  errorMessage,
  errorStack,
  stateSnapshot,
  onRetryStep,
  onAdjustVars,
  onEditBlueprint,
  onClose,
}: RunErrorDiagnosticsModalProps) {
  const [showStack, setShowStack] = useState(false);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-xl border border-rose-500/30 bg-slate-900 text-slate-100 shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 shrink-0">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-white">Execution Error Diagnostics</h3>
              <p className="text-sm text-slate-400 mt-0.5">
                Step <span className="font-mono text-rose-300">#{stepIndex + 1}: {blockName}</span> failed during evaluation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Details */}
        <div className="rounded-lg border border-rose-500/20 bg-rose-950/20 p-4 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-rose-400">Error Message</div>
          <div className="text-sm font-mono text-rose-200 break-words">{errorMessage || 'Unknown evaluation failure occurred.'}</div>
        </div>

        {/* Expandable Stack Trace */}
        {errorStack && (
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setShowStack(!showStack)}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              {showStack ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              {showStack ? 'Hide Stack Trace' : 'View Stack Trace'}
            </button>
            {showStack && (
              <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-rose-300 overflow-x-auto max-h-40">
                {errorStack}
              </pre>
            )}
          </div>
        )}

        {/* State Snapshot Preview */}
        {stateSnapshot && Object.keys(stateSnapshot).length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Input State Snapshot</div>
            <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 overflow-x-auto max-h-32">
              {JSON.stringify(stateSnapshot, null, 2)}
            </pre>
          </div>
        )}

        {/* Recovery Action Options */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Recovery Actions</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onRetryStep}
              className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Step
            </button>
            <button
              type="button"
              onClick={onAdjustVars}
              className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors"
            >
              <Sliders className="w-3.5 h-3.5" />
              Adjust Inputs
            </button>
            <button
              type="button"
              onClick={onEditBlueprint}
              className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Blueprint
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
