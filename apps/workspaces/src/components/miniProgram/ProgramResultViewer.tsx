'use client';

import React, { useState } from 'react';
import { CheckCircle, Database, FileSpreadsheet, FileText, Search, X } from 'lucide-react';
import { type Row } from '@/lib/miniProgram/blocks';
import { exportToPdf } from '@/lib/miniProgram/docExport';
import { saveAsSpreadsheet } from '@/lib/miniProgram/fileSaver';
import { recordsApi } from '@/lib/api/records.api';

export interface ProgramResultViewerProps {
  runId: string;
  projectId: string;
  rows: Row[];
  onSaveToRecords?: (collectionName: string) => void;
  onClose: () => void;
}

export function ProgramResultViewer({
  runId,
  projectId,
  rows,
  onSaveToRecords,
  onClose,
}: ProgramResultViewerProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [isSavingToRecords, setIsSavingToRecords] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  const filteredRows = rows.filter((r) =>
    Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleSaveRecords = async () => {
    try {
      setIsSavingToRecords(true);
      const collectionName = `Run Output #${runId.slice(0, 6)}`;
      const collection = await recordsApi.createCollection({ name: collectionName, description: `Program run ${runId} output dataset` });

      for (const row of rows) {
        await recordsApi.createRecord(collection.id, { data: row });
      }

      setSaveStatus(`Saved ${rows.length} rows to Records Collection "${collectionName}"`);
      if (onSaveToRecords) onSaveToRecords(collectionName);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setSaveStatus(`Error saving to Records: ${msg}`);
    } finally {
      setIsSavingToRecords(false);
    }
  };

  const handleExportPdf = () => {
    exportToPdf(rows, `ProgramRun_${runId.slice(0, 8)}_Output.pdf`);
  };

  const handleExportExcel = () => {
    saveAsSpreadsheet(rows, `ProgramRun_${runId.slice(0, 8)}_Output.xlsx`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
      <div className="w-full max-w-4xl rounded-xl border border-slate-800 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <CheckCircle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-white">Execution Result Materialization</h3>
              <p className="text-xs text-slate-400 font-mono">Run #{runId.slice(0, 8)} • Output Dataset: {rows.length} rows</p>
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

        {/* Toolbar */}
        <div className="flex items-center justify-between gap-4 px-6 py-3 bg-slate-900/60 border-b border-slate-800">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search output dataset..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 text-xs text-slate-200 pl-9 pr-3 py-2 rounded-lg focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveRecords}
              disabled={isSavingToRecords}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/50 rounded-lg transition-colors disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              {isSavingToRecords ? 'Saving...' : 'Save to Records'}
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-rose-400" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              Export Excel
            </button>
          </div>
        </div>

        {/* Status Notification */}
        {saveStatus && (
          <div className="px-6 py-2 bg-emerald-950/30 border-b border-emerald-800/30 text-xs text-emerald-300 font-medium">
            {saveStatus}
          </div>
        )}

        {/* Table Preview */}
        <div className="flex-1 overflow-auto p-6">
          {rows.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-sm">No dataset rows were output by this program run.</div>
          ) : (
            <div className="rounded-lg border border-slate-800 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 font-mono uppercase border-b border-slate-800">
                  <tr>
                    {columns.map((col) => (
                      <th key={col} className="px-4 py-3 font-semibold">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 bg-slate-900/30 font-mono text-slate-200">
                  {filteredRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/40 transition-colors">
                      {columns.map((col) => (
                        <td key={col} className="px-4 py-2.5 max-w-xs truncate">{String(row[col] ?? '')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
