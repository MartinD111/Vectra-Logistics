export type MetricSourceType = 'calculated' | 'reported' | 'estimated' | 'missing';
export type MetricQualityStatus = 'exact' | 'estimated' | 'stale' | 'missing';
export type MetricPeriod = 'daily' | 'weekly' | 'monthly' | 'total';

export interface ProjectMetricRow {
  id: string;
  company_id: string;
  project_id: string;
  program_id: string | null;
  name: string;
  key: string;
  value: unknown;
  unit: string | null;
  source: MetricSourceType;
  quality_status: MetricQualityStatus;
  owner: string;
  period: MetricPeriod;
  period_start: Date | null;
  period_end: Date | null;
  remediation_hint: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface ProjectMetricPublic {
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

export interface ProjectMetricSnapshotRow {
  id: string;
  company_id: string;
  project_id: string;
  program_id: string | null;
  run_id: string | null;
  metric_id: string;
  metric_key: string;
  value: unknown;
  quality_status: MetricQualityStatus;
  recorded_at: Date;
}

export interface ProjectMetricSnapshotPublic {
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

export interface CoreOperationalMetrics {
  totalRuns: number;
  successRatePct: number;
  failureRatePct: number;
  avgDurationMs: number;
  humanApprovalsCount: number;
  retryCount: number;
  delayCount: number;
  qualityStatus: MetricQualityStatus;
}
