'use client';

import { useEffect, useRef, useState } from 'react';
import { useAiComplete } from '@/lib/hooks/useAi';
import { blockDef, type MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { applyPatch, buildPatchRequest, describeOperation, parseProposal, type AiTask, type PatchOperation } from '@/lib/miniProgram/aiPatch';

interface Props {
  config: MiniProgramConfig;
  revision: number;
  selectedId: string | null;
  initialTask?: AiTask;
  onClose: () => void;
  onApply: (operations: PatchOperation[], baseRevision: number, selectedTarget: string | null) => string | null;
}
type Capability = ReturnType<typeof useAiComplete>;
type Review = { base: MiniProgramConfig; revision: number; target: string | null; rows: { text: string; checked: boolean; editing: boolean }[] };
const button = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded px-3 text-sm font-semibold hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-40 dark:hover:bg-slate-700';
const input = 'mt-2 w-full min-w-0 rounded border border-slate-300 bg-white p-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:border-slate-600 dark:bg-slate-900';
const staleMessage = 'Your draft changed after this request. Generate a new proposal before applying changes.';

export default function AiGeneratePanel(props: Props) {
  return <InlineAiCopilot {...props} capability={useAiComplete()} />;
}

/** Injection seam is presentational only: production always uses the company completion hook. */
export function InlineAiCopilot({ config, revision, selectedId, initialTask = 'change', onClose, onApply, capability }: Props & { capability: Capability }) {
  const [task, setTask] = useState<AiTask>(initialTask);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const [contextName, setContextName] = useState<string | null>(null);
  const request = useRef(0);
  const openerTask = useRef(initialTask);
  const controller = useRef<AbortController | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const liveRevision = useRef(revision); liveRevision.current = revision;
  const selected = config.blocks.find(b => b.id === selectedId);
  const configured = !!capability.config && (capability.config.provider === 'local' ? !!capability.config.localEndpoint : capability.config.hasApiKey);
  const invalidate = () => { request.current++; controller.current?.abort(); controller.current = null; };
  useEffect(() => { const owner = request, transport = controller; promptRef.current?.focus(); return () => { owner.current++; transport.current?.abort(); }; }, []);
  useEffect(() => {
    if (openerTask.current === initialTask) return;
    openerTask.current = initialTask;
    request.current++; controller.current?.abort(); controller.current = null;
    setBusy(false); setTask(initialTask); setReview(null); setContextName(null); setError(null); setStatus(''); promptRef.current?.focus();
  }, [initialTask]);
  const stale = !!review && review.revision !== revision;
  function close() { invalidate(); onClose(); }
  function cancel() { invalidate(); setBusy(false); setStatus('Generation cancelled. Your draft is unchanged.'); }
  async function generate() {
    invalidate(); const current = request.current;
    const base = config, baseRevision = revision, target = task === 'selected' ? selectedId : null;
    setError(null); setReview(null); setContextName(target && selected ? blockDef(selected.kind)?.title ?? selected.kind : 'Entire program');
    try {
      const req = buildPatchRequest(base, task, prompt, target);
      const abort = new AbortController(); controller.current = abort;
      setBusy(true); setStatus('Generating proposal…');
      const response = await capability.complete(req, { signal: abort.signal, timeoutMs: 60_000 });
      if (request.current !== current || abort.signal.aborted) return;
      const proposal = parseProposal(response.text);
      applyPatch(base, proposal.operations, target);
      setReview({ base, revision: baseRevision, target, rows: proposal.operations.map(op => ({ text: JSON.stringify(op, null, 2), checked: true, editing: false })) });
      setStatus(liveRevision.current === baseRevision ? `Proposal ready: ${proposal.operations.length} change${proposal.operations.length === 1 ? '' : 's'}.` : staleMessage);
    } catch (e) {
      if (request.current !== current) return;
      const message = e instanceof Error ? e.message : 'Unknown request failure.';
      const name = e instanceof Error ? e.name : '';
      setError(name === 'TimeoutError' ? 'AI took too long to respond. Your draft is unchanged. Try again with a shorter request.'
        : name === 'AbortError' ? 'Generation cancelled. Your draft is unchanged.'
        : `${capability.config?.provider === 'local' ? 'Your workspace AI could not be reached or returned an invalid proposal.' : 'AI returned an invalid proposal or could not be reached.'} Your draft is unchanged. ${message}`);
      setStatus('');
    } finally { if (request.current === current) { setBusy(false); controller.current = null; } }
  }
  function parsedRows(rows: Review['rows']) { return parseProposal(JSON.stringify({ version: 1, operations: rows.map(row => JSON.parse(row.text)) })).operations; }
  let editedError: string | null = null;
  let selectedError: string | null = null;
  const operations = review?.rows.map(row => {
    try { return parsedRows([row])[0]; } catch { return undefined; }
  }) ?? [];
  if (review) {
    try { applyPatch(review.base, parsedRows(review.rows), review.target); } catch (e) { editedError = e instanceof Error ? e.message : 'Invalid proposal JSON.'; }
    const checked = review.rows.filter(row => row.checked);
    if (checked.length) try { applyPatch(review.base, parsedRows(checked), review.target); } catch (e) { selectedError = e instanceof Error ? e.message : 'Invalid selected changes.'; }
  }
  function apply(all: boolean) {
    if (!review || stale || (all ? editedError : selectedError)) return;
    try {
      const batch = parsedRows(review.rows.filter(row => all || row.checked));
      applyPatch(config, batch, review.target);
      const result = onApply(batch, review.revision, review.target);
      if (result) { setError(result); return; }
      const remaining = all ? [] : review.rows.filter(row => !row.checked);
      setReview(remaining.length ? { ...review, rows: remaining } : null);
      setStatus(`Applied ${batch.length} change${batch.length === 1 ? '' : 's'} to your draft. Undo can restore the previous draft.${remaining.length ? ' Your draft has changed. Generate a new proposal for any remaining changes.' : ''}`);
      setError(null);
      if (!remaining.length) promptRef.current?.focus();
    } catch (e) { setError(`These changes cannot be applied together. Select their required source changes or edit the proposal. ${e instanceof Error ? e.message : ''}`); }
  }
  function reject(all: boolean) {
    if (!review) return;
    const rows = all ? [] : review.rows.filter(row => !row.checked);
    const count = review.rows.length - rows.length;
    setStatus(`Rejected ${count} proposed change${count === 1 ? '' : 's'}. Your draft is unchanged.`);
    setReview(rows.length ? { ...review, rows } : null); setError(null);
    if (!rows.length) promptRef.current?.focus();
  }
  const selectedCount = review?.rows.filter(row => row.checked).length ?? 0;
  const displayContext = contextName ?? (task === 'selected' && selected ? blockDef(selected.kind)?.title ?? selected.kind : 'Entire program');
  return <section id="inline-ai-copilot" aria-label="AI copilot" className="workspace-ai-copilot mb-8 min-w-0 border-y border-slate-200 bg-slate-50 p-4 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close(); }
  }}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">AI copilot</h2><button type="button" className={button} onClick={close}>Close copilot</button></div>
    <div className="mt-4 flex flex-wrap gap-2">{([['create', 'Create program'], ['change', 'Change program'], ...(selected ? [['selected', 'Change selected block']] : [])] as [AiTask, string][]).map(([key, label]) => <button type="button" key={key} aria-pressed={task === key} disabled={busy} className={`${button} ${task === key ? 'text-primary-700 ring-1 ring-primary-600 dark:text-primary-400' : ''}`} onClick={() => { setTask(key); if (!review) setContextName(null); }}>{label}</button>)}</div>
    <p className="mt-4 text-sm">Context: {displayContext}</p>
    <label className="mt-4 block text-sm font-semibold">Describe the result you want<textarea ref={promptRef} rows={4} maxLength={4000} value={prompt} onChange={event => setPrompt(event.target.value)} className={input} placeholder="For example, add an Excel input, keep VIN and weight columns, and add an export button." /></label>
    <p className="mt-4 text-sm">Your prompt and program configuration are sent to your workspace AI. Uploaded files and sample rows are not included automatically.</p>
    <p className="mt-2 text-sm">Configuration can contain sensitive authored text. Review it before sharing. AI cannot write custom JavaScript or plugins; use declarative blocks. Apply updates the normal live preview. Undo restores configuration, not external effects.</p>
    {capability.isLoading ? <p className="mt-4 text-sm">Checking AI availability…</p> : capability.error ? <div role="alert" className="mt-4 text-sm"><p>AI availability could not be checked. Retry checking availability.</p><button type="button" className={button} onClick={() => void capability.refetch()}>Retry checking availability</button></div> : !configured ? <p className="mt-4 text-sm">AI is not available in this workspace. Ask an administrator to enable it.</p> : <p className="mt-4 text-sm">Workspace AI: {capability.config?.provider === 'local' ? 'configured local service' : 'configured cloud service'}. Availability is not a live connection check.</p>}
    <div className="mt-4 flex flex-wrap gap-2"><button type="button" className={button} disabled={busy || !configured || capability.isLoading || !!capability.error || !prompt.trim() || (task === 'selected' && !selected)} onClick={() => void generate()}>{stale ? 'Generate new proposal' : 'Generate proposal'}</button>{busy && <button type="button" className={button} onClick={cancel}>Cancel generation</button>}</div>
    <p role="status" aria-live="polite" className="mt-4 text-sm">{status}</p>
    {error && <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{error}</p>}
    {!review ? <div className="mt-6"><h3 className="text-xl font-semibold">No proposal yet</h3><p className="mt-2 text-base">Describe a change above, then generate a proposal to review before applying it.</p></div> : <div className="mt-6 min-w-0">
      <h3 className="text-xl font-semibold">Review proposed changes</h3><p className="mt-2 text-sm">These suggestions have not been applied. Apply the changes you want, then save your draft.</p>
      {stale && <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{staleMessage}</p>}
      {editedError && <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{editedError}</p>}
      {selectedError && selectedError !== editedError && <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">Selected changes cannot be applied together. {selectedError}</p>}
      {review.rows.map((row, index) => {
        const op = operations[index];
        const description = op ? describeOperation(review.base, op) : null;
        const label = description?.label ?? `Change ${index + 1} — invalid JSON`;
        return <div key={index} className="mt-4 min-w-0 border-t border-slate-300 py-4 dark:border-slate-600">
          <label className="flex min-h-[44px] items-center gap-3 text-sm font-semibold [overflow-wrap:anywhere]"><input type="checkbox" className="shrink-0" checked={row.checked} onChange={event => setReview({ ...review, rows: review.rows.map((r, i) => i === index ? { ...r, checked: event.target.checked } : r) })} /><span className="min-w-0">Select change {index + 1}: {label}</span></label>
          <div className="space-y-2 [overflow-wrap:anywhere] text-sm">{description?.changes.map(change => <div key={change.field}><p className="font-semibold">{change.field}</p><p>Before: {change.before}</p><p>After: {change.after}</p></div>)}{description?.note && <p>{description.note}</p>}</div>
          <button type="button" className={button} aria-expanded={row.editing} onClick={() => setReview({ ...review, rows: review.rows.map((r, i) => i === index ? { ...r, editing: !r.editing } : r) })}>{row.editing ? 'Close proposal editor' : 'Edit proposal'}</button>
          {row.editing && <label className="mt-2 block text-sm">Operation {index + 1} JSON — inert proposal data<textarea rows={7} maxLength={64000} className={`${input} font-mono !text-sm`} value={row.text} onChange={event => setReview({ ...review, rows: review.rows.map((r, i) => i === index ? { ...r, text: event.target.value } : r) })} /></label>}
        </div>;
      })}
      <div className="mt-4 flex flex-wrap gap-2"><button type="button" className={`${button} text-primary-700 dark:text-primary-400`} disabled={stale || !!selectedError || !selectedCount} onClick={() => apply(false)}>Apply selected changes</button><button type="button" className={`${button} text-primary-700 dark:text-primary-400`} disabled={stale || !!editedError} onClick={() => apply(true)}>Apply all changes</button><button type="button" className={button} disabled={!selectedCount} onClick={() => reject(false)}>Reject selected changes</button><button type="button" className={button} onClick={() => reject(true)}>Reject all changes</button></div>
    </div>}
  </section>;
}
