'use client';

import { useMemo, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useDashboardSummary } from '@/lib/hooks/useDashboard';
import { useCustomerView } from '@/lib/hooks/useCustomerView';
import { CustomerViewToggle } from '@/components/dashboard/CustomerViewToggle';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { RoadblocksBanner, RoadblockItem } from '@/components/dashboard/RoadblocksBanner';
import { ProjectSummaryGrid, ProjectSummary } from '@/components/dashboard/ProjectSummaryGrid';
import { InspectorDrawer } from '@/components/dashboard/InspectorDrawer';
import { FleetHealthWidget } from '@/components/dashboard/FleetHealthWidget';
import { FleetAiAnalytics } from '@/components/dashboard/FleetAiAnalytics';

function DashboardContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { isCustomerView } = useCustomerView();

  const filters = useMemo(() => ({
    status: searchParams.get('status') || undefined,
    qualityStatus: searchParams.get('quality') || undefined,
    timePeriod: searchParams.get('period') || undefined,
  }), [searchParams]);

  const { data: summaryData, isLoading } = useDashboardSummary(filters);

  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorData, setInspectorData] = useState<any>({ entityName: '' });

  const roadblocks = useMemo(() => {
    if (!summaryData) return [];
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
          title: `[${p.project.name}] ${b.entityName}`,
          description: b.reason,
          status,
          qualityStatus,
        });
      });
    });
    return items;
  }, [summaryData]);

  const projectSummaries = useMemo<ProjectSummary[]>(() => {
    if (!summaryData) return [];
    return summaryData.map(p => {
      const hasStaleOrMissing = p.latestMetrics?.some(m => m.qualityStatus === 'stale' || (m as any).quality_status === 'stale' || m.qualityStatus === 'missing' || (m as any).quality_status === 'missing');
      
      let progress = 0;
      if (p.runStats && p.runStats.total > 0) {
        progress = Math.round((p.runStats.success / p.runStats.total) * 100);
      } else {
        progress = 100;
      }

      return {
        id: p.project.id,
        name: p.project.name,
        progress,
        metrics: p.latestMetrics?.map(m => ({
          id: m.metricId || (m as any).id,
          name: m.name,
          value: String(m.value),
          qualityStatus: m.qualityStatus || (m as any).quality_status,
          trend: 'flat' as const,
        })) || [],
        hasStaleOrMissingMetrics: hasStaleOrMissing,
      };
    });
  }, [summaryData]);

  const handleProjectClick = (projectId: string) => {
    router.push(`/projects/${projectId}`);
  };

  const handleAction = (id: string, actionType: string) => {
    setInspectorData({
      entityName: `Action Required`,
      excerpt: `Handling ${actionType} for blockage ${id}...`,
    });
    setInspectorOpen(true);
  };

  return (
    <>
      <FilterBar />
      <div className="max-w-7xl mx-auto px-4 lg:px-8 py-8 space-y-6">
        <div className="flex items-end justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-gray-900 dark:text-white">
              Command Center
            </h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Live overview of your operations.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border text-xs font-medium text-gray-600 dark:text-gray-300">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              System Online
            </span>
            <CustomerViewToggle />
          </div>
        </div>

        {!isCustomerView && (
          <>
            <FleetHealthWidget />
            <FleetAiAnalytics />
            <RoadblocksBanner 
              items={roadblocks} 
              onApprove={(id) => handleAction(id, 'Approve')}
              onRetry={(id) => handleAction(id, 'Retry')}
              onResolve={(id) => handleAction(id, 'Resolve')}
            />
          </>
        )}

        {isLoading ? (
          <div className="flex justify-center py-12 text-gray-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : (
          <ProjectSummaryGrid 
            projects={projectSummaries}
            onProjectClick={handleProjectClick}
            onRecalculate={(id) => {
              setInspectorData({
                entityName: `Recalculating Project`,
                excerpt: `Initiating recalculation for project ${id}...`,
              });
              setInspectorOpen(true);
            }}
          />
        )}
      </div>
      <InspectorDrawer 
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        {...inspectorData}
      />
    </>
  );
}

export default function DashboardPage() {
  return (
    <div className="min-h-[calc(100vh-64px)] bg-gray-50/50 dark:bg-dark-bg">
      <Suspense fallback={<div className="p-8">Loading dashboard...</div>}>
        <DashboardContent />
      </Suspense>
    </div>
  );
}
