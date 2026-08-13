import * as client from './client';

export type MetricSourceType = 'calculated' | 'reported' | 'estimated' | 'missing';
export type MetricQualityStatus = 'exact' | 'estimated' | 'stale' | 'missing';
export type MetricPeriod = 'daily' | 'weekly' | 'monthly' | 'total';

export interface ProjectMetric {
  metricId: string;
  companyId: string;
  projectId: string;
  programId: string | null;
  name: string;
  key: string;
  value: unknown;
  unit: string | null;
  source: MetricSourceType;
  qualityStatus: MetricQualityStatus;
  owner: string;
  period: MetricPeriod;
  periodStart: string | null;
  periodEnd: string | null;
  remediationHint: string | null;
  metadata: Record<string, unknown>;
  updatedAt: string;
}

export interface ProjectMetricSnapshot {
  id: string;
  companyId: string;
  projectId: string;
  programId: string | null;
  runId: string | null;
  metricId: string;
  metricKey: string;
  value: unknown;
  qualityStatus: MetricQualityStatus;
  recordedAt: string;
}

export const metricsApi = {
  getProjectMetrics: async (projectId: string): Promise<ProjectMetric[]> => {
    return client.apiFetch<ProjectMetric[]>(`/api/v1/projects/${projectId}/metrics`);
  },
  getMetricHistory: async (projectId: string, limit = 50): Promise<ProjectMetricSnapshot[]> => {
    return client.apiFetch<ProjectMetricSnapshot[]>(`/api/v1/projects/${projectId}/metrics/history?limit=${limit}`);
  },
  recalculateMetrics: async (projectId: string): Promise<{ success: boolean; metrics: ProjectMetric[] }> => {
    return client.apiFetch<{ success: boolean; metrics: ProjectMetric[] }>(`/api/v1/projects/${projectId}/metrics/recalculate`, 'POST');
  },
  reportMetric: async (projectId: string, data: { name: string; key: string; value: unknown; unit?: string }): Promise<ProjectMetric> => {
    return client.apiFetch<ProjectMetric>(`/api/v1/projects/${projectId}/metrics/reported`, 'POST', data);
  }
};
