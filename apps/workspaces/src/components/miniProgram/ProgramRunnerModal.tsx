'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Play, CheckCircle2, AlertCircle, Clock, ShieldAlert, Terminal, X } from 'lucide-react';
import { type MiniProgramConfig, type Block, type Row } from '@/lib/miniProgram/blocks';
import { evaluate, emptyRuntimeState, type RuntimeState } from '@/lib/miniProgram/runtime';
import { projectsApi, type ProgramRun } from '@/lib/api/projects.api';
import { ApprovalGateModal } from './ApprovalGateModal';
import { RunErrorDiagnosticsModal } from './RunErrorDiagnosticsModal';

export interface ProgramRunnerModalProps {
  isOpen: boolean;
  projectId: string;
  programId: string;
  config: MiniProgramConfig;
  onClose: () => void;
  onComplete: (result: { runId: string; outputRows: Row[] }) => void;
}

export function ProgramRunnerModal({
  isOpen,
  projectId,
  programId,
  config,
  onClose,
  onComplete,
}: ProgramRunnerModalProps) {
  const [runRecord, setRunRecord] = useState<ProgramRun | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);
  const [status, setStatus] = useState<'idle' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled'>('idle');
  const [logs, setLogs] = useState<string[]>([]);
  const [runtimeState, setRuntimeState] = useState<RuntimeState>(emptyRuntimeState());
  const [startTime, setStartTime] = useState<number | null>(null);

  // Modal Dialog states
  const [showApprovalModal, setShowApprovalModal] = useState<boolean>(false);
  const [pendingApprovalBlock, setPendingApprovalBlock] = useState<{ blockName: string; reason: string; payload: Record<string, unknown> } | null>(null);

  const [showErrorModal, setShowErrorModal] = useState<boolean>(false);
  const [activeError, setActiveError] = useState<{ message: string; stack?: string; stepIndex: number; blockName: string } | null>(null);

  // Initialize Program Run on Modal Open
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    const initRun = async () => {
      try {
        setStatus('running');
        setLogs(['[System] Initializing program execution engine...']);
        setStartTime(Date.now());
        setActiveStepIndex(0);

        const run = await projectsApi.createProgramRun(projectId, {
          program_id: programId,
          status: 'running',
          input_data: { blockCount: config.blocks.length },
        });

        if (mounted) {
          setRunRecord(run);
          setLogs((l) => [...l, `[Run #${run.id.slice(0, 8)}] Execution created. Status: RUNNING`]);
        }
      } catch (err: unknown) {
        if (mounted) {
          setStatus('failed');
          const msg = err instanceof Error ? err.message : 'Failed to create run';
          setLogs((l) => [...l, `[Error] Run creation failed: ${msg}`]);
        }
      }
    };

    initRun();

    return () => {
      mounted = false;
    };
  }, [isOpen, projectId, programId, config]);

  // Execute Step by Step
  const stepCount = config.blocks.length;

  const executeCurrentStep = useCallback(async () => {
    if (status !== 'running' || activeStepIndex >= stepCount) return;

    const currentBlock: Block = config.blocks[activeStepIndex];
    const blockTitle = (currentBlock as unknown as { title?: string }).title || currentBlock.kind;

    setLogs((l) => [...l, `[Step ${activeStepIndex + 1}/${stepCount}] Evaluating ${blockTitle}...`]);

    // Check for Human Approval Requirement
    const requiresApproval = (currentBlock as unknown as { requiresHumanApproval?: boolean }).requiresHumanApproval;
    const approvalReason = (currentBlock as unknown as { approvalReason?: string }).approvalReason;

    if (requiresApproval) {
      setStatus('awaiting_approval');
      setPendingApprovalBlock({
        blockName: blockTitle,
        reason: approvalReason || 'This step alters external system state and requires manual consent.',
        payload: { blockId: currentBlock.id, kind: currentBlock.kind },
      });
      setShowApprovalModal(true);
      if (runRecord) {
        projectsApi.updateProgramRun(projectId, runRecord.id, { status: 'awaiting_approval' }).catch(() => {});
      }
      return;
    }

    // Evaluate step using pure engine
    try {
      const evalResult = evaluate(config.blocks.slice(0, activeStepIndex + 1), runtimeState);
      const currentOutputs = evalResult.outputOf[currentBlock.id] || [];

      setLogs((l) => [
        ...l,
        `[Step ${activeStepIndex + 1}] Completed. Dataset output rows: ${currentOutputs.length}`,
      ]);

      if (activeStepIndex + 1 < stepCount) {
        setActiveStepIndex((idx) => idx + 1);
      } else {
        // Run Completed
        const duration = startTime ? Date.now() - startTime : 0;
        setStatus('completed');
        setLogs((l) => [
          ...l,
          `[System] All ${stepCount} steps executed successfully in ${duration}ms.`,
        ]);

        if (runRecord) {
          await projectsApi.updateProgramRun(projectId, runRecord.id, {
            status: 'completed',
            output_data: { finalRowsCount: evalResult.final.length },
            completed_at: new Date().toISOString(),
          });

          await projectsApi.createProjectMetric(projectId, {
            name: 'program_execution_success',
            value: { durationMs: duration, finalRowsCount: evalResult.final.length },
            program_run_id: runRecord.id,
          });

          onComplete({ runId: runRecord.id, outputRows: evalResult.final });
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Evaluation error occurred';
      const stack = err instanceof Error ? err.stack : undefined;
      setStatus('failed');
      setActiveError({ message: msg, stack, stepIndex: activeStepIndex, blockName: blockTitle });
      setShowErrorModal(true);

      if (runRecord) {
        projectsApi.updateProgramRun(projectId, runRecord.id, {
          status: 'failed',
          error_details: { message: msg, stepIndex: activeStepIndex, blockName: blockTitle },
        }).catch(() => {});
      }
    }
  }, [status, activeStepIndex, stepCount, config.blocks, runtimeState, runRecord, projectId, startTime, onComplete]);

  useEffect(() => {
    if (status === 'running' && isOpen) {
      const timer = setTimeout(() => {
        executeCurrentStep();
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [status, activeStepIndex, isOpen, executeCurrentStep]);

  // Approval Handlers
  const handleApprove = () => {
    setShowApprovalModal(false);
    setStatus('running');
    setLogs((l) => [...l, `[Approval] Step #${activeStepIndex + 1} approved by user. Resuming...`]);
    if (runRecord) {
      projectsApi.updateProgramRun(projectId, runRecord.id, { status: 'running' }).catch(() => {});
    }
    setActiveStepIndex((idx) => idx + 1);
  };

  const handleReject = () => {
    setShowApprovalModal(false);
    setStatus('cancelled');
    setLogs((l) => [...l, `[Approval] Step #${activeStepIndex + 1} rejected by user. Run cancelled.`]);
    if (runRecord) {
      projectsApi.updateProgramRun(projectId, runRecord.id, { status: 'cancelled' }).catch(() => {});
    }
  };

  // Error Recovery Handlers
  const handleRetryStep = () => {
    setShowErrorModal(false);
    setStatus('running');
    setLogs((l) => [...l, `[Retry] Retrying step #${activeStepIndex + 1}...`]);
  };

  if (!isOpen) return null;

  const progressPercent = Math.round(((activeStepIndex + (status === 'completed' ? 1 : 0)) / Math.max(stepCount, 1)) * 100);

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
        <div className="w-full max-w-3xl rounded-xl border border-slate-800 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                <Play className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-white">Mini Program Runner</h3>
                <p className="text-xs text-slate-400 font-mono">Run #{runRecord?.id ? runRecord.id.slice(0, 8) : '...'}</p>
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

          {/* Progress Bar & Status Header */}
          <div className="px-6 py-4 bg-slate-900/50 border-b border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300 flex items-center gap-2">
                {status === 'running' && <Clock className="w-4 h-4 text-blue-400 animate-spin" />}
                {status === 'awaiting_approval' && <ShieldAlert className="w-4 h-4 text-amber-400" />}
                {status === 'completed' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                {status === 'failed' && <AlertCircle className="w-4 h-4 text-rose-400" />}
                Status: <span className="uppercase tracking-wider font-semibold text-white">{status}</span>
              </span>
              <span className="font-mono text-slate-400">{progressPercent}% ({activeStepIndex}/{stepCount} steps)</span>
            </div>
            <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
              <div
                className={`h-full transition-all duration-300 ${
                  status === 'completed'
                    ? 'bg-emerald-500'
                    : status === 'failed'
                    ? 'bg-rose-500'
                    : status === 'awaiting_approval'
                    ? 'bg-amber-500'
                    : 'bg-blue-500'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Execution Checklist */}
          <div className="px-6 py-4 flex-1 overflow-y-auto space-y-2 border-b border-slate-800">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Block Execution Sequence</div>
            {config.blocks.map((block, idx) => {
              const isCurrent = idx === activeStepIndex && status === 'running';
              const isPast = idx < activeStepIndex || status === 'completed';
              const title = (block as unknown as { title?: string }).title || block.kind;

              return (
                <div
                  key={block.id}
                  className={`flex items-center justify-between p-3 rounded-lg border text-sm transition-all ${
                    isCurrent
                      ? 'bg-blue-950/30 border-blue-500/50 text-white'
                      : isPast
                      ? 'bg-slate-950/40 border-slate-800 text-slate-300'
                      : 'bg-slate-950/20 border-slate-900 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-slate-500 w-6">#{idx + 1}</span>
                    <span className="font-medium">{title}</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">{block.kind}</span>
                  </div>
                  <div>
                    {isPast && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                    {isCurrent && <Clock className="w-4 h-4 text-blue-400 animate-spin" />}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Real-time Terminal Log */}
          <div className="px-6 py-3 bg-slate-950 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" />
              Live Audit Trail
            </div>
            <div className="p-3 rounded-lg bg-black border border-slate-800 font-mono text-xs text-slate-300 space-y-1 max-h-32 overflow-y-auto">
              {logs.map((log, i) => (
                <div key={i} className="leading-relaxed">{log}</div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Human Approval Modal */}
      {pendingApprovalBlock && (
        <ApprovalGateModal
          isOpen={showApprovalModal}
          blockName={pendingApprovalBlock.blockName}
          approvalReason={pendingApprovalBlock.reason}
          actionPayload={pendingApprovalBlock.payload}
          onApprove={handleApprove}
          onReject={handleReject}
        />
      )}

      {/* Error Diagnostics Modal */}
      {activeError && (
        <RunErrorDiagnosticsModal
          isOpen={showErrorModal}
          blockName={activeError.blockName}
          stepIndex={activeError.stepIndex}
          errorMessage={activeError.message}
          errorStack={activeError.stack}
          onRetryStep={handleRetryStep}
          onAdjustVars={() => setShowErrorModal(false)}
          onEditBlueprint={onClose}
          onClose={() => setShowErrorModal(false)}
        />
      )}
    </>
  );
}
