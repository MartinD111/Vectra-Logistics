'use client';

import { useState } from 'react';
import type { TextReportBlock, WorkbookBlock } from '@/lib/miniProgram/blocks';
import { useRuntime } from '@/lib/miniProgram/runtime';
import { reportText, renderText, workbookBlob } from '@/lib/miniProgram/workbook';
import { downloadBlob } from '@/lib/miniProgram/fileSaver';
import { emlBlob } from '@/lib/miniProgram/docExport';

const button = 'min-h-[44px] rounded-vx-md bg-vx-accent px-4 py-2 font-semibold text-vx-accent-fg disabled:opacity-40';
const safeFile = (name: string) => name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 150) || 'report';
export function WorkbookView({ block }: { block: WorkbookBlock }) {
  const rt = useRuntime();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function download() {
    if (rt.busy || rt.error) return;
    setBusy(true); setError('');
    try {
      const blob = await workbookBlob(block.sheets, rt.result.outputOf, rt.state.vars);
      downloadBlob(blob, `${safeFile(renderText(block.fileName, undefined, rt.state.vars)).replace(/\.xlsx$/i, '')}.xlsx`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Excel export failed'); }
    finally { setBusy(false); }
  }
  return <div><button type="button" className={button} disabled={busy || rt.busy || !!rt.error || block.sheets.some(s => !Object.hasOwn(rt.result.outputOf, s.source.blockId))} onClick={() => void download()}>{busy ? 'Preparing Excel…' : block.label}</button>{error && <p role="alert">{error}</p>}</div>;
}
export function TextReportView({ block }: { block: TextReportBlock }) {
  const rt = useRuntime();
  const [notice, setNotice] = useState('');
  const text = rt.busy || rt.error ? '' : reportText(block.template, block.rowTemplate, block.separator, rt.result.inputTo[block.id] ?? [], rt.state.vars);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setNotice('Copied'); }
    catch { setNotice('Unable to copy. Select the preview text and copy it.'); }
  }
  const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return <section className="space-y-3 rounded-vx-md border border-vx-line p-4">
    <label htmlFor={`report-${block.id}`} className="block font-semibold text-vx-ink">{block.label}</label>
    <textarea id={`report-${block.id}`} readOnly value={text} rows={8} className="saas-input w-full font-mono text-sm" />
    <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={!text} onClick={() => void copy()}>Copy text</button>
      <button type="button" className={button} disabled={!text} onClick={() => downloadBlob(emlBlob(`<pre>${escape(text)}</pre>`, { subject: renderText(block.subject, undefined, rt.state.vars) }), `${safeFile(renderText(block.fileName, undefined, rt.state.vars))}.eml`)}>Download email</button></div>
    {notice && <p role="status">{notice}</p>}
  </section>;
}
