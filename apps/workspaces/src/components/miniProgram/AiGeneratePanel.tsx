'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, FileText, Loader2, Paperclip, Send, Sparkles, Square, X } from 'lucide-react';
import { useT } from '@vectra/ui';
import { useAiComplete } from '@/lib/hooks/useAi';
import { blockDef, type MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { applyPatch, buildPatchRequest, describeOperation, parseProposal, type AiTask, type PatchOperation } from '@/lib/miniProgram/aiPatch';
import { attachmentContext, readAiAttachment, type AiAttachment } from '../../lib/miniProgram/aiAttachments';
import { runProgramWorkflow, type ProgramActivity, type ProgramChatMessage, type ProgramPlan } from '../../lib/miniProgram/aiWorkflow';
import type { AiCompleteRequest } from '@/lib/api/ai.api';
import { renderPageProposalReview, type ProposalOp } from '../projectPage/pageProposalReview';
import type { PageActivity, PageChatMessage, PageWorkflowResult } from '../../lib/projectPage/aiWorkflow';

interface Props {
  config: MiniProgramConfig;
  revision: number;
  selectedId: string | null;
  initialTask?: AiTask;
  initialPrompt?: string;
  promptMaxLength?: number;
  workflow?: boolean;
  intentVersion?: number;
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
  /** Validate and describe a complete ordered batch without publishing changes. */
  preview?: (config: C, operations: O[], target: string | null) => ReturnType<typeof describeOperation>[];
  copy?: Record<string, string>;
  tasks?: AiTask[];
}
export interface PageWorkflowAdapter<C, O> {
  run: (input: {
    document: C;
    task: AiTask;
    selectedId: string | null;
    messages: PageChatMessage[];
    previousProposal: O[] | null;
    signal: AbortSignal;
    complete: Capability['complete'];
    onActivity?: (activity: PageActivity) => void;
    timeoutMs?: number;
  }) => Promise<Omit<PageWorkflowResult, 'operations'> & { operations: O[] | null }>;
}
interface PatchReviewProps<C, O> extends Omit<Props, 'config' | 'onApply'> {
  config: C;
  onApply: (operations: O[], baseRevision: number, selectedTarget: string | null) => string | null;
  adapter: PatchReviewAdapter<C, O>;
  pageWorkflow?: PageWorkflowAdapter<C, O>;
  capability: Capability;
  contextLabel?: string;
  presentation?: 'default' | 'page';
}
type Review<C> = { base: C; revision: number; target: string | null; partiallyApplied?: boolean; rows: { text: string; checked: boolean; editing: boolean }[] };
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
export function InlinePatchCopilot<C, O>({ config, revision, selectedId, initialTask = 'change', initialPrompt = '', promptMaxLength = 4_000, workflow = false, intentVersion = 0, onClose, onIntentResolved, onApply, capability, adapter, pageWorkflow, contextLabel, presentation = 'default' }: PatchReviewProps<C, O>) {
  const pagePresentation = presentation === 'page';
  const usePageWorkflow = pagePresentation && !!pageWorkflow;
  const translations = useT();
  const t: typeof translations.t = (key, ...args) => adapter.copy?.[key] ?? translations.t(key, ...args);
  const tn = translations.tn;
  const [task, setTask] = useState<AiTask>(initialTask);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [activity, setActivity] = useState<ProgramActivity>('understand');
  const [pageActivity, setPageActivity] = useState<PageActivity>('understand');
  const [pageLimitations, setPageLimitations] = useState<string[]>([]);
  const [messages, setMessages] = useState<ProgramChatMessage[]>([]);
  const [plan, setPlan] = useState<ProgramPlan | null>(null);
  const [errorDetail, setErrorDetail] = useState('');
  const [refining, setRefining] = useState(false);
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const [fileError, setFileError] = useState('');
  const [readingFiles, setReadingFiles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [review, setReview] = useState<Review<C> | null>(null);
  const [contextName, setContextName] = useState<string | null>(null);
  const request = useRef(0);
  const opener = useRef({ task: initialTask, target: selectedId, version: intentVersion });
  const previousPrompt = useRef(initialPrompt);
  const controller = useRef<AbortController | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const pageChatEndRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const lastWorkflowAction = useRef(false);
  const pendingPageUserRef = useRef<string | null>(null);
  const liveRevision = useRef(revision); liveRevision.current = revision;
  const selected = adapter.selected(config, selectedId);
  const configured = !!capability.config && (capability.config.provider === 'local' ? !!capability.config.localEndpoint : capability.config.hasApiKey);
  const invalidate = () => { request.current++; controller.current?.abort(); controller.current = null; };
  useEffect(() => { const owner = request, transport = controller; promptRef.current?.focus(); return () => { owner.current++; transport.current?.abort(); }; }, []);
  useEffect(() => {
    const previous = opener.current;
    const targetChanged = (workflow || pagePresentation) && (task === 'selected' || initialTask === 'selected') && previous.target !== selectedId;
    if (previous.task === initialTask && previous.version === intentVersion && !targetChanged) {
      opener.current = { ...previous, target: selectedId };
      return;
    }
    opener.current = { task: initialTask, target: selectedId, version: intentVersion };
    const pendingText = usePageWorkflow && targetChanged ? pendingPageUserRef.current : null;
    if (pendingText !== null) pendingPageUserRef.current = null;
    request.current++; controller.current?.abort(); controller.current = null;
    setBusy(false); setTask(pagePresentation && targetChanged && selected ? 'selected' : initialTask); setReview(null); setContextName(null); setError(null); setErrorDetail('');
    setStatus(pagePresentation && targetChanged
      ? (usePageWorkflow ? 'Selection changed. Send a new request for the selected block.' : 'Selection changed. Generate a new proposal for the selected block.')
      : '');
    setActivity('understand'); setPageActivity('understand'); setPageLimitations([]); setPlan(null); setRefining(false);
    if (!workflow) {
      if (pendingText !== null) {
        setMessages(prev => prev[prev.length - 1]?.role === 'user' ? prev.slice(0, -1) : prev);
        setPrompt(curr => curr || pendingText);
      } else if (!usePageWorkflow || !targetChanged) {
        setMessages([]);
      }
      setAttachments([]); setFileError('');
      if ((!pagePresentation || !targetChanged) && pendingText === null) setPrompt(initialPrompt);
    }
    // Selecting a runtime input must not steal focus from that input.
    if ((!workflow || previous.version !== intentVersion) && (!pagePresentation || !targetChanged
      || (typeof document !== 'undefined' && panelRef.current?.contains(document.activeElement)))) promptRef.current?.focus();
    // `task` is controlled locally by the scope picker; only opener changes reset it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTask, selectedId, intentVersion, workflow, pagePresentation]);
  useEffect(() => {
    if (previousPrompt.current === initialPrompt) return;
    previousPrompt.current = initialPrompt;
    if (!workflow || initialPrompt) setPrompt(initialPrompt);
  }, [initialPrompt, workflow]);
  const staleMessage = t('programs.ai.stale');
  const stale = !!review && review.revision !== revision;
  function close() { invalidate(); onIntentResolved?.(); onClose(); }
  function cancel() { invalidate(); setBusy(false); setStatus(t('programs.ai.cancelled')); if (pagePresentation) promptRef.current?.focus(); }
  const hasReview = !!review;
  useEffect(() => {
    if (!pagePresentation || !hasReview || typeof document === 'undefined') return;
    const active = document.activeElement;
    if (active === document.body || (active && panelRef.current?.contains(active))) {
      resultRef.current?.focus();
      resultRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [pagePresentation, hasReview]);
  useEffect(() => { if (workflow) endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages, activity, busy, workflow]);
  useEffect(() => { if (usePageWorkflow && (messages.length || busy)) pageChatEndRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages, pageActivity, busy, usePageWorkflow]);
  useEffect(() => { if (workflow && hasReview) resultRef.current?.scrollIntoView({ block: 'nearest' }); }, [hasReview, workflow]);
  useEffect(() => { if (refining) promptRef.current?.focus(); }, [refining]);
  async function runConversation(build = false) {
    if (busy || controller.current || readingFiles || !configured) return;
    const text = prompt.trim();
    const next: ProgramChatMessage[] = text ? [...messages, { role: 'user', text }] : messages;
    if (!next.length) return;
    lastWorkflowAction.current = build;
    invalidate(); const current = request.current;
    const abort = new AbortController(); controller.current = abort;
    const base = config, baseRevision = revision, target = task === 'selected' ? selectedId : null;
    setBusy(true); setRefining(false); setMessages(next); setPrompt(''); setError(null); setErrorDetail(''); setStatus(''); setReview(null);
    setContextName(target && selected ? selected.name : t('programs.ai.contextProgram'));
    try {
      const result = await runProgramWorkflow({
        action: build ? 'build' : 'chat', messages: next, plan, files: attachmentContext(attachments),
        config: base, task, target, targetName: target && selected ? selected.name : undefined,
        signal: abort.signal, complete: capability.complete, adapter,
        onActivity: value => { if (request.current === current) setActivity(value); },
        onPlan: (value, reply) => {
          if (request.current !== current) return;
          setPlan(value); setMessages([...next, { role: 'assistant', text: reply }]);
        },
      });
      if (request.current !== current || abort.signal.aborted) return;
      setPlan(result.plan); setMessages([...next, { role: 'assistant', text: result.reply }]);
      if (result.operations) {
        setReview({ base, revision: baseRevision, target, rows: result.operations.map(op => ({ text: JSON.stringify(op, null, 2), checked: true, editing: false })) });
        setStatus(liveRevision.current === baseRevision ? `${result.operations.length} changes checked. Review your draft below.` : staleMessage);
      } else {
        setActivity(result.plan ? 'plan' : 'understand');
      }
    } catch (e) {
      if (request.current !== current) return;
      const name = e instanceof Error ? e.name : '';
      setError(name === 'TimeoutError' ? 'The AI took too long. Your conversation is still here; try again.'
        : name === 'AbortError' ? t('programs.ai.cancelled')
        : 'The AI could not finish a valid draft. Retry, or adjust your request below.');
      setErrorDetail(e instanceof Error ? e.message : t('programs.ai.unknownFailure'));
    } finally {
      if (request.current === current) { setBusy(false); controller.current = null; }
    }
  }
  async function addFiles(files: FileList | null) {
    if (!files || busy || readingFiles) return;
    setReadingFiles(true); setFileError('');
    try {
      const additions: AiAttachment[] = [];
      let chars = attachments.reduce((sum, item) => sum + item.text.length, 0);
      const uniqueFiles = Array.from(files).filter(file => !attachments.some(item => item.id === `${file.name}-${file.lastModified}-${file.size}`));
      if (attachments.length + uniqueFiles.length > 5) throw new Error('You can attach up to 5 files. Remove a file first.');
      for (const file of uniqueFiles) {
        const attachment = await readAiAttachment(file, chars);
        additions.push(attachment); chars += attachment.text.length;
      }
      setAttachments(current => [...current, ...additions]);
    } catch (e) { setFileError(e instanceof Error ? e.message : 'Could not read this file.'); }
    finally { setReadingFiles(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  async function runPageConversation() {
    if (!pageWorkflow || busy || controller.current || !configured || capability.isLoading || capability.error || !prompt.trim() || (task === 'selected' && !selected)) return;
    const text = prompt.trim();
    const nextMessages: PageChatMessage[] = [...messages, { role: 'user', text }];
    const previousProposal: O[] | null = review ? (() => {
      try { return parsedRows(review.rows); } catch { return null; }
    })() : null;
    invalidate();
    const current = request.current;
    const abort = new AbortController(); controller.current = abort;
    pendingPageUserRef.current = text;
    const base = config, baseRevision = revision, target = task === 'selected' ? selectedId : null;
    setBusy(true); setMessages(nextMessages); setPrompt(''); setError(null); setErrorDetail(''); setStatus('');
    setPageActivity('understand');
    setContextName(target && selected ? selected.name : t('programs.ai.contextProgram'));
    try {
      const result = await pageWorkflow.run({
        document: base, task, selectedId: target, messages: nextMessages, previousProposal,
        signal: abort.signal, complete: capability.complete,
        onActivity: value => { if (request.current === current) setPageActivity(value); },
        timeoutMs: 60_000,
      });
      if (request.current !== current || abort.signal.aborted) return;
      pendingPageUserRef.current = null;
      setMessages([...nextMessages, { role: 'assistant', text: result.reply }]);
      setPageLimitations(result.limitations);
      if (result.operations && result.operations.length > 0) {
        adapter.apply(base, result.operations, target);
        setReview({ base, revision: baseRevision, target, rows: result.operations.map(op => ({ text: JSON.stringify(op, null, 2), checked: true, editing: false })) });
        setStatus(liveRevision.current === baseRevision
          ? tn('programs.ai.proposalReady', result.operations.length, { count: result.operations.length })
          : staleMessage);
      } else {
        setPageActivity('understand');
        setStatus('');
      }
    } catch (e) {
      if (request.current !== current) return;
      pendingPageUserRef.current = null;
      const message = e instanceof Error ? e.message : t('programs.ai.unknownFailure');
      const name = e instanceof Error ? e.name : '';
      setMessages(prev => prev.length === nextMessages.length ? nextMessages.slice(0, -1) : prev);
      setPrompt(curr => curr || text);
      setError(name === 'TimeoutError' ? t('programs.ai.timeout')
        : name === 'AbortError' ? t('programs.ai.cancelled')
        : t('programs.ai.failureSuffix', { message: `${capability.config?.provider === 'local' ? t('programs.ai.localFailure') : t('programs.ai.cloudFailure')} ${message}` }));
      setStatus('');
    } finally {
      if (request.current === current) { pendingPageUserRef.current = null; setBusy(false); controller.current = null; }
    }
  }
  function cancelPageGeneration() {
    const pendingText = usePageWorkflow ? (pendingPageUserRef.current ?? (busy ? messages[messages.length - 1]?.text ?? null : null)) : null;
    pendingPageUserRef.current = null;
    invalidate(); setBusy(false);
    if (pendingText !== null) {
      setMessages(prev => prev[prev.length - 1]?.role === 'user' ? prev.slice(0, -1) : prev);
      setPrompt(curr => curr || pendingText);
    }
    setStatus(t('programs.ai.cancelled'));
    if (pagePresentation) promptRef.current?.focus();
  }
  function newPageConversation() {
    pendingPageUserRef.current = null;
    invalidate(); setBusy(false); setMessages([]); setPageLimitations([]); setReview(null);
    setContextName(null); setError(null); setErrorDetail(''); setStatus('');
    setPageActivity('understand'); setPrompt(''); promptRef.current?.focus();
  }
  async function generate() {
    if (usePageWorkflow) { await runPageConversation(); return; }
    if (pagePresentation && (busy || controller.current || !configured || capability.isLoading || capability.error || !prompt.trim() || (task === 'selected' && !selected))) return;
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
  function changePrompt(value: string) {
    if (usePageWorkflow && busy) return;
    setPrompt(value);
    if (usePageWorkflow) return;
    if (pagePresentation && (busy || review)) {
      invalidate(); setBusy(false); setReview(null); setContextName(null); setError(null);
      setStatus('Request changed. Generate a new proposal.');
    }
  }
  function changeTask(next: AiTask) {
    setTask(next);
    if (pagePresentation && next !== task) {
      invalidate(); setBusy(false); setReview(null); setContextName(null); setError(null); setPageLimitations([]);
      setStatus(usePageWorkflow ? 'Scope changed. Send a new request.' : 'Scope changed. Generate a new proposal.');
    } else if (!review) setContextName(null);
  }
  function parsedRows(rows: Review<C>['rows']) { return adapter.parse(JSON.stringify({ version: 1, operations: rows.map(row => JSON.parse(row.text)) })).operations; }
  let editedError: string | null = null;
  let selectedError: string | null = null;
  const operations = review?.rows.map(row => {
    try { return parsedRows([row])[0]; } catch { return undefined; }
  }) ?? [];
  type Description = ReturnType<typeof describeOperation>;
  const descriptions = new Map<Review<C>['rows'][number], Description>();
  if (review && !review.partiallyApplied) {
    const { base, rows, target } = review;
    const validate = (batch: typeof rows) => {
      const parsed = parsedRows(batch);
      if (!adapter.preview) {
        adapter.apply(base, parsed, target);
        return;
      }
      const preview = adapter.preview(base, parsed, target);
      batch.forEach((row, i) => descriptions.set(row, preview[i]));
    };
    try { validate(rows); } catch (e) { editedError = e instanceof Error ? e.message : t('programs.ai.invalidJson'); }
    const checked = rows.filter(row => row.checked);
    // Keep unchecked rows for reference, but replay the exact subset the user can apply.
    if (checked.length === rows.length) selectedError = editedError;
    else if (checked.length) {
      try { validate(checked); } catch (e) { selectedError = e instanceof Error ? e.message : t('programs.ai.invalidSelection'); }
    }
  }
  function apply(all: boolean) {
    if (busy || !review || stale || (all ? editedError : selectedError)) return;
    try {
      const batch = parsedRows(review.rows.filter(row => all || row.checked));
      adapter.apply(config, batch, review.target);
      const result = onApply(batch, review.revision, review.target);
      if (result) { setError(result); return; }
      const remaining = all ? [] : review.rows.filter(row => !row.checked);
      setReview(remaining.length ? { ...review, rows: remaining, partiallyApplied: true } : null);
      setStatus(`${tn('programs.ai.applied', batch.length, { count: batch.length })}${remaining.length ? t('programs.ai.appliedWithRemaining') : ''}`);
      setError(null);
      if (!remaining.length) {
        if (workflow) setMessages(current => [...current, { role: 'assistant', text: 'Your draft is updated. Try it in the program builder, then save the draft when you are ready.' }]);
        onIntentResolved?.(); promptRef.current?.focus();
      }
    } catch (e) { setError(`${t('programs.ai.cannotApplyPrefix')} ${e instanceof Error ? e.message : ''}`); }
  }
  function reject(all: boolean) {
    if (!review) return;
    const rows = all ? [] : review.rows.filter(row => !row.checked);
    const count = review.rows.length - rows.length;
    setStatus(tn('programs.ai.rejected', count, { count }));
    setReview(rows.length ? { ...review, rows } : null); setError(null);
    if (workflow && !rows.length) setActivity('plan');
    if (!rows.length) { onIntentResolved?.(); promptRef.current?.focus(); }
  }
  const selectedCount = review?.rows.filter(row => row.checked).length ?? 0;
  const displayContext = contextName ?? (task === 'selected' && selected ? selected.name : t('programs.ai.contextProgram'));
  const tasks = ([
    ['create', t('programs.ai.task.create')],
    ['change', t('programs.ai.task.change')],
    ...(selected ? [['selected', t('programs.ai.task.selected')] as [AiTask, string]] : []),
  ] as [AiTask, string][]).filter(([key]) => !adapter.tasks || adapter.tasks.includes(key));
  const activityLabels: Record<ProgramActivity, string> = {
    understand: 'Understanding your request', plan: 'Preparing your plan', build: 'Building your program',
    validate: 'Checking the generated draft', repair: 'Fixing a validation issue', review: 'Ready for your review',
  };
  const pageActivityLabels: Record<PageActivity, string> = {
    understand: 'Understanding request…', draft: 'Drafting page changes…',
    validate: 'Validating proposal…', repair: 'Fixing a validation issue…', review: 'Ready for review',
  };
  const phaseIndex = review || activity === 'review' ? 3 : activity === 'understand' ? 0 : activity === 'plan' ? 1 : 2;
  const canBuild = !prompt.trim() && messages.length > 0 && (stale || (!review && activity !== 'review'));
  const ready = configured && !capability.isLoading && !capability.error && !readingFiles;
  const reviewContent = !review ? (workflow || usePageWorkflow ? null : <div className="copilot-empty mt-6 border-t border-vx-line pt-5">
      {pagePresentation && <span className="copilot-empty-icon" aria-hidden="true"><Sparkles size={17} /></span>}
      <div>
      <h3 className="text-vx-heading font-semibold">{t('programs.ai.noProposalTitle')}</h3>
      <p className="mt-2 text-vx-body text-vx-ink-2">{t('programs.ai.noProposalBody')}</p>
      </div>
    </div>) : pagePresentation ? renderPageProposalReview({
      reviewRef: resultRef, rows: review.rows.map((row, index) => {
        const rawOp = operations[index];
        const rawKind = rawOp && typeof rawOp === 'object' && 'op' in rawOp ? String((rawOp as { op: unknown }).op) : undefined;
        const op: ProposalOp | undefined = rawKind === 'insert' || rawKind === 'update' || rawKind === 'move' || rawKind === 'remove' ? rawKind : undefined;
        return {
          checked: row.checked,
          op,
          description: descriptions.get(row) ?? (rawOp ? adapter.describe(review.base, rawOp) : null),
        };
      }),
      busy, stale, staleMessage, editedError, selectedError,
      copy: { title: t('programs.ai.reviewTitle'), body: t('programs.ai.reviewBody'),
        applySelected: t('programs.ai.applySelected'), applyAll: t('programs.ai.applyAll'),
        rejectSelected: t('programs.ai.rejectSelected'), rejectAll: t('programs.ai.rejectAll') },
      onToggle: (index, checked) => setReview({ ...review, rows: review.rows.map((row, i) => i === index ? { ...row, checked } : row) }),
      onSelectAll: () => setReview({ ...review, rows: review.rows.map(row => ({ ...row, checked: true })) }),
      onApply: apply, onReject: reject,
      onRefine: () => {
        if (usePageWorkflow) {
          setError(null);
          setStatus('Describe your follow-up change below. Your current proposal stays available until you send.');
          promptRef.current?.focus();
          return;
        }
        invalidate(); setReview(null); setError(null); setStatus('Previous proposal discarded. Edit your request to generate another.'); promptRef.current?.focus();
      },
    }) : <div ref={resultRef} className="copilot-review mt-6 min-w-0 border-t border-vx-line pt-5">
      <h3 className="text-vx-heading font-semibold">{workflow ? 'Your draft is ready' : t('programs.ai.reviewTitle')}</h3>
      <p className="mt-2 text-vx-label text-vx-ink-2">{workflow ? `${review.rows.length} validated changes. Use this draft to update your program, then try it in the builder.` : t('programs.ai.reviewBody')}</p>
      {stale && <p role="alert" className="mt-4 text-vx-label text-vx-danger">{staleMessage}</p>}
      {editedError && <p role="alert" className="mt-4 text-vx-label text-vx-danger">{editedError}</p>}
      {selectedError && selectedError !== editedError && <p role="alert" className="mt-4 text-vx-label text-vx-danger">{t('programs.ai.selectedCannotApply', { message: selectedError })}</p>}
      {workflow && <div className="mt-4 flex flex-wrap gap-2"><button type="button" className={`${button} gap-2 bg-vx-accent !text-vx-accent-fg`} disabled={busy || stale || !!editedError} onClick={() => apply(true)}><Check size={16} />Use this draft</button><button type="button" className={button} disabled={busy} onClick={() => reject(true)}>Discard</button><button type="button" className={button} disabled={busy} onClick={() => setRefining(true)}>Request changes</button></div>}
      <details open={!workflow} className="mt-4">
      {workflow && <summary className="cursor-pointer py-2 text-xs font-medium text-vx-ink-2">Inspect {review.rows.length} changes</summary>}
      {review.rows.map((row, index) => {
        const op = operations[index];
        const description = op ? adapter.describe(review.base, op) : null;
        const label = description?.label ?? t('programs.ai.changeLabel', { index: index + 1 });
        return <div key={index} className="mt-4 min-w-0 border-t border-vx-line py-4">
          <label className="flex min-h-[44px] items-center gap-3 text-vx-label font-semibold [overflow-wrap:anywhere]"><input type="checkbox" className="h-4 w-4 shrink-0 accent-vx-accent" checked={row.checked} onChange={event => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, checked: event.target.checked } : item) })} /><span className="min-w-0">{t('programs.ai.selectChange', { index: index + 1, label })}</span></label>
          <div className="space-y-2 [overflow-wrap:anywhere] text-vx-label text-vx-ink-2">{description?.changes.map(change => <div key={change.field}><p className="font-semibold text-vx-ink">{change.field}</p><p>{t('programs.ai.before', { value: change.before })}</p><p>{t('programs.ai.after', { value: change.after })}</p></div>)}{description?.note && <p>{description.note}</p>}</div>
          {!workflow && <button type="button" className={button} aria-expanded={row.editing} onClick={() => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, editing: !item.editing } : item) })}>{row.editing ? t('programs.ai.closeProposalEditor') : t('programs.ai.editProposal')}</button>}
          {!workflow && row.editing && <label className="mt-2 block text-vx-label">{t('programs.ai.operationJson', { index: index + 1 })}<textarea rows={7} maxLength={64000} className={`${input} font-mono`} value={row.text} onChange={event => setReview({ ...review, rows: review.rows.map((item, i) => i === index ? { ...item, text: event.target.value } : item) })} /></label>}
        </div>;
      })}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={`${button} text-vx-accent`} disabled={stale || !!selectedError || !selectedCount} onClick={() => apply(false)}>{t('programs.ai.applySelected')}</button>
        <button type="button" className={`${button} text-vx-accent`} disabled={stale || !!editedError} onClick={() => apply(true)}>{t('programs.ai.applyAll')}</button>
        <button type="button" className={button} disabled={!selectedCount} onClick={() => reject(false)}>{t('programs.ai.rejectSelected')}</button>
        <button type="button" className={button} onClick={() => reject(true)}>{t('programs.ai.rejectAll')}</button>
      </div>
      </details>
    </div>;
  return <section ref={panelRef} id="inline-ai-copilot" aria-label={t('programs.ai.panelLabel')} aria-busy={workflow || pagePresentation ? undefined : busy}
    onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); if ((workflow || pagePresentation) && busy) { if (usePageWorkflow) cancelPageGeneration(); else cancel(); } else close(); } }}
    className={`min-w-0 rounded-vx-lg border border-vx-line bg-vx-surface p-4 text-vx-ink sm:p-5 ${pagePresentation ? 'workspace-page-copilot [overflow-wrap:anywhere]' : ''}`}>
    <div className="copilot-header flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {(workflow || pagePresentation) && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-vx-accent-soft text-vx-accent" aria-hidden="true"><Sparkles size={19} /></span>}
        <div><h2 className="text-base font-semibold">{workflow ? 'Build with AI' : t('programs.ai.conversationTitle')}</h2>
          {workflow && <p className="mt-0.5 text-xs text-vx-ink-2">An idea, a plan, a working draft.</p>}
        </div>
      </div>
      <button type="button" className={`${button} shrink-0 !p-2 text-vx-ink-2`} aria-label={t('programs.ai.close')} title={t('programs.ai.close')} onClick={close}><X size={17} aria-hidden="true" /></button>
    </div>
    {workflow ? <>
      <p role="status" className="mt-4 rounded-lg bg-vx-accent-soft px-3 py-2 text-xs font-medium text-vx-accent">
        {t('programs.ai.context', { name: displayContext })}
      </p>
      <ol aria-label="Program creation progress" className="my-5 grid grid-cols-4 gap-1 border-b border-vx-line pb-4 text-[11px] sm:text-xs">
        {['Understand', 'Plan', 'Build', 'Review'].map((label, index) => <li key={label} aria-current={index === phaseIndex ? 'step' : undefined}
          className={`flex items-center justify-center gap-1.5 ${index === phaseIndex ? 'font-semibold text-vx-accent' : index < phaseIndex ? 'text-vx-ink-2' : 'text-vx-ink-3'}`}>
          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${index <= phaseIndex ? 'bg-vx-accent-soft' : 'bg-vx-surface-2'}`}>
            {index < phaseIndex ? <Check size={11} aria-hidden="true" /> : index + 1}
          </span>{label}
        </li>)}
      </ol>
      <div role="log" aria-label="Conversation" aria-live="polite" className={`${review ? 'max-h-[16vh]' : 'max-h-[min(32vh,24rem)]'} space-y-4 overflow-y-auto overscroll-contain pr-1 text-sm leading-relaxed [overflow-wrap:anywhere]`}>
        {!messages.length && <div className="py-7 text-center">
          <h3 className="text-lg font-semibold">What would you like to build?</h3>
          <p className="mx-auto mt-2 max-w-sm text-sm text-vx-ink-2">Describe the inputs and the result you need. I’ll clarify the essentials and build a draft for you to review.</p>
        </div>}
        {messages.map((message, index) => <article key={index} data-chat-role={message.role}
          className={message.role === 'user' ? 'ml-8 rounded-2xl rounded-br-md bg-vx-accent-soft px-4 py-3' : 'mr-3 py-1'}>
          <p className="mb-1 text-[11px] font-semibold text-vx-ink-2">{message.role === 'user' ? 'You' : 'Vectra AI'}</p>
          {message.text.length > 480 ? <details><summary className="cursor-pointer text-sm">{message.role === 'user' ? 'Your program brief' : 'Full response'}<span className="mt-1 block text-xs text-vx-ink-2">{message.text.slice(0, 150)}…</span></summary><p className="mt-3 whitespace-pre-wrap">{message.text}</p></details>
            : <p className="whitespace-pre-wrap">{message.text}</p>}
        </article>)}
        {busy && <div role="status" className="rounded-xl border border-vx-accent/20 bg-vx-accent-soft p-4">
          <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2.5 font-medium text-vx-accent"><Loader2 size={18} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />{activityLabels[activity]}…</span><button type="button" className="rounded-lg px-2 py-2 text-xs text-vx-ink-2 hover:bg-vx-surface" aria-label="Stop AI processing" onClick={cancel}><Square size={13} fill="currentColor" aria-hidden="true" /></button></div>
          <p className="mt-1.5 text-xs text-vx-ink-2">{activity === 'repair' ? 'The first result did not pass validation. I’m correcting it before you review.' : 'You can stop at any time. Your conversation stays here.'}</p>
          <div aria-hidden="true" className="mt-3 space-y-2 motion-safe:animate-pulse"><div className="h-1.5 w-4/5 rounded bg-vx-accent/15" /><div className="h-1.5 w-3/5 rounded bg-vx-accent/10" /></div>
        </div>}
        <div ref={endRef} />
      </div>
      {plan && <div className="mt-4 rounded-xl border border-vx-line bg-vx-surface-2 px-4 py-3 text-sm">
        <details><summary className="flex cursor-pointer items-center justify-between gap-3 font-medium"><span>Build plan</span><span className="text-xs font-normal text-vx-ink-2">{plan.steps.length} steps · View details</span></summary>
          <p className="mt-3 text-vx-ink-2">{plan.summary}</p><ol className="mt-2 list-decimal space-y-1.5 pl-5">{plan.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
        </details>
        {plan.limitations.length > 0 && <details className="mt-2 border-t border-vx-line pt-2"><summary className="cursor-pointer text-xs font-semibold text-vx-ink">Partial draft · {plan.limitations.length} requirements need custom development</summary><ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-vx-ink-2">{plan.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul></details>}
      </div>}
      {reviewContent}
      {error && <div role="alert" className="mt-4 rounded-xl border border-vx-danger/30 bg-vx-surface-2 p-4 text-sm"><p className="font-medium text-vx-danger">{error}</p>{errorDetail && <details className="mt-2 text-xs text-vx-ink-2"><summary className="cursor-pointer">Error details</summary><p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{errorDetail}</p></details>}</div>}
      <div hidden={!!review && !refining} className="mt-5 rounded-2xl border border-vx-line-strong bg-vx-surface p-3 focus-within:border-vx-accent focus-within:ring-2 focus-within:ring-vx-accent/15">
        <label className="sr-only" htmlFor="program-ai-message">Message Vectra AI</label>
        <textarea id="program-ai-message" ref={promptRef} rows={3} maxLength={promptMaxLength} value={prompt} disabled={busy}
          onChange={event => setPrompt(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing && ready && prompt.trim()) { event.preventDefault(); void runConversation(); } }}
          className="w-full resize-y !rounded-none border-0 bg-transparent px-1 py-1 text-sm leading-relaxed text-vx-ink placeholder:text-vx-ink-3 focus:!outline-none focus-visible:!outline-none disabled:opacity-60"
          placeholder={task === 'selected' ? 'Describe what is wrong with this block or what should change…' : messages.length ? 'Add details, ask a question, or say “build it”…' : 'e.g. Import my Excel, clean the VIN column, and export the results…'} />
        {attachments.length > 0 && <ul className="mt-2 flex flex-wrap gap-2" aria-label="Attached files">{attachments.map(file => <li key={file.id} className="flex min-w-0 items-center gap-1.5 rounded-lg bg-vx-surface-2 px-2 py-1 text-xs"><FileText size={13} aria-hidden="true" /><span className="max-w-[150px] truncate">{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} disabled={busy} className="flex h-7 w-7 items-center justify-center" onClick={() => setAttachments(current => current.filter(item => item.id !== file.id))}><X size={13} /></button></li>)}</ul>}
        <div className="mt-2 flex items-center justify-between gap-2">
          <input ref={fileRef} type="file" multiple accept=".xlsx,.xls,.csv,.pdf" className="sr-only" aria-label="Attach Excel, CSV, or PDF files" onChange={event => void addFiles(event.currentTarget.files)} />
          <button type="button" className={`${button} gap-2 !px-2 !text-xs text-vx-ink-2`} disabled={busy || readingFiles || attachments.length >= 5} onClick={() => fileRef.current?.click()}>{readingFiles ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={16} />}<span>Attach files</span></button>
          {busy ? <button type="button" className={`${button} gap-2 !text-sm bg-vx-surface-2`} onClick={cancel}><Square size={13} fill="currentColor" />Stop</button>
            : <button type="button" className={`${button} gap-2 bg-vx-accent !text-sm !text-vx-accent-fg hover:brightness-95`} disabled={!ready || (!prompt.trim() && !canBuild) || (task === 'selected' && !selected)} onClick={() => void runConversation(!prompt.trim() && error ? lastWorkflowAction.current : !!canBuild)}>
              {canBuild ? <Sparkles size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}{canBuild ? error ? 'Retry' : stale ? 'Rebuild draft' : 'Build program' : 'Send'}
            </button>}
        </div>
        {fileError && <p role="alert" className="mt-2 text-xs text-vx-danger">{fileError}</p>}
        {readingFiles && <p role="status" className="mt-2 text-xs text-vx-ink-2">Reading files locally…</p>}
      </div>
      <details className="mt-3 text-xs text-vx-ink-2"><summary className="cursor-pointer py-1">Context & privacy</summary><div className="space-y-2 py-2">
        <label className="flex items-center gap-2">Scope<select aria-label="AI editing scope" value={task} disabled={busy} className="rounded border border-vx-line bg-vx-surface p-2 text-xs" onChange={event => { setTask(event.target.value as AiTask); setActivity('understand'); setPlan(null); setReview(null); setStatus(''); setError(null); }}>{tasks.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <p>Only your brief, current program configuration and extracted file excerpts are sent to your workspace AI. Long conversations are condensed into the plan; attachments provide up to 6,000 text characters.</p><p>Generated drafts require your review. Save the draft in the program builder to keep applied changes.</p>
      </div></details>
    </> : <>
      {pagePresentation && <div className="copilot-intro"><span>PAGE ASSISTANT</span><h3>{task === 'create' ? 'What would you like on this page?' : 'What would you like to change?'}</h3></div>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="copilot-modes mt-4 flex max-w-full flex-wrap gap-2" role="group" aria-label={t('programs.ai.panelLabel')}>
          {tasks.map(([key, label]) => <button type="button" key={key} aria-pressed={task === key} disabled={busy} className={`${button} ${task === key ? 'bg-vx-accent-soft text-vx-accent' : ''}`} onClick={() => changeTask(key)}>{label}</button>)}
        </div>
        {usePageWorkflow && (messages.length > 0 || review) && <button type="button" className={`${button} mt-4 !text-vx-label text-vx-ink-2`} disabled={busy} onClick={newPageConversation}>New conversation</button>}
      </div>
      <div className="copilot-scope"><p className="mt-3 text-vx-label text-vx-ink-2">{t('programs.ai.context', { name: displayContext })}</p>{contextLabel && <p className="mt-2 text-vx-label text-vx-ink-2">{contextLabel}</p>}</div>
      {usePageWorkflow && (messages.length > 0 || busy) && <div role="log" aria-label="Conversation" aria-live="polite"
        className={`mt-4 min-w-0 ${review ? 'max-h-[24vh]' : 'max-h-[min(36vh,24rem)]'} space-y-3 overflow-y-auto overscroll-contain rounded-vx-lg border border-vx-line bg-vx-surface-2 p-3 text-vx-body [overflow-wrap:anywhere]`}>
        {messages.map((message, index) => <article key={index} data-chat-role={message.role}
          className={message.role === 'user'
            ? 'ml-6 min-w-0 rounded-vx-md border border-vx-line bg-vx-accent-soft px-3.5 py-2.5 text-vx-ink sm:ml-10'
            : 'mr-2 min-w-0 rounded-vx-md border border-vx-line bg-vx-surface px-3.5 py-2.5 text-vx-ink sm:mr-6'}>
          <p className="mb-1 text-[11px] font-semibold text-vx-ink-2">{message.role === 'user' ? 'You' : 'Vectra AI'}</p>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>
        </article>)}
        {busy && <div role="status" className="min-w-0 rounded-vx-md border border-vx-line bg-vx-surface p-3">
          <div className="flex flex-wrap items-center gap-2 text-vx-label font-semibold text-vx-accent">
            <Loader2 size={16} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <span className="min-w-0">{pageActivityLabels[pageActivity]}</span>
          </div>
          <p className="mt-1 text-vx-label text-vx-ink-2">
            {pageActivity === 'repair'
              ? 'The first draft had a validation issue. Fixing it before you review. Nothing has been applied yet.'
              : 'Nothing has been applied yet.'}
          </p>
        </div>}
        <div ref={pageChatEndRef} />
      </div>}
      {usePageWorkflow && !busy && pageLimitations.length > 0 && <details className="mt-3 min-w-0 rounded-vx-md border border-vx-line bg-vx-surface-2 px-3 py-1 text-vx-label text-vx-ink-2">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
          {pageLimitations.length === 1 ? '1 limitation noted' : `${pageLimitations.length} limitations noted`}
        </summary>
        <ul className="mt-1 list-disc space-y-1 pb-2.5 pl-5 [overflow-wrap:anywhere]">
          {pageLimitations.map((item, index) => <li key={index}>{item}</li>)}
        </ul>
      </details>}
      <label className="copilot-composer mt-4 block text-vx-body font-semibold"><span>{usePageWorkflow && messages.length > 0 ? 'Follow-up message' : t('programs.ai.promptLabel')}</span><textarea ref={promptRef} rows={usePageWorkflow && messages.length > 0 ? 3 : 4} maxLength={promptMaxLength} value={prompt} readOnly={usePageWorkflow && busy} aria-readonly={usePageWorkflow && busy ? true : undefined} onChange={event => changePrompt(event.target.value)}
        onKeyDown={event => { if (pagePresentation && event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing && !(usePageWorkflow && busy)) { event.preventDefault(); void generate(); } }}
        className={`${input}${usePageWorkflow && busy ? ' opacity-70' : ''}`} placeholder={usePageWorkflow && review ? 'Ask to adjust, add, move, or remove changes in this proposal…' : usePageWorkflow && messages.length > 0 ? 'Answer or refine your request…' : t('programs.ai.promptPlaceholder')} /></label>
      {pagePresentation && <p className="mt-2 text-vx-label text-vx-ink-2">{usePageWorkflow ? 'Ctrl/⌘ + Enter sends your request. Nothing is applied until you approve.' : 'Ctrl/⌘ + Enter generates a proposal. Review it before accepting.'}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" aria-label={stale ? t('programs.ai.generateNew') : usePageWorkflow && (messages.length > 0 || review) ? 'Send follow-up' : t('programs.ai.generate')} className={`${button} gap-2 bg-vx-accent !text-vx-accent-fg`} disabled={busy || !ready || !prompt.trim() || (task === 'selected' && !selected)} onClick={() => void generate()}>{busy ? <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : usePageWorkflow && (messages.length > 0 || review) ? <Send size={15} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />} {stale ? t('programs.ai.generateNew') : usePageWorkflow && (messages.length > 0 || review) ? 'Send follow-up' : t('programs.ai.generate')}</button>
        {busy && <button type="button" className={`${button} border border-vx-line bg-vx-surface`} onClick={usePageWorkflow ? cancelPageGeneration : cancel}>{t('programs.ai.cancelGeneration')}</button>}
      </div>
      {pagePresentation ? <details className="copilot-details mt-3 min-w-0 text-vx-label text-vx-ink-2">
        <summary className="min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">Context and supported content</summary>
        <p>{t('programs.ai.privacy')}</p><p>{t('programs.ai.sensitive')}</p>
      </details> : <><p className="mt-4 text-vx-label text-vx-ink-2">{t('programs.ai.privacy')}</p><p className="mt-2 text-vx-label text-vx-ink-2">{t('programs.ai.sensitive')}</p></>}
      {pagePresentation && !usePageWorkflow && busy && <p role="status" className="mt-2 text-vx-label text-vx-ink-2">Drafting page changes. Nothing has been applied.</p>}
      {error && <p role="alert" className="mt-4 rounded-vx-md border border-vx-line bg-vx-risk-r-bg px-3 py-2 text-vx-label font-medium text-vx-risk-r-fg">{error}</p>}
    </>}
    {capability.isLoading ? <p role="status" className="mt-3 text-xs text-vx-ink-2">{t('programs.ai.checking')}</p>
      : capability.error ? <div role="alert" className="mt-3 text-xs text-vx-danger"><p>{t('programs.ai.checkFailed')}</p><button type="button" className={button} onClick={() => void capability.refetch()}>{t('programs.ai.retryAvailability')}</button></div>
        : !configured ? <p className="mt-3 text-xs text-vx-ink-2">{t('programs.ai.unavailable')}</p> : null}
    {!busy && status && (!workflow || !review) && <p role="status" aria-live="polite" className="mt-3 text-xs text-vx-ink-2">{status}</p>}
    {!workflow && reviewContent}
  </section>;
}
