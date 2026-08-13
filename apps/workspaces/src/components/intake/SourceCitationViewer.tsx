'use client';

import React from 'react';
import { X, FileText, Bookmark } from 'lucide-react';

interface SourceCitationViewerProps {
  fieldKey: string;
  citation: string;
  onClose: () => void;
}

export default function SourceCitationViewer({ fieldKey, citation, onClose }: SourceCitationViewerProps) {
  return (
    <div className="bg-slate-50 dark:bg-slate-900 border-l border-gray-200 dark:border-slate-800 p-6 w-full lg:w-80 flex flex-col gap-4 animate-fade-in">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
          <Bookmark className="w-4 h-4 text-primary-500" /> Source Citation
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div>
        <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Field</span>
        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200">{fieldKey}</h4>
      </div>

      <div className="flex-1 bg-white dark:bg-dark-card border border-gray-100 dark:border-dark-border rounded-xl p-4 text-xs text-gray-600 dark:text-gray-300 space-y-2 overflow-y-auto">
        <div className="flex items-center gap-1.5 font-bold text-gray-500">
          <FileText className="w-3.5 h-3.5" /> Extracted Reference
        </div>
        <p className="leading-relaxed bg-gray-50 dark:bg-slate-800/50 p-2.5 rounded-lg border border-gray-100 dark:border-slate-800">
          {citation || 'No explicit source text available.'}
        </p>
      </div>
    </div>
  );
}
