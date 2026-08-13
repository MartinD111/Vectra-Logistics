'use client';

import React from 'react';
import { FileCode, CheckCircle2, Edit3, ArrowRight } from 'lucide-react';

export interface ContextReviewSummaryProps {
  domain?: string;
  decisions: Record<string, string>;
  deferred?: string[];
  onConfirm: () => void;
  onProceedToPlan?: () => void;
  onEdit: () => void;
}

export default function ContextReviewSummary({
  domain = 'Vectra AI Program Discovery Context',
  decisions,
  deferred = ['None — discussion stayed within phase scope.'],
  onConfirm,
  onProceedToPlan,
  onEdit,
}: ContextReviewSummaryProps) {
  const decisionEntries = Object.entries(decisions);
  const handleProceed = onProceedToPlan ?? onConfirm;

  return (
    <div className="bg-white dark:bg-dark-card border border-gray-100 dark:border-dark-border rounded-2xl shadow-sm p-6 space-y-6">
      <div className="flex items-center justify-between border-b border-gray-100 dark:border-dark-border pb-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <FileCode className="w-5 h-5 text-emerald-500" /> Project Context Summary
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Review captured context before handing off to Plan & Blueprint generation (Phase 59).
          </p>
        </div>
        <button
          onClick={onEdit}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white border border-gray-200 dark:border-slate-700 px-3 py-1.5 rounded-lg transition"
        >
          <Edit3 className="w-3.5 h-3.5" /> Edit Choices
        </button>
      </div>

      {/* Domain Section */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
          &lt;domain&gt; Phase Boundary
        </h4>
        <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-slate-900/60 border border-gray-200 dark:border-slate-800 text-sm text-gray-800 dark:text-gray-200 font-medium">
          {domain}
        </div>
      </div>

      {/* Decisions Section */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
          &lt;decisions&gt; Implementation Decisions
        </h4>
        <div className="rounded-xl border border-gray-200 dark:border-slate-800 divide-y divide-gray-100 dark:divide-slate-800 overflow-hidden">
          {decisionEntries.map(([question, answer], idx) => (
            <div key={idx} className="p-3.5 bg-white dark:bg-dark-card flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                {question}
              </span>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/60 shrink-0">
                {answer}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Deferred Section */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
          &lt;deferred&gt; Deferred Ideas
        </h4>
        <ul className="p-3.5 rounded-xl bg-gray-50 dark:bg-slate-900/60 border border-gray-200 dark:border-slate-800 text-xs text-gray-500 dark:text-gray-400 list-disc list-inside space-y-1">
          {deferred.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>

      <div className="flex items-center justify-between pt-4 border-t border-gray-100 dark:border-dark-border">
        <span className="text-xs text-gray-400">
          Machine-readable JSON mirror ready for storage.
        </span>
        <button
          onClick={handleProceed}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-sm transition"
        >
          <CheckCircle2 className="w-4 h-4" /> Confirm & Proceed to Plan <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
