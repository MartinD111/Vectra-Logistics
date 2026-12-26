'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import {
  Plus, Activity, Zap, Clock, FileCode2, Inbox,
  LayoutDashboard, FileText, Archive,
} from 'lucide-react';
import {
  VxBadge, VxButton, VxCard, VxEmptyState, VxKpiTile, VxSkeleton, VxTabs,
} from '@vectra/ui';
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
      <div className="min-h-[calc(100vh-64px)] bg-vx-canvas px-4 py-8 text-vx-ink sm:px-6 lg:px-8">
        <div role="status" className="mx-auto max-w-5xl space-y-6">
          <VxSkeleton shape="line" width="28%" height={28} announce />
          <VxSkeleton shape="block" height={72} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <VxSkeleton shape="block" height={96} />
            <VxSkeleton shape="block" height={96} />
            <VxSkeleton shape="block" height={96} />
          </div>
        </div>
      </div>
    );
  }
  if (!project) {
    return (
      <div className="min-h-[calc(100vh-64px)] bg-vx-canvas px-4 py-16 text-vx-ink">
        <div className="mx-auto max-w-3xl">
          <VxCard padding="lg">
            <h1 className="text-vx-display font-semibold text-vx-ink">Project not found</h1>
            <p className="mt-2 text-vx-body text-vx-ink-2">
              This project may have been archived or you no longer have access to it.
            </p>
            <Link
              href={buildWsHref(params.slug, '/projects')}
              className="mt-4 inline-flex min-h-11 items-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
            >
              Back to projects
            </Link>
          </VxCard>
        </div>
      </div>
    );
  }

  const kpis = [
    { label: 'Programs', value: stats?.program_count ?? 0, icon: <FileCode2 className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Total events', value: stats?.total_events ?? 0, icon: <Activity className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Last 7 days', value: stats?.events_last_7d ?? 0, icon: <Zap className="h-4 w-4" aria-hidden="true" /> },
  ];

  const overviewPanel = (
    <div className="space-y-8 pt-6">
      {actionError && (
        <p role="alert" className="rounded-vx-md border border-vx-danger bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
          {actionError}
        </p>
      )}

      {!isCustomerView && (
        <div>
          <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">Blockers &amp; approvals</h2>
          <RoadblocksBanner
            items={roadblocks}
            summaryState={summaryState}
            onRefresh={() => { void refetchSummary(); }}
            onApprove={(actionId) => { void handleApproveRun(actionId); }}
            onRetry={(actionId) => { void handleRetryRun(actionId); }}
            onResolve={(actionId) => { void handleRecalculateAndRefresh(actionId); }}
          />
        </div>
      )}

      {dashboardMetrics.length > 0 && (
        <div>
          <h2 className="mb-1 text-vx-heading font-semibold text-vx-ink">Key Metrics</h2>
          <h3 className="mb-3 text-vx-label font-semibold text-vx-ink-2">Latest project values</h3>
          <MetricCardGrid
            metrics={dashboardMetrics}
            onMetricClick={openMetricInspector}
            onRecalculate={() => { void handleRecalculateAndRefresh(); }}
          />
        </div>
      )}

      <div>
        <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">Program execution</h2>
        <OperatingModelWidgets project={project} />
      </div>

      <div>
        <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">Activity &amp; Statistics</h2>
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {kpis.map((k) => (
            <VxKpiTile
              key={k.label}
              label={k.label}
              value={k.value}
              status={
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-vx-md bg-vx-accent-soft text-vx-accent" aria-hidden="true">
                  {k.icon}
                </span>
              }
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-vx-label text-vx-ink-2">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Last activity: {timeAgo(stats?.last_activity_at ?? null)}
          </span>
          {stats && stats.by_verb.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {stats.by_verb.slice(0, 4).map((v) => (
                <VxBadge key={v.verb} variant="neutral">
                  {v.verb} · {v.count}
                </VxBadge>
              ))}
            </div>
          )}
        </div>
      </div>

      {!isCustomerView && (
        <div>
          <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">Programs</h2>
          {progLoading ? (
            <div role="status" className="space-y-2">
              <VxSkeleton shape="block" height={72} announce />
              <VxSkeleton shape="block" height={72} />
            </div>
          ) : (programs ?? []).length === 0 ? (
            <VxCard padding="lg">
              <VxEmptyState
                variant="empty"
                headingAs="h3"
                icon={<Inbox className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
                title="No programs in this project yet"
                body="Launch a program above to start automating work in this project."
              />
            </VxCard>
          ) : (
            <div className="space-y-2">
              {(programs ?? []).map((pr) => (
                <VxCard key={pr.id} padding="md" className="flex flex-wrap items-center gap-3">
                  <Link
                    href={buildWsHref(params.slug, `/programs/${pr.id}`)}
                    className="min-w-0 flex-1 rounded-vx-md py-1 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                  >
                    <h3 className="truncate text-vx-body font-semibold text-vx-ink">{pr.name}</h3>
                    <p className="text-vx-label text-vx-ink-2 capitalize">{pr.type} · {pr.status}</p>
                  </Link>
                  <VxBadge
                    variant={pr.status === 'published' ? 'accent' : 'neutral'}
                    className={pr.status === 'published' ? 'bg-vx-st-delivered-bg text-vx-st-delivered-fg' : ''}
                  >
                    {pr.status}
                  </VxBadge>
                  {isMiniProgramConfig(pr.config) && (
                    <Link
                      href={buildWsHref(params.slug, `/programs/${pr.id}/run`)}
                      aria-label={`Run ${pr.name}`}
                      className="inline-flex min-h-11 items-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 text-vx-label font-semibold text-vx-accent hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                    >
                      Run
                    </Link>
                  )}
                </VxCard>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const dashboardPanel = (
    <div className="pt-6">
      {pagesLoading ? (
        <div role="status" className="space-y-4">
          <VxSkeleton shape="line" width="25%" announce />
          <VxSkeleton shape="block" height={240} />
        </div>
      ) : defaultPage ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-vx-heading font-semibold text-vx-ink">{defaultPage.title}</h2>
            <Link
              href={buildWsHref(params.slug, `/projects/${id}/pages/${defaultPage.id}`)}
              className="inline-flex min-h-11 items-center rounded-vx-md px-3 text-vx-body font-semibold text-vx-accent hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
            >
              Edit dashboard
            </Link>
          </div>
          <PageView
            config={isPageConfig(defaultPage.config) ? defaultPage.config : emptyPageConfig()}
            projectId={id}
          />
        </>
      ) : (
        <VxCard padding="lg">
          <VxEmptyState
            variant="empty"
            headingAs="h2"
            icon={<LayoutDashboard className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
            title="No dashboard yet"
            body="Create a dashboard page — KPI cards, charts and activity, built from a starter template."
            action={
              <VxButton
                variant="primary"
                size="lg"
                className="min-h-11"
                loading={createPage.isPending}
                disabled={createPage.isPending}
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={() => createFromStarter('dashboard', true)}
              >
                Create dashboard
              </VxButton>
            }
          />
        </VxCard>
      )}
    </div>
  );

  const pagesPanel = (
    <div className="pt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-vx-heading font-semibold text-vx-ink">Pages</h2>
        <VxButton
          variant="primary"
          size="lg"
          className="min-h-11"
          aria-expanded={pageStarterOpen}
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setPageStarterOpen((v) => !v)}
        >
          New page
        </VxButton>
      </div>

      {pageStarterOpen && (
        <VxCard variant="raised" padding="lg" className="mb-6 space-y-3">
          <p className="text-vx-label font-semibold uppercase tracking-wide text-vx-ink-2">Start from</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {PAGE_STARTERS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => createFromStarter(s.id, false)}
                disabled={createPage.isPending}
                className="min-h-11 rounded-vx-md border border-vx-line bg-vx-surface p-3 text-left transition hover:border-vx-accent hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent disabled:opacity-50"
              >
                <p className="text-vx-body font-semibold text-vx-ink">{s.name}</p>
                <p className="mt-0.5 line-clamp-2 text-vx-label text-vx-ink-2">{s.description}</p>
              </button>
            ))}
          </div>
        </VxCard>
      )}

      {pagesLoading ? (
        <div role="status" className="space-y-2">
          <VxSkeleton shape="block" height={52} announce />
          <VxSkeleton shape="block" height={52} />
        </div>
      ) : (pages ?? []).length === 0 ? (
        <VxCard padding="lg">
          <VxEmptyState
            variant="empty"
            headingAs="h3"
            icon={<FileText className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
            title="No pages in this project yet"
            body="Create a blank page with Vectra AI or start from a template."
          />
        </VxCard>
      ) : (
        <PageTree
          pages={pages ?? []}
          projectId={id}
          onDelete={(pageId) => deletePage.mutate(pageId)}
          onAddSubPage={addSubPage}
          addingUnder={addingUnder}
        />
      )}
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-64px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <Breadcrumbs nodeType="project" id={id} />
        <div className="my-4 flex flex-wrap items-center gap-3">
          <VxButton
            type="button"
            variant="primary"
            size="lg"
            className="min-h-11"
            loading={createPage.isPending}
            disabled={createPage.isPending}
            onClick={() => void createAiPage()}
          >
            New page with Vectra AI
          </VxButton>
          <p className="text-vx-body text-vx-ink-2">
            Create a blank page in {project.name}, then review AI content before applying it.
          </p>
        </div>
        {aiPageError && (
          <p role="alert" className="mb-4 rounded-vx-md border border-vx-danger bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
            {aiPageError}
          </p>
        )}

        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="h-9 w-9 shrink-0 rounded-vx-md border border-vx-line"
              style={{ backgroundColor: project.color ?? '#94a3b8' }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h1 className="text-vx-display font-semibold text-vx-ink [overflow-wrap:anywhere]">{project.name}</h1>
              {project.description && (
                <p className="mt-1 text-vx-body text-vx-ink-2 [overflow-wrap:anywhere]">{project.description}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CustomerViewToggle />
            {tab === 'overview' && !isCustomerView && <ProgramLauncher projectId={id} />}
            {isAdmin && !isCustomerView && (
              confirmArchive ? (
                <div className="flex flex-wrap items-center gap-2 rounded-vx-md border border-vx-danger bg-vx-risk-r-bg px-3 py-1.5">
                  <span className="text-vx-label font-semibold text-vx-risk-r-fg">Archive this project?</span>
                  <VxButton
                    type="button"
                    variant="danger"
                    size="md"
                    className="min-h-11"
                    loading={archiveProject.isPending}
                    disabled={archiveProject.isPending}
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
                  >
                    {archiveProject.isPending ? 'Archiving…' : 'Confirm'}
                  </VxButton>
                  <VxButton
                    type="button"
                    variant="ghost"
                    size="md"
                    className="min-h-11"
                    disabled={archiveProject.isPending}
                    onClick={() => setConfirmArchive(false)}
                  >
                    Cancel
                  </VxButton>
                </div>
              ) : (
                <VxButton
                  type="button"
                  variant="secondary"
                  size="lg"
                  className="min-h-11"
                  leftIcon={<Archive className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => { setArchiveError(null); setConfirmArchive(true); }}
                >
                  Archive
                </VxButton>
              )
            )}
          </div>
        </div>
        {archiveError && (
          <p role="alert" className="mb-4 rounded-vx-md border border-vx-danger bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
            {archiveError}
          </p>
        )}

        <VxTabs
          aria-label="Project sections"
          value={tab}
          onValueChange={(next) => setTab(next as Tab)}
          className="mb-6 [&_[role=tab]]:min-h-11"
          tabs={[
            { id: 'overview', label: 'Overview', panel: overviewPanel },
            { id: 'dashboard', label: 'Dashboard', panel: dashboardPanel },
            { id: 'pages', label: 'Pages', panel: pagesPanel },
          ]}
        />
      </div>

      <InspectorDrawer
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        {...inspectorData}
      />
    </div>
  );
}
