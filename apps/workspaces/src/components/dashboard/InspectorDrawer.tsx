'use client';

import React from 'react';
import { X, CheckCircle, Download, FileText } from 'lucide-react';
import { useCustomerView } from '../../lib/hooks/useCustomerView';
import SourceCitationViewer from '../intake/SourceCitationViewer';
import { MetricQualityBadge } from '../metrics/MetricQualityBadge';
import { MetricQualityStatus } from '../../lib/api/metrics.api';

export interface InspectorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entityName: string;
  excerpt?: string;
  planSteps?: { id: string; label: string; completed: boolean }[];
  runLogs?: { step: string; startedAt: string; duration: string; status: 'success' | 'failed' | 'running'; error?: string }[];
  outputFiles?: { id: string; name: string; url: string }[];
  citation?: { fieldKey: string; text: string };
  metricQuality?: { status: MetricQualityStatus; hint?: string };
}

export function InspectorDrawer({
  isOpen,
  onClose,
  entityName,
  excerpt,
  planSteps,
  runLogs,
  outputFiles,
  citation,
  metricQuality,
}: InspectorDrawerProps) {
  const { isCustomerView } = useCustomerView();

  if (!isOpen) return null;

  return (
    <>
      <div 
        className="fixed inset-0 bg-black/30 z-40 transition-opacity"
        onClick={onClose}
      />
      <div 
        /* width: 480px */
        className={`fixed top-0 right-0 w-[480px] h-full bg-white dark:bg-slate-900 shadow-2xl z-50 transform transition-transform duration-300 ease-out overflow-y-auto ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{entityName}</h2>
          <button 
            onClick={onClose}
            aria-label="Close Inspector"
            className="p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-6">
          {metricQuality && (
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Quality:</span>
              <MetricQualityBadge status={metricQuality.status} remediationHint={metricQuality.hint} />
            </div>
          )}

          {excerpt && (
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2">Brief Excerpt</h3>
              <p className="text-sm text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-slate-800 p-3 rounded-lg">
                {excerpt}
              </p>
            </div>
          )}

          {planSteps && planSteps.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2">Blueprint Plan Steps</h3>
              <ol className="space-y-2">
                {planSteps.map((step, idx) => (
                  <li key={step.id || idx} className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300">
                    <CheckCircle className={`w-4 h-4 mt-0.5 ${step.completed ? 'text-emerald-500' : 'text-gray-300 dark:text-gray-600'}`} />
                    <span>{step.label}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {runLogs && runLogs.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2">Run Logs</h3>
              <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-slate-800">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50 dark:bg-slate-800 text-gray-600 dark:text-gray-300">
                    <tr>
                      <th className="px-3 py-2">Step</th>
                      <th className="px-3 py-2">Started</th>
                      <th className="px-3 py-2">Duration</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-slate-800">
                    {runLogs.map((log, idx) => (
                      <React.Fragment key={idx}>
                        <tr className="bg-white dark:bg-slate-900 text-gray-600 dark:text-gray-300">
                          <td className="px-3 py-2">{log.step}</td>
                          <td className="px-3 py-2">{log.startedAt}</td>
                          <td className="px-3 py-2">{log.duration}</td>
                          <td className="px-3 py-2">
                            <span className={`capitalize ${log.status === 'failed' ? 'text-red-500' : log.status === 'success' ? 'text-emerald-500' : 'text-blue-500'}`}>
                              {log.status}
                            </span>
                          </td>
                        </tr>
                        {log.error && (
                          <tr className="bg-red-50 dark:bg-red-950/20">
                            <td colSpan={4} className="px-3 py-2 text-xs text-red-600 dark:text-red-400">
                              {isCustomerView ? "An error occurred during execution." : log.error}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {outputFiles && outputFiles.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2">Output Files</h3>
              <div className="space-y-2">
                {outputFiles.map((file) => (
                  <a 
                    key={file.id} 
                    href={file.url}
                    className="flex items-center gap-2 p-2 rounded-lg border border-gray-200 dark:border-slate-800 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors text-sm text-gray-700 dark:text-gray-300"
                    download
                  >
                    <FileText className="w-4 h-4 text-blue-500" />
                    <span className="flex-1">{file.name}</span>
                    <Download className="w-4 h-4 text-gray-400" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {citation && (
            <div className="pt-2">
              <SourceCitationViewer 
                fieldKey={citation.fieldKey} 
                citation={citation.text} 
                onClose={() => {}} 
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
