'use client';

// Per-kind player-side view components for mini-program blocks. Extracted from
// BlockView.tsx (now a thin registry-dispatch wrapper) so the mini-program block
// registry can point renderers directly at these components without a circular
// import. These read/write the shared runtime via useRuntime().

import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import DOMPurify from 'dompurify';
import {
  UploadCloud, Loader2, RotateCcw, Download, Copy, Check, FolderOpen, FileText, Trash2, Plus, Activity,
} from 'lucide-react';
import type {
  FileInputBlock, PasteInputBlock, TelematicsSourceBlock, TableBlock, ExportBlock, CopyBlock,
  DocumentBlock, TextBlock, FormBlock, RecordsBlock, TsvOutputBlock, DropdownBlock, Row,
} from '@/lib/miniProgram/blocks';
import { useRuntime, resolvePlaceholders } from '@/lib/miniProgram/runtime';
import { fleetApi } from '@/lib/api/fleet.api';
import { parseFilesToDataset, parsePaste } from '@/lib/programBuilder/parse';
import type { AnyFormat } from '@/lib/programBuilder/exporter';
import { pickFolder, downloadBlob, saveBlob, supportsFolderSave, type FolderTarget } from '@/lib/miniProgram/fileSaver';
import { emlBlob, printHtml, htmlToPdfBlob } from '@/lib/miniProgram/docExport';
import { rowsToTsv } from '@/lib/programBuilder/tsv';
import { formatCopyOutput } from '@/lib/miniProgram/copyOutput';
import { applyVerifiedTelematicsRows, loadVerifiedTelematicsRows } from '@/lib/fleet/verifiedTelematicsSource';

const clean = (html: string): string =>
  typeof window === 'undefined' ? '' : DOMPurify.sanitize(html);

// ── Layout ────────────────────────────────────────────────────────────────────

export function TextView({ block }: { block: TextBlock }) {
  return <div className="prose prose-sm dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: clean(block.html) }} />;
}

// ── Inputs ────────────────────────────────────────────────────────────────────

export function FileInputView({ block }: { block: FileInputBlock }) {
  const rt = useRuntime();
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  const [inputError, setInputError] = useState('');
  const inputRequest = useRef(0);
  useEffect(() => () => { inputRequest.current++; }, []);
  const rows = rt.state.inputs[block.id];
  const accept = block.accept.map((a) => `.${a}`).join(',');

  async function handle(files: FileList | null) {
    if (!files || files.length === 0) return;
    const request = ++inputRequest.current;
    setBusy(true); setInputError('');
    rt.clearInput(block.id);
    try {
      const { rows } = await parseFilesToDataset(Array.from(files), block.headerAutoDetect);
      if (request !== inputRequest.current) return;
      rt.setInput(block.id, rows);
      setCount(files.length);
    } catch (error) { if (request === inputRequest.current) setInputError(error instanceof Error ? error.message : 'Unable to import file'); } finally {
      if (request === inputRequest.current) setBusy(false);
    }
  }

  return (
    <div>
      <label className="saas-card flex flex-col items-center gap-3 py-10 text-center cursor-pointer border-2 border-dashed border-gray-300 dark:border-slate-700 hover:border-primary-500 transition">
        <input type="file" aria-label={block.label} accept={accept} multiple={block.multiple} className="hidden"
          onChange={(e) => handle(e.target.files)} />
        <div className="w-12 h-12 rounded-full bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center">
          {busy ? <Loader2 className="w-6 h-6 text-blue-500 animate-spin" /> : <UploadCloud className="w-6 h-6 text-blue-500" />}
        </div>
        <p className="font-bold text-gray-900 dark:text-white">{block.label}</p>
        <p className="text-xs text-gray-500">
          {rows ? count ? `${rows.length} rows from ${count} file${count === 1 ? '' : 's'}` : `${rows.length} restored rows` : block.accept.map((a) => a.toUpperCase()).join(' · ')}
        </p>
      </label>
      {inputError && <p role="alert">{inputError}</p>}
      {rows && (
        <button onClick={() => { inputRequest.current++; rt.clearInput(block.id); setCount(0); }}
          className="mt-2 inline-flex items-center gap-1 text-xs text-gray-400 hover:text-red-500">
          <RotateCcw className="w-3 h-3" /> Clear
        </button>
      )}
    </div>
  );
}

export function PasteInputView({ block }: { block: PasteInputBlock }) {
  const rt = useRuntime();
  const rows = rt.state.inputs[block.id];
  function onChange(text: string) {
    if (text.trim() === '') { rt.clearInput(block.id); return; }
    const { rows } = parsePaste(text, { delimiter: block.delimiter, hasHeader: block.hasHeader });
    rt.setInput(block.id, rows);
  }
  return (
    <div className="saas-card !p-4">
      <p className="text-sm font-semibold text-gray-900 dark:text-white mb-2">{block.label}</p>
      <textarea rows={6} className="saas-input font-mono text-xs"
        placeholder={block.placeholder ?? 'Paste rows here (copied from Excel)…'}
        onChange={(e) => onChange(e.target.value)} />
      {rows && <p className="text-xs text-gray-400 mt-2">{rows.length} rows parsed</p>}
    </div>
  );
}

export function TelematicsSourceView({ block }: { block: TelematicsSourceBlock }) {
  const rt = useRuntime();
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'loading' | 'unsupported' | 'demo' | 'error' | 'empty' | 'ready'>('loading');
  const [lastRefreshed, setLastRefreshed] = useState<string | null>(null);
  const autoFetchKey = useRef<string | null>(null);

  const rows = rt.state.inputs[block.id] || [];

  const modeLabels: Record<string, string> = {
    fleet_vitals_live: 'Current Fleet Vitals',
    fuel_and_idle_history: 'Fuel & Idle History',
    driver_safety_leaderboard: 'Driver Safety Leaderboard',
    dtc_fault_log: 'DTC Fault Log',
  };

  const fetchTelematics = useCallback(async () => {
    setLoading(true);
    setStatus('loading');
    rt.clearInput(block.id);
    try {
      const result = await loadVerifiedTelematicsRows(
        block.dataMode,
        fleetApi.telematics,
        { vehicleFilter: block.vehicleFilter, limit: block.limit },
      );
      applyVerifiedTelematicsRows(
        result,
        (data) => rt.setInput(block.id, data),
        () => rt.clearInput(block.id),
      );
      setStatus(result.state);
      if (result.state === 'ready') setLastRefreshed(new Date().toLocaleTimeString());
    } catch (err) {
      console.error('[TelematicsSourceView] Error fetching telematics:', err);
      rt.clearInput(block.id);
      setStatus('error');
    } finally {
      setLoading(false);
    }
  }, [block.dataMode, block.id, block.limit, block.timeRange, block.vehicleFilter, rt]);

  const sourceKey = [block.id, block.dataMode, block.timeRange, block.vehicleFilter ?? '', block.limit].join(':');

  // Fetch once per source configuration. Clearing stale input after a demo/error
  // must not accidentally trigger an automatic retry loop.
  useEffect(() => {
    if (autoFetchKey.current === sourceKey) return;
    autoFetchKey.current = sourceKey;
    void fetchTelematics();
  }, [fetchTelematics, sourceKey]);

  const statusCopy = {
    loading: 'Checking for verified fleet records…',
    unsupported: `${modeLabels[block.dataMode] || 'This history source'} is unavailable until it is backed by verified records.`,
    demo: 'Generated demo readings were blocked and were not added to this program.',
    error: 'Fleet records could not be loaded. Any previous rows were removed.',
    empty: 'No matching live vehicle readings are available.',
    ready: `${rows.length} verified live record${rows.length === 1 ? '' : 's'} ready for downstream blocks.`,
  }[status];

  return (
    <div className="saas-card !p-4 border-2 border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
              {block.label || 'Fleet Telematics'}
            </h4>
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <span className="font-medium text-gray-600 dark:text-gray-300">
                {modeLabels[block.dataMode] || block.dataMode}
              </span>
              <span>•</span>
              <span>Range: {block.timeRange}</span>
              {block.vehicleFilter && (
                <>
                  <span>•</span>
                  <span>Filter: {block.vehicleFilter}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchTelematics()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-dark-border bg-gray-50 dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 text-xs font-medium text-gray-700 dark:text-gray-200 transition disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
          ) : (
            <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
          )}
          <span>{loading ? 'Checking…' : status === 'error' ? 'Retry' : 'Refresh source'}</span>
        </button>
      </div>

      <div
        role={status === 'error' ? 'alert' : 'status'}
        aria-live="polite"
        className="flex items-center justify-between gap-3 border-t border-gray-100 pt-3 text-xs text-gray-500 dark:border-dark-border/40 dark:text-gray-400"
      >
        <span>{statusCopy}</span>
        {status === 'ready' && lastRefreshed && <span className="shrink-0">Refreshed at {lastRefreshed}</span>}
      </div>
    </div>
  );
}


// ── Table ─────────────────────────────────────────────────────────────────────

function useDatasetFor(blockId: string): Row[] {
  const rt = useRuntime();
  return rt.result.inputTo[blockId] ?? [];
}

export function TableView({ block }: { block: TableBlock }) {
  const rt = useRuntime();
  const data = useMemo(() => rt.displayResult.inputTo[block.id] ?? [], [rt.displayResult, block.id]);
  const cols = useMemo(() => {
    if (block.columns.length) return block.columns;
    return data[0] ? Object.keys(data[0]) : [];
  }, [block.columns, data]);

  if (data.length === 0) {
    return <div className="saas-card py-12 text-center text-sm text-gray-400">{block.emptyText ?? 'No data yet'}</div>;
  }
  return (
    <div className="saas-card !p-0 overflow-hidden" aria-busy={rt.busy}>
      <div className="px-4 py-2.5 border-b border-gray-100 dark:border-dark-border flex items-center justify-between">
        <span className="text-xs font-semibold text-gray-500">Showing {Math.min(data.length, 200)} of {data.length} rows · {cols.length} columns</span>
        {rt.busy && <span role="status" className="text-xs text-gray-500">Updating…</span>}
      </div>
      <div className="overflow-auto" style={{ maxHeight: block.maxHeight ?? 480 }}>
        <table className="w-full text-sm whitespace-nowrap">
          <thead className="bg-gray-50 dark:bg-slate-800/50 sticky top-0">
            <tr>{cols.map((c) => <th key={c} className="px-3 py-2 text-left font-semibold text-gray-700 dark:text-gray-300 border-r border-gray-100 dark:border-dark-border last:border-0">{c}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-dark-border">
            {data.slice(0, 200).map((r, i) => (
              <tr key={i} className="hover:bg-gray-50 dark:hover:bg-slate-800/40">
                {cols.map((c) => <td key={c} className="px-3 py-1.5 text-gray-600 dark:text-gray-400 border-r border-gray-50 dark:border-dark-border/40 last:border-0 truncate max-w-[240px]">{String(r[c] ?? '')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Export ────────────────────────────────────────────────────────────────────

export function ExportView({ block }: { block: ExportBlock }) {
  const data = useDatasetFor(block.id);
  const [folder, setFolder] = useState<FolderTarget | null>(null);
  const [busy, setBusy] = useState<AnyFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  async function run(fmt: AnyFormat) {
    setBusy(fmt);
    setExportError(null);
    try {
      const { saveRows } = await import('@/lib/programBuilder/exporter');
      await saveRows(data, block.fileName, fmt, folder);
    }
    catch (error) { setExportError(error instanceof Error ? error.message : 'Export failed'); }
    finally { setBusy(null); }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {exportError && <p role="alert" className="w-full text-sm text-red-600">{exportError}</p>}
      {block.formats.map((f) => (
        <button key={f} onClick={() => run(f)} disabled={data.length === 0 || busy !== null}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 disabled:opacity-50 text-white text-sm font-semibold">
          {busy === f ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {block.label} {f.toUpperCase()}
        </button>
      ))}
      {block.saveToFolder && supportsFolderSave() && (
        <button onClick={async () => setFolder(await pickFolder())}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium border ${folder ? 'border-emerald-400 text-emerald-600 dark:text-emerald-400' : 'border-gray-200 dark:border-slate-700 text-gray-600 dark:text-gray-300'}`}>
          {folder ? <Check className="w-4 h-4" /> : <FolderOpen className="w-4 h-4" />}
          {folder ? folder.name : 'Save to folder…'}
        </button>
      )}
    </div>
  );
}

// ── Copy ──────────────────────────────────────────────────────────────────────

export function CopyView({ block }: { block: CopyBlock }) {
  const data = useDatasetFor(block.id);
  const text = useMemo(() => formatCopyOutput(data, block), [data, block]);
  const [done, setDone] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  useEffect(() => { setDone(false); setCopyError(null); }, [text]);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(timer);
  }, [done]);

  async function copy() {
    setCopyError(null);
    if (!navigator.clipboard) { setCopyError('Clipboard is unavailable. Select and copy the preview below.'); return; }
    try { await navigator.clipboard.writeText(text); setDone(true); }
    catch { setCopyError('Unable to copy. Select and copy the preview below.'); }
  }
  return (
    <div className="space-y-3">
      {(block.showPreview || copyError) && <div>
        <label htmlFor={`copy-preview-${block.id}`} className="mb-2 block text-sm font-medium text-vx-ink">{block.label} — preview</label>
        <textarea id={`copy-preview-${block.id}`} readOnly rows={4} value={text} placeholder="Paste data above to see the result…"
          className="saas-input w-full resize-y font-mono text-sm" />
      </div>}
      <button onClick={copy} disabled={!text.trim()}
      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 dark:border-slate-700 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-50">
      {done ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />} {done ? 'Copied!' : block.label}
    </button>{copyError && <p role="alert" className="mt-2 text-sm text-red-600">{copyError}</p>}</div>
  );
}

// ── Document / email ──────────────────────────────────────────────────────────

export function DocumentView({ block }: { block: DocumentBlock }) {
  const rt = useRuntime();
  const data = rt.result.inputTo[block.id] ?? [];
  const [busy, setBusy] = useState(false);

  const targets: (Row | undefined)[] = block.mode === 'per-row' ? (data.length ? data : []) : [undefined];

  async function generate() {
    setBusy(true);
    try {
      for (let i = 0; i < targets.length; i++) {
        const row = targets[i];
        const html = clean(resolvePlaceholders(block.template, row, rt.state.vars));
        const name = `${block.fileName || 'document'}${targets.length > 1 ? `_${i + 1}` : ''}`;
        if (block.output === 'print') { printHtml(html, name); }
        else if (block.output === 'eml') {
          const headers = {
            to: resolvePlaceholders(block.eml?.to ?? '', row, rt.state.vars),
            cc: resolvePlaceholders(block.eml?.cc ?? '', row, rt.state.vars),
            subject: resolvePlaceholders(block.eml?.subject ?? '', row, rt.state.vars),
          };
          downloadBlob(emlBlob(html, headers), `${name}.eml`);
        } else {
          const blob = await htmlToPdfBlob(html);
          await saveBlob(blob, `${name}.pdf`);
        }
      }
    } finally { setBusy(false); }
  }

  const disabled = busy || (block.mode === 'per-row' && data.length === 0);
  return (
    <button onClick={generate} disabled={disabled}
      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 disabled:opacity-50 text-white text-sm font-semibold">
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
      {block.label}{block.mode === 'per-row' && data.length > 0 ? ` (${data.length})` : ''}
    </button>
  );
}

// ── Form + records ────────────────────────────────────────────────────────────

export function FormView({ block }: { block: FormBlock }) {
  const rt = useRuntime();
  const [values, setValues] = useState<Row>(() => Object.fromEntries(block.fields.map(f => [f.key, rt.state.vars[f.key] ?? f.defaultValue ?? ''])));
  const serializedVars = JSON.stringify(rt.state.vars);
  useEffect(() => {
    if (block.target === 'vars') {
      const saved = JSON.parse(serializedVars) as Row;
      setValues(Object.fromEntries(block.fields.map(f => [f.key, saved[f.key] ?? f.defaultValue ?? ''])));
    }
  }, [block.fields, block.target, serializedVars]);
  const set = (k: string, v: unknown) => setValues((s) => ({ ...s, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    for (const f of block.fields) if (f.required && !String(values[f.key] ?? '').trim()) return;
    if (block.target === 'records') { rt.addRecord({ ...values }); setValues({}); }
    else rt.setVars({ ...values });
  }

  return (
    <form onSubmit={submit} className="saas-card !p-4 space-y-3">
      {block.title && <h3 className="text-sm font-bold text-gray-900 dark:text-white">{block.title}</h3>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {block.fields.map((f) => (
          <div key={f.key} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
            <label htmlFor={`field-${block.id}-${f.key}`} className="label-xs">{f.label}{f.required ? ' *' : ''}</label>
            {f.type === 'select' ? (
              <select id={`field-${block.id}-${f.key}`} className="saas-input !py-2 text-sm" value={String(values[f.key] ?? '')} onChange={(e) => set(f.key, e.target.value)}>
                <option value="">—</option>
                {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.type === 'checkbox' ? (
              <input id={`field-${block.id}-${f.key}`} type="checkbox" className="rounded border-gray-300 text-primary-600" checked={!!values[f.key]} onChange={(e) => set(f.key, e.target.checked)} />
            ) : f.type === 'textarea' ? (
              <textarea id={`field-${block.id}-${f.key}`} className="saas-input !py-2 text-sm" rows={3} value={String(values[f.key] ?? '')} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />
            ) : (
              <input id={`field-${block.id}-${f.key}`} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} className="saas-input !py-2 text-sm"
                value={String(values[f.key] ?? '')} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />
            )}
          </div>
        ))}
      </div>
      <button type="submit" className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold">
        <Plus className="w-4 h-4" /> {block.submitLabel}
      </button>
    </form>
  );
}

export function RecordsView({ block }: { block: RecordsBlock }) {
  const rt = useRuntime();
  const records = rt.state.records;
  const cols = block.fields.length ? block.fields : (records[0] ? Object.keys(records[0]) : []);
  return (
    <div className="saas-card !p-0 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-gray-100 dark:border-dark-border flex items-center justify-between">
        <span className="text-sm font-bold text-gray-900 dark:text-white">{block.title ?? 'Records'}</span>
        <span className="text-xs text-gray-400">{records.length}</span>
      </div>
      {records.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-400">No records yet</p>
      ) : (
        <div className="overflow-auto max-h-[420px]">
          <table className="w-full text-sm whitespace-nowrap">
            <thead className="bg-gray-50 dark:bg-slate-800/50 sticky top-0">
              <tr>{cols.map((c) => <th key={c} className="px-3 py-2 text-left font-semibold text-gray-700 dark:text-gray-300">{c}</th>)}<th className="w-8" /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-dark-border">
              {records.map((r, i) => (
                <tr key={i}>
                  {cols.map((c) => <td key={c} className="px-3 py-1.5 text-gray-600 dark:text-gray-400">{String(r[c] ?? '')}</td>)}
                  <td className="px-2"><button onClick={() => rt.removeRecord(i)} className="text-gray-300 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── TSV output ────────────────────────────────────────────────────────────────

export function TsvOutputView({ block }: { block: TsvOutputBlock }) {
  const data = useDatasetFor(block.id);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const tsv = useMemo(() => {
    return rowsToTsv(data, block.maxRows ?? 500);
  }, [data, block.maxRows]);

  function copyAll() {
    setCopyError(null);
    navigator.clipboard?.writeText(rowsToTsv(data)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })
      .catch(() => setCopyError('Unable to copy. Check clipboard permissions.'));
    if (!navigator.clipboard) setCopyError('Clipboard is unavailable. Use a secure connection.');
  }

  return (
    <div className="saas-card !p-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">{block.label}</p>
        {data.length > 0 && (
          <button onClick={copyAll}
            className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800">
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied!' : 'Copy all'}
          </button>
        )}
      </div>
      {data.length === 0 ? (
        <p className="text-xs text-gray-400">No data yet</p>
      ) : (
        <>
          <textarea readOnly rows={8} className="saas-input font-mono text-xs resize-y" value={tsv} />
          <p className="text-xs text-gray-400 mt-1">Showing {Math.min(data.length, block.maxRows ?? 500)} of {data.length} rows · Copy all includes every row</p>
          {copyError && <p role="alert" className="mt-2 text-sm text-red-600">{copyError}</p>}
        </>
      )}
    </div>
  );
}

// ── Dropdown list ─────────────────────────────────────────────────────────────

export function DropdownView({ block }: { block: DropdownBlock }) {
  const rt = useRuntime();
  const current = String(rt.state.vars[block.varKey] ?? '');

  const options = useMemo(() => {
    return block.items
      .split('\n')
      .map((line) => {
        const parts = line.split('\t');
        const value = parts[0].trim();
        const label = parts.length > 1 ? parts[1].trim() : value;
        return { value, label };
      })
      .filter((o) => o.value);
  }, [block.items]);

  return (
    <div className="saas-card !p-4">
      <p className="text-sm font-semibold text-gray-900 dark:text-white mb-2">{block.label}</p>
      <select className="saas-input !py-2 text-sm" value={current}
        onChange={(e) => rt.setVar(block.varKey, e.target.value)}>
        <option value="">{block.placeholder ?? 'Choose…'}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {current && <p className="text-xs text-gray-400 mt-1.5">{block.varKey}: <span className="font-mono">{current}</span></p>}
    </div>
  );
}
