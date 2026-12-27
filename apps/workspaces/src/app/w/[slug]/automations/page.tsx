'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  Blocks,
  CheckCircle2,
  Clock,
  FolderOpen,
  Loader2,
  Play,
  Plus,
  Zap,
} from 'lucide-react';
import { useT, VxBadge, VxButton, VxCard, VxEmptyState } from '@vectra/ui';
import { Workflow, WorkflowRunDetail, workflowsApi } from '@/lib/api/workflows.api';
import { ProgramRunPanel } from '@/components/automations/ProgramRunPanel';
import { useAuth } from '@/context/AuthContext';

function makeRunKey(workflowId: string): string {
  return `manual-${workflowId}-${Date.now()}`;
}

export default function AutomationsPage() {
  const { user } = useAuth();
  const { slug } = useParams<{ slug: string }>();
  return <AutomationsDashboard key={`${slug}:${user?.company_id}:${user?.id}`} base={`/w/${encodeURIComponent(slug)}`} />;
}

function AutomationsDashboard({ base }: { base: string }) {
  const { t, formatDate: formatLocalizedDate } = useT();
  const tRef = useRef(t);
  tRef.current = t;
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [latestRun, setLatestRun] = useState<WorkflowRunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [programWorkflowId, setProgramWorkflowId] = useState<string | null>(null);
  const programWorkflow = workflows.find(item => item.id === programWorkflowId);

  const activeCount = useMemo(() => workflows.filter((workflow) => workflow.status === 'active').length, [workflows]);
  const successfulCount = useMemo(
    () => workflows.filter((workflow) => workflow.last_run_status === 'succeeded').length,
    [workflows],
  );

  const formatTimestamp = (value?: string | null): string => {
    if (!value) return t('automations.run.never');
    return formatLocalizedDate(new Date(value), { dateStyle: 'medium', timeStyle: 'short' });
  };

  const formatWorkflowStatus = (status: Workflow['status']): string => {
    switch (status) {
      case 'active': return t('automations.status.active');
      case 'paused': return t('automations.status.paused');
      case 'draft': return t('automations.status.draft');
    }
  };

  const formatRunStatus = (status?: Workflow['last_run_status']): string => {
    switch (status) {
      case 'running': return t('automations.programPanel.status.running');
      case 'succeeded': return t('automations.programPanel.status.succeeded');
      case 'failed': return t('automations.programPanel.status.failed');
      case 'queued': return t('automations.programPanel.status.queued');
      default: return t('automations.run.noRuns');
    }
  };

  const loadWorkflows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setWorkflows(await workflowsApi.list());
    } catch (err) {
      setError(err instanceof Error ? err.message : tRef.current('automations.error.load'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkflows();
  }, [loadWorkflows]);

  async function runNow(workflow: Workflow) {
    if (workflow.graph.nodes.some(node => node.kind === 'action.program.run')) { setProgramWorkflowId(workflow.id); return; }
    setRunningId(workflow.id);
    setError(null);
    try {
      const detail = await workflowsApi.manualRun(workflow.id, makeRunKey(workflow.id));
      setLatestRun(detail);
      await loadWorkflows();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('automations.error.manualRun'));
    } finally {
      setRunningId(null);
    }
  }

  async function toggleWorkflow(workflow: Workflow) {
    setRunningId(workflow.id); setError(null);
    try {
      const saved = workflow.status === 'active' ? await workflowsApi.pause(workflow.id) : await workflowsApi.publish(workflow.id);
      setWorkflows(current => current.map(item => item.id === saved.id ? { ...item, ...saved } : item));
    } catch (reason) { setError(reason instanceof Error ? reason.message : t('automations.error.toggle')); }
    finally { setRunningId(null); }
  }

  return (
    <div className="min-h-[calc(100vh-80px)] bg-vx-canvas text-vx-ink pb-12">
      <div className="max-w-7xl mx-auto px-4 lg:px-8 py-8">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 border-b border-vx-line pb-6">
          <div>
            <h1 className="text-vx-display font-semibold text-vx-ink flex items-center gap-3">
              <Zap className="h-6 w-6 text-vx-accent" aria-hidden="true" />
              <span>
                {t('automations.titleLead')} <span className="text-vx-accent">{t('automations.titleAccent')}</span>
              </span>
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`${base}/programs`}
              className="inline-flex min-h-11 items-center gap-2 rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition whitespace-nowrap"
            >
              <Blocks className="w-4 h-4 text-vx-accent" aria-hidden="true" /> {t('automations.nav.miniPrograms')}
            </Link>
            <Link
              href={`${base}/automations/builder`}
              className="inline-flex min-h-11 items-center gap-2 rounded-vx-md bg-vx-accent px-4 text-vx-body font-semibold text-vx-accent-fg hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> {t('automations.action.createWorkflow')}
            </Link>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <VxCard padding="lg">
            <div className="font-mono text-vx-display font-semibold tabular-nums text-vx-ink mb-2">{workflows.length}</div>
            <div className="text-vx-label font-semibold uppercase text-vx-ink-2">{t('automations.kpi.persisted')}</div>
          </VxCard>
          <VxCard padding="lg">
            <div className="font-mono text-vx-display font-semibold tabular-nums text-vx-accent mb-2">{activeCount}</div>
            <div className="text-vx-label font-semibold uppercase text-vx-ink-2">{t('automations.kpi.active')}</div>
          </VxCard>
          <VxCard padding="lg">
            <div className="font-mono text-vx-display font-semibold tabular-nums text-vx-st-delivered-fg mb-2">{successfulCount}</div>
            <div className="text-vx-label font-semibold uppercase text-vx-ink-2">{t('automations.kpi.succeededLastRun')}</div>
          </VxCard>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-center gap-2 rounded-vx-lg border border-vx-risk-r-dot bg-vx-risk-r-bg p-4 text-vx-body text-vx-risk-r-fg"
          >
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {programWorkflow && (
          <ProgramRunPanel
            key={`${programWorkflow.id}:${programWorkflow.version}`}
            workflow={programWorkflow}
            onChanged={loadWorkflows}
            onClose={() => setProgramWorkflowId(null)}
          />
        )}

        {latestRun && (
          <VxCard
            padding="md"
            className="mb-6"
            header={t('automations.latestRun.heading')}
            actions={
              <VxBadge variant={latestRun.run.status === 'succeeded' ? 'accent' : 'neutral'}>
                {formatRunStatus(latestRun.run.status)}
              </VxBadge>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-vx-label font-semibold text-vx-ink-2">
              <span>{t('automations.latestRun.status', { status: formatRunStatus(latestRun.run.status) })}</span>
              <span>{t('automations.latestRun.attempts', { count: latestRun.run.attempts })}</span>
              <span>{t('automations.latestRun.correlation', { id: latestRun.run.correlation_id })}</span>
              <span>{t('automations.latestRun.event', { id: latestRun.run.event_id })}</span>
            </div>
            <div className="mt-3 divide-y divide-vx-line">
              {latestRun.steps.map((step) => (
                <div key={step.id} className="py-2 text-vx-label text-vx-ink-2">
                  {t('automations.latestRun.step', {
                    order: step.step_order,
                    kind: step.node_kind,
                    status: step.status,
                    attempts: step.attempts,
                  })}
                  {step.error_text ? ` — ${step.error_text}` : ''}
                </div>
              ))}
            </div>
          </VxCard>
        )}

        <VxCard padding="md" className="!p-0 overflow-hidden flex flex-col">
          <div className="p-5 border-b border-vx-line flex items-center justify-between">
            <h2 className="text-vx-heading font-semibold text-vx-ink flex items-center gap-2">
              <FolderOpen className="w-5 h-5 text-vx-ink-3" aria-hidden="true" /> {t('automations.table.heading')}
            </h2>
          </div>

          {loading ? (
            <div role="status" className="p-8 flex items-center gap-2 text-vx-body text-vx-ink-2 font-semibold">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> {t('automations.table.loading')}
            </div>
          ) : workflows.length === 0 ? (
            <VxEmptyState
              variant="empty"
              title={t('automations.empty.title')}
              body={t('automations.empty.body')}
              className="px-6"
              action={
                <Link
                  href={`${base}/automations/builder`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-vx-md bg-vx-accent px-4 text-vx-body font-semibold text-vx-accent-fg hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" /> {t('automations.action.createWorkflow')}
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="bg-vx-surface-2 border-b border-vx-line text-vx-label uppercase text-vx-ink-2 font-semibold">
                    <th className="p-4 pl-6">{t('automations.col.details')}</th>
                    <th className="p-4">{t('automations.col.trigger')}</th>
                    <th className="p-4">{t('automations.col.lastRun')}</th>
                    <th className="p-4">{t('automations.col.updated')}</th>
                    <th className="p-4">{t('automations.col.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vx-line">
                  {workflows.map((workflow) => {
                    const isProgramWorkflow = workflow.graph.nodes.some(node => node.kind === 'action.program.run');
                    return (
                      <tr key={workflow.id} className="hover:bg-vx-surface-2 transition-colors group">
                        <td className="p-4 pl-6">
                          <div className="flex items-center gap-3">
                            <div
                              className={`p-2 rounded-vx-md ${
                                workflow.status === 'active'
                                  ? 'bg-vx-accent-soft text-vx-accent'
                                  : 'bg-vx-surface-2 text-vx-ink-3'
                              }`}
                            >
                              <Zap className="w-5 h-5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={`${base}/automations/builder?id=${encodeURIComponent(workflow.id)}`}
                                className="inline-flex min-h-11 items-center font-semibold text-vx-ink hover:text-vx-accent max-w-[280px] truncate rounded-vx-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                              >
                                {workflow.name}
                              </Link>
                              <div className="flex items-center gap-2 text-vx-label text-vx-ink-2">
                                <span>v{workflow.version}</span>
                                <VxBadge variant={workflow.status === 'active' ? 'accent' : 'neutral'}>
                                  {formatWorkflowStatus(workflow.status)}
                                </VxBadge>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-4 text-vx-body font-medium text-vx-ink-2">
                          {workflow.graph.nodes.some(node => node.kind === 'trigger.dispatch')
                            ? t('automations.trigger.dispatch')
                            : t('automations.trigger.manual')}
                          {isProgramWorkflow ? t('automations.trigger.miniProgramSuffix') : ''}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-1.5 text-vx-body font-medium text-vx-ink-2">
                            {workflow.last_run_status === 'succeeded' ? (
                              <CheckCircle2 className="w-4 h-4 text-vx-st-delivered-fg shrink-0" aria-hidden="true" />
                            ) : (
                              <Clock className="w-4 h-4 text-vx-ink-3 shrink-0" aria-hidden="true" />
                            )}
                            <span>{formatRunStatus(workflow.last_run_status)} · {formatTimestamp(workflow.last_run_at)}</span>
                          </div>
                        </td>
                        <td className="p-4 text-vx-body text-vx-ink-2">{formatTimestamp(workflow.updated_at)}</td>
                        <td className="p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <VxButton
                              variant="secondary"
                              size="md"
                              className="min-h-11"
                              loading={runningId === workflow.id}
                              disabled={runningId === workflow.id || (workflow.status !== 'active' && !isProgramWorkflow)}
                              leftIcon={<Play className="w-3.5 h-3.5" aria-hidden="true" />}
                              onClick={() => void runNow(workflow)}
                            >
                              {isProgramWorkflow ? t('automations.action.runHistory') : t('automations.action.runNow')}
                            </VxButton>
                            <VxButton
                              variant="ghost"
                              size="md"
                              className="min-h-11 underline underline-offset-4"
                              disabled={runningId !== null}
                              onClick={() => void toggleWorkflow(workflow)}
                            >
                              {workflow.status === 'active' ? t('automations.action.pause') : t('automations.action.activate')}
                            </VxButton>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </VxCard>
      </div>
    </div>
  );
}
