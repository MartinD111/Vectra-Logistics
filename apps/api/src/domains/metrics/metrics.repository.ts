import { db } from '../../core/db';
import { ProjectMetricRow, ProjectMetricSnapshotRow, MetricQualityStatus } from './metrics.types';

export interface RunAggregateStats {
  totalRuns: number;
  successCount: number;
  failureCount: number;
  avgDurationMs: number;
  humanApprovalsCount: number;
  retryCount: number;
  delayCount: number;
}

class MetricsRepository {
  async upsertMetric(
    companyId: string,
    projectId: string,
    data: {
      name: string;
      key: string;
      value: unknown;
      unit?: string | null;
      source?: string;
      quality_status?: MetricQualityStatus;
      owner?: string;
      period?: string;
      period_start?: Date | null;
      period_end?: Date | null;
      remediation_hint?: string | null;
      metadata?: Record<string, unknown>;
      program_id?: string | null;
    }
  ): Promise<ProjectMetricRow> {
    const period = data.period || 'total';
    const { rows } = await db.query<ProjectMetricRow>(
      `INSERT INTO project_metrics (
        company_id, project_id, program_id, name, key, value, unit,
        source, quality_status, owner, period, period_start, period_end,
        remediation_hint, metadata, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW())
      ON CONFLICT (company_id, project_id, key, period) DO UPDATE SET
        name = EXCLUDED.name,
        value = EXCLUDED.value,
        unit = EXCLUDED.unit,
        source = EXCLUDED.source,
        quality_status = EXCLUDED.quality_status,
        owner = EXCLUDED.owner,
        period_start = EXCLUDED.period_start,
        period_end = EXCLUDED.period_end,
        remediation_hint = EXCLUDED.remediation_hint,
        metadata = EXCLUDED.metadata,
        updated_at = NOW()
      RETURNING *`,
      [
        companyId,
        projectId,
        data.program_id ?? null,
        data.name,
        data.key,
        JSON.stringify(data.value),
        data.unit ?? null,
        data.source ?? 'calculated',
        data.quality_status ?? 'exact',
        data.owner ?? 'system',
        period,
        data.period_start ?? null,
        data.period_end ?? null,
        data.remediation_hint ?? null,
        JSON.stringify(data.metadata ?? {}),
      ]
    );
    return rows[0];
  }

  async getProjectMetrics(companyId: string, projectId: string): Promise<ProjectMetricRow[]> {
    const { rows } = await db.query<ProjectMetricRow>(
      `SELECT * FROM project_metrics
       WHERE company_id = $1 AND project_id = $2
       ORDER BY name ASC`,
      [companyId, projectId]
    );
    return rows;
  }

  async recordSnapshot(
    companyId: string,
    projectId: string,
    metricId: string,
    metricKey: string,
    value: unknown,
    qualityStatus: MetricQualityStatus,
    programId?: string | null,
    runId?: string | null
  ): Promise<ProjectMetricSnapshotRow> {
    const { rows } = await db.query<ProjectMetricSnapshotRow>(
      `INSERT INTO project_metric_snapshots (
        company_id, project_id, program_id, run_id, metric_id, metric_key, value, quality_status, recorded_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
      RETURNING *`,
      [
        companyId,
        projectId,
        programId ?? null,
        runId ?? null,
        metricId,
        metricKey,
        JSON.stringify(value),
        qualityStatus,
      ]
    );
    return rows[0];
  }

  async getMetricHistory(companyId: string, projectId: string, limit = 50): Promise<ProjectMetricSnapshotRow[]> {
    const { rows } = await db.query<ProjectMetricSnapshotRow>(
      `SELECT * FROM project_metric_snapshots
       WHERE company_id = $1 AND project_id = $2
       ORDER BY recorded_at DESC LIMIT $3`,
      [companyId, projectId, limit]
    );
    return rows;
  }

  async getRunAggregates(companyId: string, projectId: string): Promise<RunAggregateStats> {
    // Aggregates from program_runs and activity_events
    const { rows: runRows } = await db.query<{
      total_runs: string;
      success_count: string;
      failure_count: string;
      avg_duration_ms: string | null;
      retry_count: string;
    }>(
      `SELECT
        COUNT(*)::text AS total_runs,
        COUNT(CASE WHEN status = 'completed' THEN 1 END)::text AS success_count,
        COUNT(CASE WHEN status IN ('failed', 'error') THEN 1 END)::text AS failure_count,
        AVG(CASE WHEN started_at IS NOT NULL AND completed_at IS NOT NULL
                 THEN EXTRACT(EPOCH FROM (completed_at - started_at)) * 1000 END)::text AS avg_duration_ms,
        COUNT(CASE WHEN (input_data->>'retry' = 'true' OR output_data->>'is_retry' = 'true') THEN 1 END)::text AS retry_count
       FROM program_runs
       WHERE project_id = $1`,
      [projectId]
    );

    const { rows: approvalRows } = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM activity_events
       WHERE tenant_id = $1 AND project_id = $2 AND verb IN ('approval', 'human_approval', 'approved')`,
      [companyId, projectId]
    );

    const { rows: delayRows } = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM program_runs
       WHERE project_id = $1 AND started_at IS NOT NULL AND completed_at IS NOT NULL
       AND (completed_at - started_at) > INTERVAL '30 seconds'`,
      [projectId]
    );

    const runData = runRows[0] || {
      total_runs: '0',
      success_count: '0',
      failure_count: '0',
      avg_duration_ms: null,
      retry_count: '0',
    };

    return {
      totalRuns: parseInt(runData.total_runs || '0', 10),
      successCount: parseInt(runData.success_count || '0', 10),
      failureCount: parseInt(runData.failure_count || '0', 10),
      avgDurationMs: runData.avg_duration_ms ? Math.round(parseFloat(runData.avg_duration_ms)) : 0,
      humanApprovalsCount: parseInt(approvalRows[0]?.count || '0', 10),
      retryCount: parseInt(runData.retry_count || '0', 10),
      delayCount: parseInt(delayRows[0]?.count || '0', 10),
    };
  }
}

export const metricsRepository = new MetricsRepository();
