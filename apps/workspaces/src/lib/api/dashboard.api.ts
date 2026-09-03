import { apiFetch } from './client';
import type { ProjectMetric } from './metrics.api';
import type { Project } from './projects.api';

export interface DashboardFilter {
  projects?: string[];
  owners?: string[];
  status?: string;
  qualityStatus?: string;
  timePeriod?: string;
}

export interface DashboardBlockage {
  id: string;
  type: 'program_run' | 'metric';
  entityName: string;
  reason: string;
}

export interface DashboardProjectSummary {
  project: Project;
  latestMetrics: ProjectMetric[];
  runStats: {
    total: number;
    success: number;
    failed: number;
    awaitingApproval: number;
  };
  blockages: DashboardBlockage[];
}

export const dashboardApi = {
  getDashboardSummary: (filters?: DashboardFilter) => {
    const params = new URLSearchParams();
    
    if (filters?.projects) {
      filters.projects.forEach(p => params.append('projects', p));
    }
    if (filters?.owners) {
      filters.owners.forEach(o => params.append('owners', o));
    }
    if (filters?.status) params.set('status', filters.status);
    if (filters?.qualityStatus) params.set('qualityStatus', filters.qualityStatus);
    if (filters?.timePeriod) params.set('timePeriod', filters.timePeriod);

    const qs = params.toString();
    const url = `/api/v1/dashboard/summary${qs ? `?${qs}` : ''}`;
    
    return apiFetch<{ summary: DashboardProjectSummary[] }>(url).then((r) => r.summary);
  },
};
