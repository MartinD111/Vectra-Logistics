'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, FileText, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useT } from '@vectra/ui';
import { useAiComplete } from '@/lib/hooks/useAi';
import { blockDef, type MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { applyPatch, buildPatchRequest, describeOperation, parseProposal, type AiTask, type PatchOperation } from '@/lib/miniProgram/aiPatch';
import type { AiCompleteRequest } from '@/lib/api/ai.api';

interface Props {
  config: MiniProgramConfig;
  revision: number;
  selectedId: string | null;
  initialTask?: AiTask;
  initialPrompt?: string;
  promptMaxLength?: number;
  onClose: () => void;
  onIntentResolved?: () => void;
  onApply: (operations: PatchOperation[], baseRevision: number, selectedTarget: string | null) => string | null;
}
export type AiCapability = ReturnType<typeof useAiComplete>;
type Capability = AiCapability;
export interface PatchReviewAdapter<C, O> {
  selected: (config: C, id: string | null) => { name: string } | undefined;
  buildRequest: (config: C, task: AiTask, prompt: string, selectedId: string | null) => AiCompleteRequest;
  parse: (text: string) => { operations: O[] };
  apply: (config: C, operations: O[], selectedId: string | null) => C;
  describe: (config: C, operation: O) => ReturnType<typeof describeOperation>;
  copy?: Record<string, string>;
  tasks?: AiTask[];
}
interface PatchReviewProps<C, O> extends Omit<Props, 'config' | 'onApply'> {
  config: C;
  onApply: (operations: O[], baseRevision: number, selectedTarget: string | null) => string | null;
  adapter: PatchReviewAdapter<C, O>;
  capability: Capability;
  contextLabel?: string;
  presentation?: 'default' | 'page';
}
type Review<C> = { base: C; revision: number; target: string | null; rows: { text: string; checked: boolean; editing: boolean }[] };
const miniProgramAdapter: PatchReviewAdapter<MiniProgramConfig, PatchOperation> = {
  selected: (config, id) => { const block = config.blocks.find(b => b.id === id); return block ? { name: blockDef(block.kind)?.title ?? block.kind } : undefined; },
  buildRequest: buildPatchRequest, parse: parseProposal, apply: applyPatch, describe: describeOperation,
};
const button = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-vx-md px-3 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent disabled:opacity-40';
const input = 'mt-2 w-full min-w-0 rounded-vx-md border border-vx-line-strong bg-vx-surface p-3 text-vx-body text-vx-ink placeholder:text-vx-ink-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent';

export default function AiGeneratePanel(props: Props) {
  return <InlineAiCopilot {...props} capability={useAiComplete()} />;
}

/** Injection seam is presentational only: production always uses the company completion hook. */
export function InlineAiCopilot(props: Props & { capability: Capability }) {
  return InlinePatchCopilot({ ...props, adapter: miniProgramAdapter });
}

/** Shared review/lifecycle for typed document adapters; never renders proposed blocks. */
export function InlinePatchCopilot<C, O>({ config, revision, selectedId, initialTask = 'change', initialPrompt = '', promptMaxLength = 4_000, onClose, onIntentResolved, onApply, capability, adapter, contextLabel, presentation = 'default' }: PatchReviewProps<C, O>) {
  const translations = useT();
  const t: typeof translations.t = (key, ...args) => adapter.copy?.[key] ?? translations.t(key, ...args);
  const tn = translations.tn;
  const [task, setTask] = useState<AiTask>(initialTask);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [review, setReview] = useState<Review<C> | null>(null);
  const [contextName, setContextName] = useState<string | null>(null);
  const request = useRef(0);
  const openerTask = useRef(initialTask);
  const previousPrompt = useRef(initialPrompt);
  const controller = useRef<AbortController | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const liveRevision = useRef(revision); liveRevision.current = revision;
  const selected = adapter.selected(config, selectedId);
  const configured = !!capability.config && (capability.config.provider === 'local' ? !!capability.config.localEndpoint : capability.config.hasApiKey);
  const invalidate = () => { request.current++; controller.current?.abort(); controller.current = null; };
  useEffect(() => { const owner = request, transport = controller; promptRef.current?.focus(); return () => { owner.current++; transport.current?.abort(); }; }, []);
  useEffect(() => {
    if (openerTask.current === initialTask) return;
    openerTask.current = initialTask;
    request.current++; controller.current?.abort(); controller.current = null;
    setBusy(false); setTask(initialTask); setReview(null); setContextName(null); setError(null); setStatus(''); promptRef.current?.focus();
  }, [initialTask]);
  useEffect(() => {
    if (previousPrompt.current === initialPrompt) return;
    previousPrompt.current = initialPrompt;
    setPrompt(initialPrompt);
  }, [initialPrompt]);
  const staleMessage = t('programs.ai.stale');
  const stale = !!review && review.revision !== revision;
  function close() { invalidate(); onIntentResolved?.(); onClose(); }
  function cancel() { invalidate(); setBusy(false); setStatus(t('programs.ai.cancelled')); }
  async function generate() {
    invalidate(); const current = request.current;
    const base = config, baseRevision = revision, target = task === 'selected' ? selectedId : null;
    setError(null); setReview(null); setContextName(target && selected ? selected.name : t('programs.ai.contextProgram'));
    try {
      const req = adapter.buildRequest(base, task, prompt, target);
      const abort = new AbortController(); controller.current = abort;
      setBusy(true); setStatus(t('programs.ai.generating'));
      const response = await capability.complete(req, { signal: abort.signal, timeoutMs: 60_000 });
      if (request.current !== current || abort.signal.aborted) return;
      const proposal = adapter.parse(response.text);
      adapter.apply(base, proposal.operations, target);
      setReview({ base, revision: baseRevision, target, rows: proposal.operations.map(op => ({ text: JSON.stringify(op, null, 2), checked: true, editing: false })) });
      setStatus(liveRevision.current === baseRevision
        ? tn('programs.ai.proposalReady', proposal.operations.length, { count: proposal.operations.length })
        : staleMessage);
    } catch (e) {
      if (request.current !== current) return;
      const message = e instanceof Error ? e.message : t('programs.ai.unknownFailure');
      const name = e instanceof Error ? e.name : '';
      setError(name === 'TimeoutError' ? t('programs.ai.timeout')
        : name === 'AbortError' ? t('programs.ai.cancelled')
        : t('programs.ai.failureSuffix', { message: `${capability.config?.provider === 'local' ? t('programs.ai.localFailure') : t('programs.ai.cloudFailure')} ${message}` }));
      setStatus('');
    } finally { if (request.current === current) { setBusy(false); controller.current = null; } }
  }
  function parsedRows(rows: Review<C>['rows']) { return adapter.parse(JSON.stringify({ version: 1, operations: rows.map(row => JSON.parse(row.text)) })).operations; }
  let editedError: string | null = null;
  let selectedError: string | null = null;
  const operations = review?.rows.map(row => {
    try { return parsedRows([row])[0]; } catch { return undefined; }
  }) ?? [];
  if (review) {
    try { adapter.apply(review.base, parsedRows(review.rows), review.target); } catch (e) { editedError = e instanceof Error ? e.message : t('programs.ai.invalidJson'); }
    const checked = review.rows.filter(row => row.checked);
    if (checked.length) try { adapter.apply(review.base, parsedRows(checked), review.target); } catch (e) { selectedError = e instanceof Error ? e.message : t('programs.ai.invalidSelection'); }
  }
  function apply(all: boolean) {
    if (!review || stale || (all ? editedError : selectedError)) return;
    try {
      const batch = parsedRows(review.rows.filter(row => all || row.checked));
      adapter.apply(config, batch, review.target);
      const result = onApply(batch, review.revision, review.target);
      if (result) { setError(result); return; }
      const remaining = all ? [] : review.rows.filter(row => !row.checked);
      setReview(remaining.length ? { ...review, rows: remaining } : null);
      setStatus(`${tn('programs.ai.applied', batch.length, { count: batch.length })}${remaining.length ? t('programs.ai.appliedWithRemaining') : ''}`);
      setError(null);
      if (!remaining.length) { onIntentResolved?.(); promptRef.current?.focus(); }
    } catch (e) { setError(`${t('programs.ai.cannotApplyPrefix')} ${e instanceof Error ? e.message : ''}`); }
  }
  function reject(all: boolean) {
    if (!review) return;
    const rows = all ? [] : review.rows.filter(row => !row.checked);
    const count = review.rows.length - rows.length;
    setStatus(tn('programs.ai.rejected', count, { count }));
    setReview(rows.length ? { ...review, rows } : null); setError(null);
    if (!rows.length) { onIntentResolved?.(); promptRef.current?.focus(); }
  }
  const selectedCount = review?.rows.filter(row => row.checked).length ?? 0;
  const displayContext = contextName ?? (task === 'selected' && selected ? selected.name : t('programs.ai.contextProgram'));
  const tasks = ([
    ['create', t('programs.ai.task.create')],
    ['change', t('programs.ai.task.change')],
    ...(selected ? [['selected', t('programs.ai.task.selected')] as [AiTask, string]] : []),
  ] as [AiTask, string][]).filter(([key]) => !adapter.tasks || adapter.tasks.includes(key));
  const provider = capability.config?.provider === 'local' ? t('programs.ai.localConfigured') : t('programs.ai.cloudConfigured');
  const pagePresentation = presentation === 'page';
  return <section id="inline-ai-copilot" aria-label={t('programs.ai.panelLabel')} aria-busy={busy} onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close(); } }} className={`min-w-0 rounded-vx-lg border border-vx-line bg-vx-surface p-4 text-vx-ink sm:p-5 ${pagePresentation ? 'workspace-page-copilot' : ''}`}>
    <div className="copilot-header flex flex-wrap items-center justify-between gap-2">
      <div className="copilot-brand">
        {pagePresentation && <span className="copilot-mark" aria-hidden="true"><Sparkles size={21} /></span>}
        <div><h2 className="text-vx-heading font-semibold">{t('programs.ai.conversationTitle')}</h2>
          {pagePresentation && <p className="copilot-subtitle">A little direction. A page full of possibilities.</p>}
        </div>
      </div>
      <button type="button" className={`${button} ${pagePresentation ? 'copilot-close' : ''}`} aria-label={t('programs.ai.close')} title={t('programs.ai.close')} onClick={close}>{pagePresentation ? <X size={18} aria-hidden="true" /> : t('programs.ai.close')}</button>
    </div>
    {pagePresentation && <div className="copilot-intro"><span>YOUR IDEAS, TAKING SHAPE</span><h3>{task === 'create' ? 'Start with an idea.' : 'Make room for your next idea.'}</h3><p>Describe what you need. Review every change. Make it yours.</p></div>}
    <div className="copilot-modes mt-4 flex flex-wrap gap-2" role="group" aria-label={t('programs.ai.panelLabel')}>
      {tasks.map(([key, label]) => <button type="button" key={key} aria-pressed={task === key} disabled={busy}
        className={`${button} ${task === key ? 'bg-vx-accent-soft text-vx-accent' : ''}`}
        onClick={() => { setTask(key); if (!review) setContextName(null); }}>{label}</button>)}
    </div>
    <div className="copilot-scope">
    <p className="mt-4 text-vx-label text-vx-ink-2">{pagePresentation && <FileText size={13} aria-hidden="true" />}{t('programs.ai.context', { name: displayContext })}</p>
    {contextLabel && <p className="copilot-destination mt-2 break-words text-vx-label text-vx-ink-2">{contextLabel}</p>}
    </div>
    <label className="copilot-composer mt-4 block text-vx-body font-semibold"><span>{t('programs.ai.promptLabel')}</span>
      <textarea ref={promptRef} rows={4} maxLength={promptMaxLength} value={prompt} onChange={event => setPrompt(event.target.value)}
        className={input} placeholder={t('programs.ai.promptPlaceholder')} />
    </label>
    {promptMaxLength > 4_000 && <p className="mt-2 text-vx-label text-vx-ink-2">{t('programs.ai.promptCount', { count: prompt.length.toLocaleString(), max: promptMaxLength.toLocaleString() })}</p>}
    {pagePresentation ? <details className="copilot-details"><summary><ShieldCheck size={14} aria-hidden="true" /><span>Only this page is shared with your workspace AI</span><ChevronDown size={14} aria-hidden="true" /></summary><p>{t('programs.ai.privacy')}</p><p>{t('programs.ai.sensitive')}</p></details> : <>
      <p className="mt-4 text-vx-label text-vx-ink-2">{t('programs.ai.privacy')}</p>
      <p className="mt-2 text-vx-label text-vx-ink-2">{t('programs.ai.sensitive')}</p>
    </>}
    <div className="copilot-footer">
    <div className="copilot-availability">
    {capability.isLoading ? <p className="mt-4 text-vx-label text-vx-ink-2">{t('programs.ai.checking')}</p>
      : capability.error ? <div role="alert" className="mt-4 text-vx-label text-vx-danger"><p>{t('programs.ai.checkFailed')}</p><button type="button" className={button} onClick={() => void capability.refetch()}>{t('programs.ai.retryAvailability')}</button></div>
        : !configured ? <p className="mt-4 text-vx-label text-vx-ink-2">{t('programs.ai.unavailable')}</p>
          : <p className="mt-4 text-vx-label text-vx-ink-2">{t('programs.ai.workspaceProvider', { provider, note: t('programs.ai.availabilityNote') })}</p>}
    </div>
    <div className="copilot-actions mt-4 flex flex-wrap gap-2">
      <button type="button" className={`${button} copilot-generate bg-vx-accent text-vx-accent-fg hover:brightness-95`}
        disabled={busy || !configured || capability.isLoading || !!capability.error || !prompt.trim() || (task === 'selected' && !selected)} onClick={() => void generate()}>
        {pagePresentation && busy && <Loader2 className="copilot-spinner" size={16} aria-hidden="true" />}
        {stale ? t('programs.ai.generateNew') : t('programs.ai.generate')}
        {pagePresentation && !busy && <ArrowUpRight size={17} aria-hidden="true" />}
      </button>
      {busy && <button type="button" className={button} onClick={cancel}>{t('programs.ai.cancelGeneration')}</button>}
    </div>
    </div>
    <p role="status" aria-live="polite" className="copilot-status mt-4 text-vx-label text-vx-ink-2">{status}</p>
    {error && <p role="alert" className="mt-4 text-vx-label text-vx-danger">{error}</p>}
    {!review ? <div className="copilot-empty mt-6 border-t border-vx-line pt-5">
      {pagePresentation && <span className="copilot-empty-icon" aria-hidden="true"><Sparkles size={17} /></span>}
      <div>
      <h3 className="text-vx-heading font-semibold">{t('programs.ai.noProposalTitle')}</h3>
      <p className="mt-2 text-vx-body text-vx-ink-2">{t('programs.ai.noProposalBody')}</p>
      </div>
    </div> : <div className="copilot-review mt-6 min-w-0 border-t border-vx-line pt-5">
      <h3 className="text-vx-heading font-semibold">{t('programs.ai.reviewTitle')}</h3>
      <p className="mt-2 text-vx-label text-vx-ink-2">{t('programs.ai.reviewBody')}</p>
      {stale && <p role="alert" className="mt-4 text-vx-label text-vx-danger">{staleMessage}</p>}
      {editedError && <p role="alert" className="mt-4 text-vx-label text-vx-danger">{editedError}</p>}
      {selectedError && selectedError !== editedError && <p role="alert" className="mt-4 text-vx-label text-vx-danger">{t('programs.ai.selectedCannotApply', { message: selectedError })}</p>}
      {review.rows.map((row, index) => {
        const op = operations[index];
        const description = op ? adapter.describe(review.base, op) : null;
        const label = description?.label ?? t('programs.ai.changeLabel', { index: index + 1 });
        return <div key={index} className="mt-4 min-w-0 border-t border-vx-line py-4">
          <label className="flex min-h-[44px] items-center gap-3 text-vx-label font-semibold [overflow-wrap:anywhere]"><input type="checkbox" className="h-4 w-4 shrink-0 accent-vx-accent" checked={row.checked} onChange={event => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, checked: event.target.checked } : item) })} /><span className="min-w-0">{t('programs.ai.selectChange', { index: index + 1, label })}</span></label>
          <div className="space-y-2 [overflow-wrap:anywhere] text-vx-label text-vx-ink-2">{description?.changes.map(change => <div key={change.field}><p className="font-semibold text-vx-ink">{change.field}</p><p>{t('programs.ai.before', { value: change.before })}</p><p>{t('programs.ai.after', { value: change.after })}</p></div>)}{description?.note && <p>{description.note}</p>}</div>
          <button type="button" className={button} aria-expanded={row.editing} onClick={() => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, editing: !item.editing } : item) })}>{row.editing ? t('programs.ai.closeProposalEditor') : t('programs.ai.editProposal')}</button>
          {row.editing && <label className="mt-2 block text-vx-label">{t('programs.ai.operationJson', { index: index + 1 })}<textarea rows={7} maxLength={64000} className={`${input} font-mono`} value={row.text} onChange={event => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, text: event.target.value } : item) })} /></label>}
        </div>;
      })}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={`${button} text-vx-accent`} disabled={stale || !!selectedError || !selectedCount} onClick={() => apply(false)}>{t('programs.ai.applySelected')}</button>
        <button type="button" className={`${button} text-vx-accent`} disabled={stale || !!editedError} onClick={() => apply(true)}>{t('programs.ai.applyAll')}</button>
        <button type="button" className={button} disabled={!selectedCount} onClick={() => reject(false)}>{t('programs.ai.rejectSelected')}</button>
        <button type="button" className={button} onClick={() => reject(true)}>{t('programs.ai.rejectAll')}</button>
      </div>
    </div>}
  </section>;
}
