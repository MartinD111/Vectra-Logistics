'use client';

import React, { useState } from 'react';
import { HelpCircle, Check, Sparkles, ArrowRight } from 'lucide-react';

export interface QuestionItem {
  question: string;
  options: string[];
  recommended: string;
}

export interface DiscussWizardProps {
  questions: QuestionItem[];
  onComplete: (decisions: Record<string, string>) => void;
}

export default function DiscussWizard({ questions, onComplete }: DiscussWizardProps) {
  // Initialize selections with recommended default for each question
  const [answers, setAnswers] = useState<Record<number, string>>(() => {
    const initial: Record<number, string> = {};
    questions.forEach((q, idx) => {
      initial[idx] = q.recommended || q.options[0] || '';
    });
    return initial;
  });

  const [customInputs, setCustomInputs] = useState<Record<number, string>>({});

  const handleSelectOption = (qIdx: number, option: string) => {
    setAnswers((prev) => ({ ...prev, [qIdx]: option }));
  };

  const handleCustomChange = (qIdx: number, val: string) => {
    setCustomInputs((prev) => ({ ...prev, [qIdx]: val }));
    if (val.trim()) {
      setAnswers((prev) => ({ ...prev, [qIdx]: val }));
    }
  };

  const handleSubmit = () => {
    const finalDecisions: Record<string, string> = {};
    questions.forEach((q, idx) => {
      finalDecisions[q.question] = answers[idx] || q.recommended || '';
    });
    onComplete(finalDecisions);
  };

  return (
    <div className="bg-white dark:bg-dark-card border border-gray-100 dark:border-dark-border rounded-2xl shadow-sm p-6 space-y-6">
      <div className="flex items-center justify-between border-b border-gray-100 dark:border-dark-border pb-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-violet-500" /> Interactive Discovery Wizard (Discuss)
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Select or customize key implementation choices before planning.
          </p>
        </div>
        <span className="text-xs font-semibold text-violet-600 bg-violet-50 dark:bg-violet-900/30 px-3 py-1 rounded-full">
          {questions.length} Decision Cards
        </span>
      </div>

      <div className="space-y-6">
        {questions.map((q, qIdx) => {
          const selectedValue = answers[qIdx];
          const isCustom = !q.options.includes(selectedValue);

          return (
            <div
              key={qIdx}
              className="p-5 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-900/40 space-y-3"
            >
              <h4 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-violet-500" /> {q.question}
              </h4>

              <div className="flex flex-wrap gap-2 pt-1">
                {q.options.map((opt) => {
                  const isRecommended = opt === q.recommended;
                  const isSelected = selectedValue === opt;

                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleSelectOption(qIdx, opt)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                        isSelected
                          ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                          : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-slate-700 hover:border-violet-300'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      {opt}
                      {isRecommended && (
                        <span
                          className={`ml-1 text-[10px] px-1.5 py-0.5 rounded-md font-bold uppercase ${
                            isSelected
                              ? 'bg-violet-800 text-violet-100'
                              : 'bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300'
                          }`}
                        >
                          Recommended
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Custom Write-in Box */}
              <div className="pt-2">
                <input
                  type="text"
                  placeholder="Custom write-in option..."
                  value={customInputs[qIdx] || (isCustom ? selectedValue : '')}
                  onChange={(e) => handleCustomChange(qIdx, e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-dark-card text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end pt-4 border-t border-gray-100 dark:border-dark-border">
        <button
          onClick={handleSubmit}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm shadow-sm transition"
        >
          Review Decisions <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
