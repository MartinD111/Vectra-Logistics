import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { metricsApi } from './metrics.api';
import * as clientModule from './client';

describe('Frontend metricsApi Client', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('getProjectMetrics calls apiFetch with correct endpoint', async () => {
    mock.method(clientModule, 'apiFetch', async (path: string) => {
      assert.equal(path, '/api/v1/projects/proj-123/metrics');
      return [
        {
          metricId: 'm-1',
          key: 'total_runs',
          value: 5,
        },
      ];
    });

    const result = await metricsApi.getProjectMetrics('proj-123');
    assert.equal(result.length, 1);
    assert.equal(result[0].key, 'total_runs');
    assert.equal(result[0].value, 5);
  });

  it('recalculateMetrics calls POST /api/v1/projects/:projectId/metrics/recalculate', async () => {
    mock.method(clientModule, 'apiFetch', async (path: string, method?: string) => {
      assert.equal(path, '/api/v1/projects/proj-123/metrics/recalculate');
      assert.equal(method, 'POST');
      return { success: true, metrics: [] };
    });

    const result = await metricsApi.recalculateMetrics('proj-123');
    assert.equal(result.success, true);
    assert.equal(result.metrics.length, 0);
  });

  it('reportMetric calls POST /api/v1/projects/:projectId/metrics/reported with payload', async () => {
    mock.method(clientModule, 'apiFetch', async (path: string, method?: string, body?: unknown) => {
      assert.equal(path, '/api/v1/projects/proj-123/metrics/reported');
      assert.equal(method, 'POST');
      assert.deepEqual(body, { name: 'User Metric', key: 'user_metric', value: 100, unit: 'kg' });
      return { metricId: 'm-2', key: 'user_metric', value: 100 };
    });

    const result = await metricsApi.reportMetric('proj-123', {
      name: 'User Metric',
      key: 'user_metric',
      value: 100,
      unit: 'kg',
    });

    assert.equal(result.key, 'user_metric');
    assert.equal(result.value, 100);
  });
});
