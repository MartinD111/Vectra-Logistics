import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { metricsService } from './metrics.service';
import { getProjectMetrics, recalculateProjectMetrics, reportMetric } from './metrics.controller';

describe('Metrics HTTP Routes / Controller Handlers', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('getProjectMetrics returns json response for valid request', async () => {
    mock.method(metricsService, 'getProjectMetrics', async () => [
      {
        metricId: 'm-1',
        companyId: 'company-1',
        projectId: 'proj-1',
        programId: null,
        name: 'Total Execution Runs',
        key: 'total_runs',
        value: 12,
        unit: 'runs',
        source: 'calculated',
        qualityStatus: 'exact',
        owner: 'system',
        period: 'total',
        periodStart: null,
        periodEnd: null,
        remediationHint: null,
        metadata: {},
        updatedAt: new Date().toISOString(),
      },
    ]);

    const req: any = {
      params: { projectId: 'proj-1' },
      user: { company_id: 'company-1' },
    };

    let responsePayload: any = null;
    const res: any = {
      json: (data: any) => {
        responsePayload = data;
      },
    };

    await getProjectMetrics(req, res, () => {});

    assert(Array.isArray(responsePayload));
    assert.equal(responsePayload.length, 1);
    assert.equal(responsePayload[0].key, 'total_runs');
    assert.equal(responsePayload[0].value, 12);
  });

  it('recalculateProjectMetrics triggers recalculation and returns metrics', async () => {
    mock.method(metricsService, 'recalculateProjectMetrics', async () => [
      {
        metricId: 'm-1',
        companyId: 'company-1',
        projectId: 'proj-1',
        programId: null,
        name: 'Success Rate',
        key: 'success_rate_pct',
        value: 95.0,
        unit: '%',
        source: 'calculated',
        qualityStatus: 'exact',
        owner: 'system',
        period: 'total',
        periodStart: null,
        periodEnd: null,
        remediationHint: null,
        metadata: {},
        updatedAt: new Date().toISOString(),
      },
    ]);

    const req: any = {
      params: { projectId: 'proj-1' },
      user: { company_id: 'company-1' },
    };

    let responsePayload: any = null;
    const res: any = {
      json: (data: any) => {
        responsePayload = data;
      },
    };

    await recalculateProjectMetrics(req, res, () => {});

    assert.equal(responsePayload.success, true);
    assert.equal(responsePayload.metrics[0].key, 'success_rate_pct');
    assert.equal(responsePayload.metrics[0].value, 95.0);
  });

  it('reportMetric validates dto body and stores user metric', async () => {
    mock.method(metricsService, 'saveReportedMetric', async (companyId: string, projectId: string, dto: any) => ({
      metricId: 'm-user-1',
      companyId,
      projectId,
      programId: null,
      name: dto.name,
      key: dto.key,
      value: dto.value,
      unit: dto.unit || null,
      source: 'reported',
      qualityStatus: 'exact',
      owner: 'user',
      period: 'total',
      periodStart: null,
      periodEnd: null,
      remediationHint: null,
      metadata: {},
      updatedAt: new Date().toISOString(),
    }));

    const req: any = {
      params: { projectId: 'proj-1' },
      user: { company_id: 'company-1' },
      body: {
        name: 'Custom User Metric',
        key: 'custom_user_metric',
        value: 42,
        unit: 'units',
      },
    };

    let statusCode = 200;
    let responsePayload: any = null;
    const res: any = {
      status: (code: number) => {
        statusCode = code;
        return res;
      },
      json: (data: any) => {
        responsePayload = data;
      },
    };

    await reportMetric(req, res, () => {});

    assert.equal(statusCode, 201);
    assert.equal(responsePayload.name, 'Custom User Metric');
    assert.equal(responsePayload.value, 42);
    assert.equal(responsePayload.source, 'reported');
  });
});
