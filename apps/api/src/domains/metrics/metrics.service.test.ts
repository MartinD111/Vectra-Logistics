import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { MetricsService, metricsService } from './metrics.service';
import { metricsRepository, RunAggregateStats } from './metrics.repository';

describe('MetricsService calculations and quality semaphore classifier', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('classifies quality status correctly', () => {
    const service = new MetricsService();

    // 1. Missing when totalRuns == 0
    const missing = service.classifyQualityStatus({
      totalRuns: 0,
      successCount: 0,
      failureCount: 0,
      avgDurationMs: 0,
      humanApprovalsCount: 0,
      retryCount: 0,
      delayCount: 0,
    });
    assert.equal(missing.status, 'missing');
    assert(missing.hint?.includes('No program execution runs recorded'));

    // 2. Exact when totalRuns > 0 and valid data
    const exact = service.classifyQualityStatus({
      totalRuns: 10,
      successCount: 9,
      failureCount: 1,
      avgDurationMs: 1200,
      humanApprovalsCount: 2,
      retryCount: 1,
      delayCount: 0,
    });
    assert.equal(exact.status, 'exact');
    assert.equal(exact.hint, null);

    // 3. Stale when last updated > 24 hours ago
    const oldDate = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const stale = service.classifyQualityStatus(
      {
        totalRuns: 5,
        successCount: 5,
        failureCount: 0,
        avgDurationMs: 800,
        humanApprovalsCount: 0,
        retryCount: 0,
        delayCount: 0,
      },
      oldDate
    );
    assert.equal(stale.status, 'stale');
    assert(stale.hint?.includes('more than 24 hours ago'));

    // 4. Estimated when runs exist but avgDurationMs is 0
    const estimated = service.classifyQualityStatus({
      totalRuns: 5,
      successCount: 5,
      failureCount: 0,
      avgDurationMs: 0,
      humanApprovalsCount: 0,
      retryCount: 0,
      delayCount: 0,
    });
    assert.equal(estimated.status, 'estimated');
    assert(estimated.hint?.includes('duration metrics are estimated'));
  });

  it('computes core operational metrics math correctly', async () => {
    mock.method(metricsRepository, 'getRunAggregates', async () => ({
      totalRuns: 20,
      successCount: 16,
      failureCount: 4,
      avgDurationMs: 2500,
      humanApprovalsCount: 3,
      retryCount: 2,
      delayCount: 1,
    }));

    const metrics = await metricsService.calculateProjectMetrics('company-1', 'proj-1');

    assert.equal(metrics.totalRuns, 20);
    assert.equal(metrics.successRatePct, 80.0);
    assert.equal(metrics.failureRatePct, 20.0);
    assert.equal(metrics.avgDurationMs, 2500);
    assert.equal(metrics.humanApprovalsCount, 3);
    assert.equal(metrics.retryCount, 2);
    assert.equal(metrics.delayCount, 1);
    assert.equal(metrics.qualityStatus, 'exact');
  });

  it('recalculates and persists 7 core metrics', async () => {
    mock.method(metricsRepository, 'getRunAggregates', async () => ({
      totalRuns: 10,
      successCount: 10,
      failureCount: 0,
      avgDurationMs: 1500,
      humanApprovalsCount: 1,
      retryCount: 0,
      delayCount: 0,
    }));

    mock.method(metricsRepository, 'upsertMetric', async (companyId: string, projectId: string, data: any) => ({
      id: `metric-${data.key}`,
      company_id: companyId,
      project_id: projectId,
      program_id: null,
      name: data.name,
      key: data.key,
      value: data.value,
      unit: data.unit ?? null,
      source: data.source as any,
      quality_status: data.quality_status as any,
      owner: data.owner || 'system',
      period: 'total' as any,
      period_start: null,
      period_end: null,
      remediation_hint: data.remediation_hint ?? null,
      metadata: data.metadata || {},
      created_at: new Date(),
      updated_at: new Date(),
    }));

    mock.method(metricsRepository, 'recordSnapshot', async () => ({
      id: 'snap-1',
      company_id: 'company-1',
      project_id: 'proj-1',
      program_id: null,
      run_id: null,
      metric_id: 'metric-1',
      metric_key: 'total_runs',
      value: 10,
      quality_status: 'exact' as any,
      recorded_at: new Date(),
    }));

    const result = await metricsService.recalculateProjectMetrics('company-1', 'proj-1');

    assert.equal(result.length, 7);
    assert.equal(result[0].key, 'total_runs');
    assert.equal(result[0].value, 10);
    assert.equal(result[1].key, 'success_rate_pct');
    assert.equal(result[1].value, 100);
    assert.equal(result[2].key, 'failure_rate_pct');
    assert.equal(result[2].value, 0);
  });
});
