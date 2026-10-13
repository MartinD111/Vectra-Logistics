'use client';

import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, AlertTriangle, ShieldAlert, FileText, ChevronDown, ChevronRight, Zap } from 'lucide-react';
import type { ProjectPlan, PlanPhase, PlanStep } from '@/lib/api/records.api';
import { BlueprintPreviewCard } from './BlueprintPreviewCard';

import { ProgramRunnerModal } from '../miniProgram/ProgramRunnerModal';
import { ProgramResultViewer } from '../miniProgram/ProgramResultViewer';
import { isMiniProgramConfig, type Row } from '@/lib/miniProgram/blocks';
import { projectsApi } from '@/lib/api/projects.api';

export interface PlanReviewWizardProps {
  plan: ProjectPlan;
  onApprove: (approvedPlan: ProjectPlan) => void;
  onCancel?: () => void;
}

export function PlanReviewWizard({ plan: initialPlan, onApprove, onCancel }: PlanReviewWizardProps) {
  const queryClient = useQueryClient();
  const [currentPlan, setCurrentPlan] = useState<ProjectPlan>(initialPlan);
  const [isApproved, setIsApproved] = useState<boolean>(initialPlan.status === 'approved');
  const [isRunnerOpen, setIsRunnerOpen] = useState<boolean>(false);
  const [executedResult, setExecutedResult] = useState<{ runId: string; outputRows: Row[] } | null>(null);
  const [programId, setProgramId] = useState<string | null>(null);
  const [isPreparingRun, setIsPreparingRun] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const preparing = useRef(false);

  const launch = async () => {
    if (preparing.current) return;
    preparing.current = true;
    setIsPreparingRun(true);
    setLaunchError(null);
    try {
      if (!isMiniProgramConfig(currentPlan.blueprint)) throw new Error('The generated blueprint is not a valid mini program. Regenerate the plan before running it.');
      const data = { name: currentPlan.title.slice(0, 120), config: currentPlan.blueprint as unknown as Record<string, unknown> };
      const program = programId
        ? await projectsApi.updateProgram(programId, data)
        : await projectsApi.createProgram({ ...data, project_id: currentPlan.projectId, type: 'transform' });
      setProgramId(program.id);
      void queryClient.invalidateQueries({ queryKey: ['navigation-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['programs'] });
      void queryClient.invalidateQueries({ queryKey: ['program', program.id] });
      setIsRunnerOpen(true);
    } catch (error) {
      setLaunchError(error instanceof Error ? error.message : 'Could not save the program before execution');
    } finally {
      preparing.current = false;
      setIsPreparingRun(false);
    }
  };

  const [expandedPhases, setExpandedPhases] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    initialPlan.phases.forEach((p, idx) => {
      initial[p.id || `phase-${idx}`] = true;
    });
    return initial;
  });

  const togglePhase = (phaseId: string) => {
    setExpandedPhases((prev) => ({ ...prev, [phaseId]: !prev[phaseId] }));
  };

  const toggleHumanApproval = (phaseIndex: number, stepIndex: number) => {
    const updatedPhases = [...currentPlan.phases];
    const targetStep = { ...updatedPhases[phaseIndex].steps[stepIndex] };
    targetStep.requiresHumanApproval = !targetStep.requiresHumanApproval;
    if (targetStep.requiresHumanApproval && !targetStep.approvalReason) {
      targetStep.approvalReason = 'User flagged for human approval';
    }
    updatedPhases[phaseIndex].steps[stepIndex] = targetStep;

    const hasHumanApproval = updatedPhases.some((ph) => ph.steps.some((st) => st.requiresHumanApproval));

    setCurrentPlan({
      ...currentPlan,
      phases: updatedPhases,
      humanApprovalRequired: hasHumanApproval,
    });
  };

  const handleApprove = () => {
    const approved = { ...currentPlan, status: 'approved' as const };
    setCurrentPlan(approved);
    setIsApproved(true);
    onApprove(approved);
  };

  const handleRunComplete = (result: { runId: string; outputRows: Row[] }) => {
    setIsRunnerOpen(false);
    setExecutedResult(result);
  };

  const totalSteps = currentPlan.phases.reduce((acc, p) => acc + p.steps.length, 0);
  const flaggedStepsCount = currentPlan.phases.reduce(
    (acc, p) => acc + p.steps.filter((s) => s.requiresHumanApproval).length,
    0
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6 py-4">
      {/* Plan Header */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-xs space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-purple-600 bg-purple-50 px-2.5 py-0.5 rounded-md border border-purple-100">
                GSD Plan & Blueprint
              </span>
              {currentPlan.humanApprovalRequired ? (
                <span className="flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-md">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Human Approval Required ({flaggedStepsCount})
                </span>
              ) : (
                <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Fully Automated Flow
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mt-2">{currentPlan.title}</h2>
            {currentPlan.description && <p className="text-sm text-gray-600 mt-1">{currentPlan.description}</p>}
          </div>

          <div className="text-right text-xs text-gray-500">
            <div>{currentPlan.phases.length} Phases • {totalSteps} Steps</div>
          </div>
        </div>
      </div>

      {/* Execution Launch Banner (When Approved) */}
      {isApproved && (
        <div className="bg-gradient-to-r from-emerald-900 to-slate-900 text-white rounded-xl p-6 shadow-lg border border-emerald-500/30 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
              <CheckCircle2 className="w-4 h-4" /> Blueprint Locked & Approved
            </div>
            <h4 className="text-lg font-bold text-white mt-1">Ready for Runtime Execution</h4>
            <p className="text-xs text-slate-300 mt-0.5">Execute step-by-step with real-time audit logging and approval gates.</p>
          </div>
          <button
            type="button"
            onClick={() => void launch()}
            disabled={isPreparingRun}
            className="flex items-center gap-2 px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm rounded-lg shadow-lg shadow-emerald-950/50 transition-colors"
          >
            🚀 Launch Mini Program Execution
          </button>
        </div>
      )}

      {/* Execution Phases & Steps */}
      {launchError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{launchError}</p>}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
          <FileText className="w-5 h-5 text-purple-600" /> Plan Phases & Verification Checkpoints
        </h3>

        {currentPlan.phases.map((phase, pIdx) => {
          const phaseId = phase.id || `phase-${pIdx}`;
          const isExpanded = expandedPhases[phaseId] !== false;

          return (
            <div key={phaseId} className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
              <div
                onClick={() => togglePhase(phaseId)}
                className="flex items-center justify-between p-4 bg-gray-50/60 hover:bg-gray-100/60 cursor-pointer border-b border-gray-200"
              >
                <div className="flex items-center gap-3">
                  {isExpanded ? <ChevronDown className="w-4 h-4 text-gray-500" /> : <ChevronRight className="w-4 h-4 text-gray-500" />}
                  <div>
                    <h4 className="font-semibold text-gray-900 text-sm">{phase.title}</h4>
                    {phase.description && <p className="text-xs text-gray-500">{phase.description}</p>}
                  </div>
                </div>
                <span className="text-xs text-gray-400 font-medium">{phase.steps.length} steps</span>
              </div>

              {isExpanded && (
                <div className="p-4 space-y-4 divide-y divide-gray-100">
                  {phase.steps.map((step, sIdx) => (
                    <div key={step.id || `step-${sIdx}`} className={sIdx > 0 ? 'pt-4 space-y-3' : 'space-y-3'}>
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-gray-400">Step {pIdx + 1}.{sIdx + 1}</span>
                            <h5 className="font-medium text-gray-900 text-sm">{step.name}</h5>
                            {step.requiresHumanApproval && (
                              <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
                                <ShieldAlert className="w-3 h-3 text-amber-600" /> Human Approval
                              </span>
                            )}
                          </div>
                          {step.description && <p className="text-xs text-gray-600 mt-1">{step.description}</p>}
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleHumanApproval(pIdx, sIdx)}
                          className={`text-xs px-2.5 py-1 rounded-md border font-medium transition-colors ${
                            step.requiresHumanApproval
                              ? 'bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100'
                              : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          {step.requiresHumanApproval ? 'Approval Required' : 'Auto-Execute'}
                        </button>
                      </div>

                      {step.requiresHumanApproval && step.approvalReason && (
                        <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-2.5 text-xs text-amber-800 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span><strong>Reason:</strong> {step.approvalReason}</span>
                        </div>
                      )}

                      {/* Contracts & Checkpoints Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-gray-50/80 rounded-lg p-3 text-xs border border-gray-100">
                        <div>
                          <span className="font-semibold text-gray-500 uppercase tracking-wider text-[10px]">Input Contract</span>
                          <p className="text-gray-800 font-mono mt-0.5">{step.inputContract}</p>
                        </div>
                        <div>
                          <span className="font-semibold text-gray-500 uppercase tracking-wider text-[10px]">Output Contract</span>
                          <p className="text-gray-800 font-mono mt-0.5">{step.outputContract}</p>
                        </div>
                        <div>
                          <span className="font-semibold text-gray-500 uppercase tracking-wider text-[10px]">Verification Checkpoint</span>
                          <p className="text-emerald-800 font-medium mt-0.5">{step.verificationCheckpoint}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Program Blueprint Section */}
      <div className="space-y-3 pt-2">
        <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
          <Zap className="w-5 h-5 text-purple-600" /> Program Blueprint
        </h3>
        <BlueprintPreviewCard blueprint={currentPlan.blueprint} />
      </div>

      {/* Action Footer */}
      <div className="flex items-center justify-between pt-4 border-t border-gray-200">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Back to Context
          </button>
        ) : <div />}

        {!isApproved ? (
          <button
            type="button"
            onClick={handleApprove}
            className="flex items-center gap-2 px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-medium text-sm rounded-lg shadow-sm transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" /> Approve Plan & Blueprint
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void launch()}
            disabled={isPreparingRun}
            className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm rounded-lg shadow-sm transition-colors"
          >
            🚀 Launch Mini Program Execution
          </button>
        )}
      </div>

      {/* Runner Modal */}
      {programId && <ProgramRunnerModal
        isOpen={isRunnerOpen}
        projectId={currentPlan.projectId}
        programId={programId}
        config={currentPlan.blueprint}
        onClose={() => setIsRunnerOpen(false)}
        onComplete={handleRunComplete}
      />}

      {/* Output Materialization Viewer */}
      {executedResult && (
        <ProgramResultViewer
          runId={executedResult.runId}
          projectId={currentPlan.projectId}
          rows={executedResult.outputRows}
          onClose={() => setExecutedResult(null)}
        />
      )}
    </div>
  );
}
