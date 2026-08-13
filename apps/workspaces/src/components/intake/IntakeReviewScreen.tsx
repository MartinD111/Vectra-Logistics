'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, ArrowRight, Edit3 } from 'lucide-react';
import SourceCitationViewer from './SourceCitationViewer';

interface IntakeResultData {
  extracted_data: Record<string, any>;
  confidence_scores: Record<string, number>;
  citations: Record<string, string>;
}

interface IntakeReviewScreenProps {
  initialResult: IntakeResultData;
  onApprove: (finalData: Record<string, any>) => void;
  onProceedToDiscuss?: () => void;
  onSkipToPlan?: () => void;
  onReset?: () => void;
}

export default function IntakeReviewScreen({ initialResult, onApprove, onProceedToDiscuss, onSkipToPlan, onReset }: IntakeReviewScreenProps) {
  const [extractedData, setExtractedData] = useState<Record<string, any>>(initialResult.extracted_data || {});
  const [activeCitationKey, setActiveCitationKey] = useState<string | null>(null);

  const handleFieldChange = (key: string, val: any) => {
    setExtractedData((prev) => ({
      ...prev,
      [key]: val,
    }));
  };

  const keys = Object.keys(extractedData);

  return (
    <div className="bg-white dark:bg-dark-card border border-gray-100 dark:border-dark-border rounded-2xl shadow-sm overflow-hidden flex flex-col lg:flex-row min-h-[500px]">
      {/* Main Review Form (D-07, D-08) */}
      <div className="flex-1 p-6 flex flex-col justify-between gap-6">
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-primary-500" /> Interactive Intake Review
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Verify and edit the AI-extracted fields below before generating the project plan.
              </p>
            </div>
            {onReset && (
              <button onClick={onReset} className="text-xs text-gray-400 hover:text-gray-600 font-semibold">
                Start Over
              </button>
            )}
          </div>

          <div className="space-y-4">
            {keys.map((key) => {
              const confidence = initialResult.confidence_scores?.[key] ?? 1.0;
              const citation = initialResult.citations?.[key];
              const isUncertain = confidence < 0.8; // Low confidence threshold (D-05)

              return (
                <div
                  key={key}
                  className={`p-4 rounded-xl border transition-all ${
                    isUncertain
                      ? 'bg-amber-50/50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-800'
                      : 'bg-gray-50/50 dark:bg-slate-900/50 border-gray-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-gray-700 dark:text-gray-300 capitalize flex items-center gap-1.5">
                      {key.replace(/_/g, ' ')}
                      {isUncertain && (
                        <span className="flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 rounded-full">
                          <AlertTriangle className="w-3 h-3" /> Low Confidence ({Math.round(confidence * 100)}%)
                        </span>
                      )}
                    </label>

                    {citation && (
                      <button
                        type="button"
                        onClick={() => setActiveCitationKey(activeCitationKey === key ? null : key)}
                        className="text-xs text-primary-600 dark:text-primary-400 hover:underline font-semibold flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" /> View Source
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={extractedData[key] ?? ''}
                    onChange={(e) => handleFieldChange(key, e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-dark-card text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-dark-border">
          {onSkipToPlan && (
            <button
              onClick={onSkipToPlan}
              className="text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 transition"
            >
              Skip directly to Plan
            </button>
          )}
          <button
            onClick={() => {
              if (onProceedToDiscuss) {
                onProceedToDiscuss();
              } else {
                onApprove(extractedData);
              }
            }}
            className="flex items-center gap-2 bg-primary-600 hover:bg-primary-500 text-white font-bold text-sm px-6 py-2.5 rounded-xl transition shadow-sm"
          >
            <CheckCircle2 className="w-4 h-4" /> Approve & Proceed to Discuss <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Side-by-Side Citation Viewer (D-06) */}
      {activeCitationKey && (
        <SourceCitationViewer
          fieldKey={activeCitationKey}
          citation={initialResult.citations?.[activeCitationKey] || ''}
          onClose={() => setActiveCitationKey(null)}
        />
      )}
    </div>
  );
}
