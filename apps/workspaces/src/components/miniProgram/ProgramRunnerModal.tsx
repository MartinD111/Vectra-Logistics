'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Play, X, Loader2 } from 'lucide-react';
import { type MiniProgramConfig, type Block, type Row } from '@/lib/miniProgram/blocks';
import { RuntimeProvider, useRuntime } from '@/lib/miniProgram/runtime';
import { evaluateAsync, ProgramEvaluationError } from '@/lib/miniProgram/evaluate';
import { getPlugin, hydrateInstalledPlugins } from '@/lib/miniProgram/plugins/registry';
import { projectsApi, type ProgramRun } from '@/lib/api/projects.api';
import { ApprovalGateModal } from './ApprovalGateModal';
import { BlockView } from './BlockView';

export interface ProgramRunnerModalProps {
  isOpen: boolean;
  projectId: string;
  programId: string;
  config: MiniProgramConfig;
  onClose: () => void;
  onComplete: (result: { runId: string; outputRows: Row[] }) => void;
}

type RunStatus = 'idle' | 'running' | 'awaiting_approval' | 'saving' | 'completed' | 'failed' | 'cancelled';
const blockTitle = (block: Block): string => ('title' in block && block.title) || block.kind;

export function ProgramRunnerModal(props: ProgramRunnerModalProps) {
  if (!props.isOpen) return null;
  return <RuntimeProvider config={props.config} preview={false}><Runner {...props} /></RuntimeProvider>;
}

function Runner({ projectId, programId, config, onClose, onComplete }: ProgramRunnerModalProps) {
  const runtime = useRuntime();
  const [runRecord, setRunRecord] = useState<ProgramRun | null>(null);
  const [status, setStatus] = useState<RunStatus>('idle');
  const [completedSteps, setCompletedSteps] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [approval, setApproval] = useState<Block | null>(null);
  const active = useRef<AbortController | null>(null);
  const approvalAnswer = useRef<((accepted: boolean) => void) | null>(null);
  const mounted = useRef(true);
  const finalizing = useRef(false);
  const running = status === 'running' || status === 'awaiting_approval' || status === 'saving';
  const inputs = config.blocks.filter((block) => ['file-input', 'paste-input', 'form', 'dropdown', 'records'].includes(block.kind));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (!finalizing.current) active.current?.abort();
      approvalAnswer.current?.(false);
    };
  }, []);

  const log = (message: string) => { if (mounted.current) setLogs((previous) => [...previous, message]); };

  async function start() {
    if (active.current) return;
    const missing = config.blocks.find((block) => (block.kind === 'file-input' || block.kind === 'paste-input') && !runtime.state.inputs[block.id]);
    if (missing) { setError(`Add data to "${'label' in missing ? missing.label : missing.kind}" before running.`); return; }
    const controller = new AbortController();
    active.current = controller;
    setError(null); setLogs([]); setRunRecord(null); setCompletedSteps(0); setStatus('running');
    const started = Date.now();
    let run: ProgramRun | null = null;
    let persisted = false;
    try {
      await hydrateInstalledPlugins();
      if (controller.signal.aborted) throw new DOMException('Execution cancelled', 'AbortError');
      run = await projectsApi.createProgramRun(projectId, {
        program_id: programId, status: 'running',
        input_data: { blockCount: config.blocks.length, inputRows: Object.fromEntries(Object.entries(runtime.state.inputs).map(([id, rows]) => [id, rows.length])) },
      });
      if (mounted.current) setRunRecord(run);
      log('Execution saved. Processing the supplied data…');
      const result = await evaluateAsync(config.blocks, runtime.state, {
        signal: controller.signal,
        getPlugin,
        beforeBlock: async (block, index) => {
          if (block.kind === 'plugin' && getPlugin(block.pluginId)?.logic.kind === 'action') {
            throw new Error('This plugin has an interactive action. Open the saved program to run its action button.');
          }
          const gate = block as Block & { requiresHumanApproval?: boolean };
          if (gate.requiresHumanApproval) {
            await projectsApi.updateProgramRun(projectId, run!.id, { status: 'awaiting_approval' });
            if (controller.signal.aborted) throw new DOMException('Execution cancelled', 'AbortError');
            if (mounted.current) { setStatus('awaiting_approval'); setApproval(block); }
            const accepted = await new Promise<boolean>((resolve) => { approvalAnswer.current = resolve; });
            approvalAnswer.current = null;
            if (mounted.current) setApproval(null);
            if (!accepted || controller.signal.aborted) { controller.abort(); throw new DOMException('Execution cancelled', 'AbortError'); }
            await projectsApi.updateProgramRun(projectId, run!.id, { status: 'running' });
            if (mounted.current) setStatus('running');
          }
          log(`Step ${index + 1}: ${blockTitle(block)}`);
        },
        afterBlock: (_block, index, rows) => {
          if (mounted.current) setCompletedSteps(index + 1);
          log(`Step ${index + 1} completed: ${rows.length} rows`);
        },
      });
      if (controller.signal.aborted) throw new DOMException('Execution cancelled', 'AbortError');
      finalizing.current = true;
      if (mounted.current) setStatus('saving');
      await projectsApi.updateProgramRun(projectId, run.id, {
        status: 'completed',
        output_data: { finalRowsCount: result.final.length, rows: result.final.slice(0, 1000), previewTruncated: result.final.length > 1000 },
        completed_at: new Date().toISOString(),
      });
      persisted = true;
      if (mounted.current) setStatus('completed');
      try {
        await projectsApi.createProjectMetric(projectId, { name: 'program_execution_success', value: { durationMs: Date.now() - started, finalRowsCount: result.final.length }, program_run_id: run.id });
      } catch {
        log('Results were saved, but the dashboard metric could not be updated.');
      }
      if (mounted.current) onComplete({ runId: run.id, outputRows: result.final });
    } catch (failure) {
      if (persisted) return;
      const cancelled = controller.signal.aborted;
      const message = failure instanceof Error ? failure.message : 'Execution failed';
      if (mounted.current) {
        setStatus(cancelled ? 'cancelled' : 'failed');
        setError(cancelled ? null : message);
        setApproval(null);
      }
      log(cancelled ? 'Execution cancelled.' : `Execution stopped: ${message}`);
      if (run) {
        try {
          await projectsApi.updateProgramRun(projectId, run.id, {
            status: cancelled ? 'cancelled' : 'failed',
            error_details: cancelled ? null : { message, stepIndex: failure instanceof ProgramEvaluationError ? failure.stepIndex : null },
            completed_at: new Date().toISOString(),
          });
        } catch { log('The final execution status could not be saved. Check your connection.'); }
      }
    } finally {
      active.current = null;
      finalizing.current = false;
    }
  }

  function cancel() {
    if (finalizing.current) return;
    active.current?.abort();
    approvalAnswer.current?.(false);
    onClose();
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="program-run-title" className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white dark:bg-slate-900 shadow-xl">
          <div className="flex items-center justify-between border-b border-gray-200 dark:border-slate-700 p-5">
            <div><h2 id="program-run-title" className="text-lg font-bold">Run {config.meta.title}</h2><p className="text-xs text-gray-500">{runRecord ? `Run #${runRecord.id.slice(0, 8)}` : 'Supply inputs, then run the program.'}</p></div>
            <button type="button" onClick={cancel} disabled={status === 'saving'} aria-label="Close execution" className="p-2 disabled:opacity-40"><X className="h-5 w-5" /></button>
          </div>
          <div className="overflow-y-auto p-5 space-y-4">
            {!running && inputs.map((block) => <BlockView key={block.id} block={block} />)}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="flex justify-between text-sm"><span className="capitalize">{status.replace('_', ' ')}</span><span>{completedSteps}/{config.blocks.length} steps</span></div>
            <progress value={completedSteps} max={Math.max(1, config.blocks.length)} className="w-full" />
            {logs.length > 0 && <div aria-live="polite" className="max-h-60 overflow-auto rounded-xl bg-gray-50 dark:bg-slate-950 p-3 text-xs space-y-1">{logs.map((entry, index) => <p key={index}>{entry}</p>)}</div>}
          </div>
          <div className="flex justify-end gap-2 border-t border-gray-200 dark:border-slate-700 p-5">
            <button onClick={cancel} disabled={status === 'saving'} className="rounded-xl border px-4 py-2 text-sm disabled:opacity-40">{running ? 'Cancel run' : 'Close'}</button>
            <button onClick={() => void start()} disabled={running || config.blocks.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{status === 'failed' ? 'Run again' : 'Run program'}</button>
          </div>
        </div>
      </div>
      {approval && <ApprovalGateModal isOpen blockName={blockTitle(approval)} approvalReason={(approval as Block & { approvalReason?: string }).approvalReason ?? 'Review this step before continuing.'} actionPayload={{ blockId: approval.id, kind: approval.kind }} onApprove={() => approvalAnswer.current?.(true)} onReject={() => approvalAnswer.current?.(false)} />}
    </>
  );
}
