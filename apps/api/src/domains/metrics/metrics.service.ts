import { metricsRepository, RunAggregateStats } from './metrics.repository';
import {
  ProjectMetricRow,
  ProjectMetricPublic,
  ProjectMetricSnapshotPublic,
  MetricQualityStatus,
  CoreOperationalMetrics,
} from './metrics.types';
import { SaveMetricDto } from './dto/save-metric.dto';

export class MetricsService {
  /**
   * Helper to format DB row to Public API interface
   */
  private mapRowToPublic(row: ProjectMetricRow): ProjectMetricPublic {
    return {
      metricId: row.id,
      companyId: row.company_id,
      projectId: row.project_id,
      programId: row.program_id,
      name: row.name,
      key: row.key,
      value: row.value,
      unit: row.unit,
      source: row.source,
      qualityStatus: row.quality_status,
      owner: row.owner,
      period: row.period,
      periodStart: row.period_start ? row.period_start.toISOString() : null,
      periodEnd: row.period_end ? row.period_end.toISOString() : null,
      remediationHint: row.remediation_hint,
      metadata: row.metadata || {},
      updatedAt: row.updated_at ? row.updated_at.toISOString() : new Date().toISOString(),
    };
  }

  /**
   * Classify 4-State Quality Semaphore
   */
  classifyQualityStatus(stats: RunAggregateStats, lastUpdated?: Date): { status: MetricQualityStatus; hint: string | null } {
    if (stats.totalRuns === 0) {
      return {
        status: 'missing',
        hint: 'No program execution runs recorded yet for this project. Execute a program run to generate exact operational metrics.',
      };
    }

    if (lastUpdated) {
      const now = new Date();
      const ageHours = (now.getTime() - new Date(lastUpdated).getTime()) / (1000 * 60 * 60);
      if (ageHours > 24) {
        return {
          status: 'stale',
          hint: 'Metrics were calculated more than 24 hours ago. Trigger a recalculation to update values.',
        };
      }
    }

    // If some runs lack duration or completed_at, marked as estimated
    if (stats.totalRuns > 0 && stats.avgDurationMs === 0 && stats.successCount > 0) {
      return {
        status: 'estimated',
        hint: 'Some execution runs lack timestamps; duration metrics are estimated based on partial data.',
      };
    }

    return {
      status: 'exact',
      hint: null,
    };
  }

  /**
   * Calculate Core Operational Suite metrics
   */
  async calculateProjectMetrics(companyId: string, projectId: string): Promise<CoreOperationalMetrics> {
    const stats = await metricsRepository.getRunAggregates(companyId, projectId);

    const totalRuns = stats.totalRuns;
    const successRatePct = totalRuns > 0 ? Number(((stats.successCount / totalRuns) * 100).toFixed(1)) : 0;
    const failureRatePct = totalRuns > 0 ? Number(((stats.failureCount / totalRuns) * 100).toFixed(1)) : 0;
    const avgDurationMs = stats.avgDurationMs;
    const humanApprovalsCount = stats.humanApprovalsCount;
    const retryCount = stats.retryCount;
    const delayCount = stats.delayCount;

    const { status: qualityStatus } = this.classifyQualityStatus(stats);

    return {
      totalRuns,
      successRatePct,
      failureRatePct,
      avgDurationMs,
      humanApprovalsCount,
      retryCount,
      delayCount,
      qualityStatus,
    };
  }

  /**
   * Recalculate metrics, persist to project_metrics & snapshots, and return list
   */
  async recalculateProjectMetrics(companyId: string, projectId: string): Promise<ProjectMetricPublic[]> {
    const stats = await metricsRepository.getRunAggregates(companyId, projectId);
    const { status: qualityStatus, hint: remediationHint } = this.classifyQualityStatus(stats);

    const totalRuns = stats.totalRuns;
    const successRatePct = totalRuns > 0 ? Number(((stats.successCount / totalRuns) * 100).toFixed(1)) : 0;
    const failureRatePct = totalRuns > 0 ? Number(((stats.failureCount / totalRuns) * 100).toFixed(1)) : 0;

    const metricsToSave = [
      { name: 'Total Execution Runs', key: 'total_runs', value: stats.totalRuns, unit: 'runs' },
      { name: 'Success Rate', key: 'success_rate_pct', value: successRatePct, unit: '%' },
      { name: 'Failure Rate', key: 'failure_rate_pct', value: failureRatePct, unit: '%' },
      { name: 'Average Duration', key: 'avg_duration_ms', value: stats.avgDurationMs, unit: 'ms' },
      { name: 'Human Approvals', key: 'human_approvals_count', value: stats.humanApprovalsCount, unit: 'approvals' },
      { name: 'Retry Count', key: 'retry_count', value: stats.retryCount, unit: 'retries' },
      { name: 'Execution Delays', key: 'delay_count', value: stats.delayCount, unit: 'delays' },
    ];

    const results: ProjectMetricRow[] = [];

    for (const item of metricsToSave) {
      const row = await metricsRepository.upsertMetric(companyId, projectId, {
        name: item.name,
        key: item.key,
        value: item.value,
        unit: item.unit,
        source: 'calculated',
        quality_status: qualityStatus,
        owner: 'system',
        period: 'total',
        remediation_hint: remediationHint,
        metadata: {
          successCount: stats.successCount,
          failureCount: stats.failureCount,
        },
      });

      // Record snapshot
      await metricsRepository.recordSnapshot(
        companyId,
        projectId,
        row.id,
        row.key,
        row.value,
        qualityStatus
      );

      results.push(row);
    }

    return results.map((r) => this.mapRowToPublic(r));
  }

  /**
   * Get project metrics list; recalculates if empty
   */
  async getProjectMetrics(companyId: string, projectId: string): Promise<ProjectMetricPublic[]> {
    const existing = await metricsRepository.getProjectMetrics(companyId, projectId);

    if (existing.length === 0) {
      return this.recalculateProjectMetrics(companyId, projectId);
    }

    return existing.map((r) => this.mapRowToPublic(r));
  }

  /**
   * Get historical snapshots
   */
  async getMetricHistory(companyId: string, projectId: string, limit = 50): Promise<ProjectMetricSnapshotPublic[]> {
    const snapshots = await metricsRepository.getMetricHistory(companyId, projectId, limit);
    return snapshots.map((s) => ({
      id: s.id,
      companyId: s.company_id,
      projectId: s.project_id,
      programId: s.program_id,
      runId: s.run_id,
      metricId: s.metric_id,
      metricKey: s.metric_key,
      value: s.value,
      qualityStatus: s.quality_status,
      recordedAt: s.recorded_at ? s.recorded_at.toISOString() : new Date().toISOString(),
    }));
  }

  /**
   * Save user-reported metric
   */
  async saveReportedMetric(companyId: string, projectId: string, dto: SaveMetricDto): Promise<ProjectMetricPublic> {
    const row = await metricsRepository.upsertMetric(companyId, projectId, {
      name: dto.name,
      key: dto.key,
      value: dto.value,
      unit: dto.unit,
      source: dto.source || 'reported',
      quality_status: dto.quality_status || 'exact',
      owner: 'user',
      period: dto.period || 'total',
      remediation_hint: dto.remediation_hint,
      metadata: dto.metadata || {},
    });

    await metricsRepository.recordSnapshot(
      companyId,
      projectId,
      row.id,
      row.key,
      row.value,
      row.quality_status
    );

    return this.mapRowToPublic(row);
  }
}

export const metricsService = new MetricsService();
