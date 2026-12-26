'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import {
  Plus, Loader2, Activity, Zap, Clock, FileCode2, Inbox,
  LayoutDashboard, FileText, Archive,
} from 'lucide-react';
import {
  useProject, useProjectStats, usePrograms, useArchiveProject,
} from '@/lib/hooks/useProjects';
import { projectsApi, type ProgramRun } from '@/lib/api/projects.api';
import { useAuth } from '@/context/AuthContext';
import {
  useProjectPages, useCreateProjectPage, useDeleteProjectPage,
} from '@/lib/hooks/useProjectPages';
import { ProgramLauncher } from '@/components/miniProgram/ProgramLauncher';
import { isMiniProgramConfig } from '@/lib/miniProgram/blocks';
import { PAGE_STARTERS } from '@/lib/projectPage/templates';
import { isPageConfig, emptyPageConfig } from '@/lib/projectPage/blocks';
import { PageView } from '@/components/projectPage/PageView';
import { PageTree } from '@/components/projectPage/PageTree';
import Breadcrumbs from '@/components/shared/Breadcrumbs';

import { useCustomerView } from '@/lib/hooks/useCustomerView';
import { CustomerViewToggle } from '@/components/dashboard/CustomerViewToggle';
import { RoadblocksBanner, RoadblockItem } from '@/components/dashboard/RoadblocksBanner';
import { MetricCardGrid, DashboardMetric } from '@/components/dashboard/MetricCardGrid';
import { OperatingModelWidgets } from '@/components/dashboard/OperatingModelWidgets';
import { InspectorDrawer, type InspectorDrawerProps } from '@/components/dashboard/InspectorDrawer';
import { useDashboardSummary } from '@/lib/hooks/useDashboard';
import { useRecalculateMetrics, qkMetrics } from '@/lib/hooks/useMetrics';
import { buildWsHref } from '@/lib/shell/wsPath';

type Tab = 'overview' | 'pages' | 'dashboard';

function timeAgo(iso: string | null): string {
  if (!iso) return 'No activity yet';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function ProjectDetailPage() {
  const params = useParams<{ id: string; slug: string }>();
  const id = params?.id as string;
  const router = useRouter();

  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const archiveProject = useArchiveProject();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const { data: project, isLoading: pLoading } = useProject(id);
  const { data: stats } = useProjectStats(id);
  const { data: programs, isLoading: progLoading } = usePrograms(id);

  const { data: pages, isLoading: pagesLoading } = useProjectPages(id);
  const createPage = useCreateProjectPage(id);
  const deletePage = useDeleteProjectPage(id);

  const [tab, setTab] = useState<Tab>('overview');
  const [pageStarterOpen, setPageStarterOpen] = useState(false);
  const [addingUnder, setAddingUnder] = useState<string | null>(null);
  const [aiPageError, setAiPageError] = useState<string | null>(null);
  const aiCreateOwner = useRef({ revision: 0 });
  useEffect(() => {
    const owner = aiCreateOwner.current;
    owner.revision++;
    return () => { owner.revision++; };
  }, [id]);

  async function createAiPage() {
    setAiPageError(null);
    const owner = ++aiCreateOwner.current.revision;
    try {
      const created = await createPage.mutateAsync({ title: 'Untitled', config: emptyPageConfig() as unknown as Record<string, unknown> });
      if (owner !== aiCreateOwner.current.revision) return;
      router.push(buildWsHref(params.slug, `/projects/${id}/pages/${created.id}?ai=1`));
    } catch { if (owner === aiCreateOwner.current.revision) setAiPageError('The blank page could not be created. Try again. No AI request was sent.'); }
  }

  const { isCustomerView } = useCustomerView();
  const filters = useMemo(() => ({ projects: [id] }), [id]);
  const {
    data: summaryData,
    isLoading: summaryLoading,
    isError: summaryError,
    isSuccess: summarySuccess,
    refetch: refetchSummary,
  } = useDashboardSummary(filters);
  const summaryState = summaryLoading
    ? 'loading'
    : summaryError || !summarySuccess || !Array.isArray(summaryData) ? 'error' : 'success';

  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorData, setInspectorData] = useState<Omit<InspectorDrawerProps, 'isOpen' | 'onClose'>>({ entityName: '' });
  const [actionError, setActionError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const recalculateMetrics = useRecalculateMetrics(id);

  const roadblocks = useMemo(() => {
    if (!Array.isArray(summaryData)) return [];
    const items: RoadblockItem[] = [];
    summaryData.forEach(p => {
      p.blockages?.forEach(b => {
        let status: 'awaiting_approval' | 'failed' | undefined;
        let qualityStatus: 'missing' | undefined;
        if (b.type === 'metric') {
          qualityStatus = 'missing';
        } else {
          status = b.reason.toLowerCase().includes('approval') ? 'awaiting_approval' : 'failed';
        }
        items.push({
          id: b.id,
          title: b.entityName,
          description: b.reason,
          status,
          qualityStatus,
        });
      });
    });
    return items;
  }, [summaryData]);

  const rawMetrics = useMemo(() => {
    if (!Array.isArray(summaryData) || summaryData.length === 0) return [];
    return summaryData[0].latestMetrics ?? [];
  }, [summaryData]);

  const dashboardMetrics = useMemo<DashboardMetric[]>(() => {
    return rawMetrics.map(m => ({
      id: m.metricId || (m as any).id,
      name: m.name,
      value: m.value === null || m.value === undefined ? '—' : String(m.value),
      qualityStatus: m.qualityStatus || (m as any).quality_status,
      trend: 'flat' as const,
    }));
  }, [rawMetrics]);

  const openMetricInspector = (metricId: string) => {
    const metric = rawMetrics.find(m => (m.metricId || (m as any).id) === metricId);
    if (!metric) return;
    const formattedValue = metric.value === null || metric.value === undefined
      ? 'No value recorded'
      : `${String(metric.value)}${metric.unit ? ` ${metric.unit}` : ''}`;
    setInspectorData({
      entityName: metric.name,
      excerpt: `Value: ${formattedValue} · Source: ${metric.source} · Period: ${metric.period} · Updated ${timeAgo(metric.updatedAt)}`,
      metricQuality: {
        status: metric.qualityStatus,
        hint: metric.remediationHint ?? undefined,
      },
    });
    setInspectorOpen(true);
  };

  const handleApproveRun = async (runId: string) => {
    setActionError(null);
    try {
      await projectsApi.updateProgramRun(id, runId, {
        status: 'completed',
        completed_at: new Date().toISOString(),
      });
      await Promise.all([
        refetchSummary(),
        queryClient.invalidateQueries({ queryKey: ['projects', user?.company_id, id, 'runs'] }),
        queryClient.invalidateQueries({ queryKey: qkMetrics.projectMetrics(id) }),
      ]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not approve program run.');
    }
  };

  const handleRetryRun = async (runId: string) => {
    setActionError(null);
    try {
      const cachedRuns = queryClient.getQueryData<ProgramRun[]>(['projects', user?.company_id, id, 'runs']);
      const runs = cachedRuns ?? await projectsApi.listProgramRuns(id);
      const run = runs.find(r => r.id === runId);
      if (run?.program_id) {
        const program = (programs ?? []).find(p => p.id === run.program_id);
        const target = program && isMiniProgramConfig(program.config)
          ? `/programs/${run.program_id}/run`
          : `/programs/${run.program_id}`;
        router.push(buildWsHref(params.slug, target));
        return;
      }
      router.push(buildWsHref(params.slug, '/programs'));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not locate program run to retry.');
    }
  };

  const handleRecalculateAndRefresh = async (metricId?: string) => {
    setActionError(null);
    try {
      await recalculateMetrics.mutateAsync();
      const refreshed = await refetchSummary();
      if (metricId) {
        const updatedMetric = refreshed.data?.[0]?.latestMetrics?.find(
          m => (m.metricId || (m as any).id) === metricId,
        );
        if (updatedMetric?.qualityStatus === 'missing') {
          setInspectorData({
            entityName: updatedMetric.name,
            excerpt: `Metrics recalculated, but "${updatedMetric.name}" is still missing data.`,
            metricQuality: {
              status: updatedMetric.qualityStatus,
              hint: updatedMetric.remediationHint ?? undefined,
            },
          });
          setInspectorOpen(true);
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not recalculate project metrics.');
    }
  };

  const defaultPage = (pages ?? []).find((p) => p.is_default) ?? null;

  async function createFromStarter(starterId: string, makeDefault: boolean) {
    const starter = PAGE_STARTERS.find((s) => s.id === starterId) ?? PAGE_STARTERS[0];
    const created = await createPage.mutateAsync({
      title: starter.name,
      is_default: makeDefault,
      config: starter.build() as unknown as Record<string, unknown>,
    });
    setPageStarterOpen(false);
    router.push(buildWsHref(params.slug, `/projects/${id}/pages/${created.id}`));
  }

  async function addSubPage(parentPageId: string) {
    setAddingUnder(parentPageId);
    try {
      const created = await createPage.mutateAsync({ title: 'Untitled', parent_page_id: parentPageId });
      router.push(buildWsHref(params.slug, `/projects/${id}/pages/${created.id}`));
    } finally {
      setAddingUnder(null);
    }
  }

  if (pLoading) {
    return (
      <div className="flex items-center gap-2 text-gray-400 py-20 justify-center">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading project…
      </div>
    );
  }
  if (!project) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16">
        <p className="text-gray-500">Project not found.</p>
        <Link href={buildWsHref(params.slug, '/projects')} className="text-primary-600 text-sm underline mt-2 inline-block">← Back to projects</Link>
      </div>
    );
  }

  const kpis = [
    { label: 'Programs', value: stats?.program_count ?? 0, icon: <FileCode2 className="w-4 h-4 text-white" />, accent: 'bg-primary-500' },
    { label: 'Total events', value: stats?.total_events ?? 0, icon: <Activity className="w-4 h-4 text-white" />, accent: 'bg-violet-500' },
    { label: 'Last 7 days', value: stats?.events_last_7d ?? 0, icon: <Zap className="w-4 h-4 text-white" />, accent: 'bg-amber-500' },
  ];

  return (
    <div className="min-h-[calc(100vh-64px)] bg-gray-50/50 dark:bg-dark-bg">
      <div className="max-w-5xl mx-auto px-4 lg:px-8 py-8">
        <Breadcrumbs nodeType="project" id={id} />
        <div className="my-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void createAiPage()} disabled={createPage.isPending}
            className="min-h-[44px] rounded-vx-md bg-vx-accent px-4 text-sm font-semibold text-vx-accent-fg focus-visible:ring-2 focus-visible:ring-vx-accent disabled:opacity-40">New page with Vectra AI</button>
          <p className="text-sm text-gray-500 dark:text-gray-400">Create a blank page in {project.name}, then review AI content before applying it.</p>
        </div>
        {aiPageError && <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400">{aiPageError}</p>}

        <div className="flex items-start justify-between flex-wrap gap-4 mb-6">
          <div className="flex items-center gap-3">
            <span className="h-9 w-9 rounded-xl flex-shrink-0" style={{ backgroundColor: project.color ?? '#94a3b8' }} />
            <div>
              <h1 className="text-3xl font-black tracking-tight text-gray-900 dark:text-white">{project.name}</h1>
              {project.description && <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{project.description}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CustomerViewToggle />
            {tab === 'overview' && !isCustomerView && <ProgramLauncher projectId={id} />}
            {isAdmin && !isCustomerView && (
              confirmArchive ? (
                <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 dark:border-rose-900 dark:bg-rose-950/30">
                  <span className="text-xs font-semibold text-rose-800 dark:text-rose-200">Archive this project?</span>
                  <button type="button" disabled={archiveProject.isPending}
                    onClick={async () => {
                      setArchiveError(null);
                      try {
                        await archiveProject.mutateAsync(id);
                        router.push(buildWsHref(params.slug, '/projects'));
                      } catch (err) {
                        setArchiveError(err instanceof Error ? err.message : 'Could not archive project.');
                        setConfirmArchive(false);
                      }
                    }}
                    className="min-h-[36px] rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                    {archiveProject.isPending ? 'Archiving…' : 'Confirm'}
                  </button>
                  <button type="button" disabled={archiveProject.isPending} onClick={() => setConfirmArchive(false)}
                    className="min-h-[36px] rounded-lg px-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-slate-800">
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => { setArchiveError(null); setConfirmArchive(true); }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:bg-dark-card dark:text-gray-200 dark:hover:bg-slate-800">
                  <Archive className="w-3.5 h-3.5" aria-hidden="true" /> Archive
                </button>
              )
            )}
          </div>
        </div>
        {archiveError && <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400">{archiveError}</p>}

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-gray-200 dark:border-slate-700 mb-6">
          {([
            { id: 'overview', label: 'Overview', icon: Activity },
            { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
            { id: 'pages', label: 'Pages', icon: FileText },
          ] as { id: Tab; label: string; icon: typeof Activity }[]).map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors ${
                tab === t.id
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
              }`}>
              <t.icon className="w-4 h-4" /> {t.label}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-8">
            {/* Project Command Center View */}
            
            {actionError && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                {actionError}
              </p>
            )}

            {!isCustomerView && (
              <RoadblocksBanner 
                items={roadblocks}
                summaryState={summaryState}
                onRefresh={() => { void refetchSummary(); }}
                onApprove={(actionId) => { void handleApproveRun(actionId); }}
                onRetry={(actionId) => { void handleRetryRun(actionId); }}
                onResolve={(actionId) => { void handleRecalculateAndRefresh(actionId); }}
              />
            )}

            {dashboardMetrics.length > 0 && (
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">Key Metrics</h2>
                <MetricCardGrid 
                  metrics={dashboardMetrics}
                  onMetricClick={openMetricInspector}
                  onRecalculate={() => { void handleRecalculateAndRefresh(); }}
                />
              </div>
            )}

            <div>
              <OperatingModelWidgets project={project} />
            </div>

            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">Activity & Statistics</h2>
              <div className="grid grid-cols-1 gap-4 mb-6 sm:grid-cols-3">
                {kpis.map((k) => (
                  <div key={k.label} className="saas-card !p-5">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{k.label}</span>
                      <span className={`inline-flex items-center justify-center h-9 w-9 rounded-xl ${k.accent}`}>{k.icon}</span>
                    </div>
                    <p className="text-3xl font-black text-gray-900 dark:text-white">{k.value}</p>
                  </div>
                ))}
              </div>

              <p className="text-xs text-gray-400 mb-8 flex flex-wrap items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Last activity: {timeAgo(stats?.last_activity_at ?? null)}
                {stats && stats.by_verb.length > 0 && (
                  <span className="ml-3">
                    {stats.by_verb.slice(0, 4).map((v) => (
                      <span key={v.verb} className="inline-block ml-2 px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-gray-300">
                        {v.verb} · {v.count}
                      </span>
                    ))}
                  </span>
                )}
              </p>
            </div>

            {!isCustomerView && (
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">Programs</h2>
                {progLoading ? (
                  <div className="flex items-center gap-2 text-gray-400 py-10 justify-center">
                    <Loader2 className="w-5 h-5 animate-spin" /> Loading…
                  </div>
                ) : (programs ?? []).length === 0 ? (
                  <div className="saas-card flex flex-col items-center gap-2 py-12 text-gray-400">
                    <Inbox className="w-8 h-8" />
                    <p className="text-sm">No programs in this project yet.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(programs ?? []).map((pr) => (
                      <div key={pr.id} className="saas-card !py-4 flex flex-wrap items-center gap-3">
                        <Link href={buildWsHref(params.slug, `/programs/${pr.id}`)}
                          className="min-w-0 flex-1 hover:underline">
                          <p className="font-semibold text-gray-900 dark:text-white truncate">{pr.name}</p>
                          <p className="text-xs text-gray-400 capitalize">{pr.type} · {pr.status}</p>
                        </Link>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          pr.status === 'published'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                            : 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300'
                        }`}>{pr.status}</span>
                        {isMiniProgramConfig(pr.config) && (
                          <Link href={buildWsHref(params.slug, `/programs/${pr.id}/run`)} aria-label={`Run ${pr.name}`}
                            className="inline-flex min-h-11 items-center rounded-vx-md border border-vx-line px-3 text-sm font-semibold text-vx-accent hover:underline">Run</Link>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'dashboard' && (
          <div>
            {pagesLoading ? (
              <div className="flex items-center gap-2 text-gray-400 py-20 justify-center">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading…
              </div>
            ) : defaultPage ? (
              <>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-gray-900 dark:text-white">{defaultPage.title}</h2>
                  <Link href={buildWsHref(params.slug, `/projects/${id}/pages/${defaultPage.id}`)}
                    className="text-sm text-primary-600 hover:underline">Edit dashboard</Link>
                </div>
                <PageView
                  config={isPageConfig(defaultPage.config) ? defaultPage.config : emptyPageConfig()}
                  projectId={id}
                />
              </>
            ) : (
              <div className="saas-card flex flex-col items-center gap-3 py-16 text-center">
                <LayoutDashboard className="w-8 h-8 text-gray-300" />
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">No dashboard yet</p>
                <p className="text-xs text-gray-400 max-w-sm">Create a dashboard page — KPI cards, charts and activity, built from a starter template.</p>
                <button onClick={() => createFromStarter('dashboard', true)} disabled={createPage.isPending}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 disabled:opacity-60 text-white text-sm font-semibold">
                  {createPage.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Create dashboard
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'pages' && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Pages</h2>
              <button onClick={() => setPageStarterOpen((v) => !v)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold">
                <Plus className="w-4 h-4" /> New page
              </button>
            </div>

            {pageStarterOpen && (
              <div className="saas-card mb-6 space-y-3">
                <span className="label-xs">Start from</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {PAGE_STARTERS.map((s) => (
                    <button key={s.id} type="button" onClick={() => createFromStarter(s.id, false)}
                      disabled={createPage.isPending}
                      className="text-left rounded-xl border p-3 transition border-gray-200 dark:border-slate-700 hover:border-primary-300 disabled:opacity-60">
                      <p className="text-sm font-semibold text-gray-900 dark:text-white">{s.name}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">{s.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {pagesLoading ? (
              <div className="flex items-center gap-2 text-gray-400 py-10 justify-center">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading…
              </div>
            ) : (pages ?? []).length === 0 ? (
              <div className="saas-card flex flex-col items-center gap-2 py-12 text-gray-400">
                <FileText className="w-8 h-8" />
                <p className="text-sm">No pages in this project yet.</p>
              </div>
            ) : (
              <PageTree pages={pages ?? []} projectId={id}
                onDelete={(pageId) => deletePage.mutate(pageId)}
                onAddSubPage={addSubPage}
                addingUnder={addingUnder} />
            )}
          </div>
        )}
      </div>

      <InspectorDrawer 
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        {...inspectorData}
      />
    </div>
  );
}
