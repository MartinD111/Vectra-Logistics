'use client';

import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle, Database, FileSpreadsheet, FileText, Search, X } from 'lucide-react';
import { type Row } from '@/lib/miniProgram/blocks';
import { columnsOf } from '@/lib/miniProgram/runtime';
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
  const [saved, setSaved] = useState(false);
  const collectionRef = useRef<string | null>(null);
  const savedRows = useRef(0);
  const saving = useRef(false);

  const columns = useMemo(() => columnsOf(rows), [rows]);

  const filteredRows = rows.filter((r) =>
    Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleSaveRecords = async () => {
    if (saving.current || saved) return;
    saving.current = true;
    try {
      setIsSavingToRecords(true);
      const collectionName = `Run Output #${runId.slice(0, 6)}`;
      if (columns.length > 100) throw new Error('Records supports up to 100 columns. Export to Excel or reduce the output columns.');
      if (!collectionRef.current) {
        const { collection } = await recordsApi.createCollection({
          name: collectionName,
          schema: columns.map((name, index) => ({ id: `column_${index}`, name: (name || `Column ${index + 1}`).slice(0, 120), type: 'text' })),
        });
        collectionRef.current = collection.id;
      }

      for (let index = savedRows.current; index < rows.length; index++) {
        const row = rows[index];
        const props = Object.fromEntries(columns.map((column, columnIndex) => {
          const value = row[column];
          return [`column_${columnIndex}`, value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)];
        }));
        await recordsApi.createRecord(collectionRef.current, { props, body: { program_run_id: runId, project_id: projectId } });
        savedRows.current = index + 1;
        setSaveStatus(`Saved ${savedRows.current} of ${rows.length} rows…`);
      }

      setSaved(true);
      setSaveStatus(`Saved ${rows.length} rows to Records Collection "${collectionName}"`);
      if (onSaveToRecords) onSaveToRecords(collectionName);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setSaveStatus(`Saved ${savedRows.current} of ${rows.length} rows. ${msg} You can retry the remaining rows.`);
    } finally {
      setIsSavingToRecords(false);
      saving.current = false;
    }
  };

  const exportOutput = async (format: 'xlsx' | 'pdf') => {
    try {
      const { saveRows } = await import('@/lib/programBuilder/exporter');
      await saveRows(rows, `ProgramRun_${runId.slice(0, 8)}_Output`, format);
    }
    catch (error) { setSaveStatus(error instanceof Error ? error.message : 'Export failed'); }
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
              disabled={isSavingToRecords || saved || rows.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/50 rounded-lg transition-colors disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              {isSavingToRecords ? 'Saving...' : saved ? 'Saved to Records' : 'Save to Records'}
            </button>
            <button
              type="button"
              onClick={() => void exportOutput('pdf')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-rose-400" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={() => void exportOutput('xlsx')}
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
                  {filteredRows.slice(0, 500).map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/40 transition-colors">
                      {columns.map((col) => (
                        <td key={col} className="px-4 py-2.5 max-w-xs truncate">{String(row[col] ?? '')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredRows.length > 500 && <p className="p-3 text-xs text-slate-400">Showing the first 500 matching rows. Exports include all {rows.length} rows.</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
