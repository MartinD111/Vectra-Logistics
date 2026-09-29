import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardService } from './dashboard.service';
import { db } from '../../core/db';
import { metricsService } from '../metrics/metrics.service';
import { Project } from '../projects/projects.types';
import { ProjectMetricRow } from '../metrics/metrics.types';

describe('Pilot Market Flow Verification', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  const mockCompanyId = '550e8400-e29b-41d4-a716-446655440000';
  const mockProjectId = '660e8400-e29b-41d4-a716-446655440001';

  const samplePilotProject: Project = {
    folder_id: null,
    created_by: null,
    id: mockProjectId,
    company_id: mockCompanyId,
    name: 'Pilot Freight Intake & Analysis',
    description: 'First market pilot for automated customer rate & document parsing',
    type: 'generic',
    status: 'active',
    owner_id: '770e8400-e29b-41d4-a716-446655440002',
    color: '#2563eb',
    created_at: new Date(),
    updated_at: new Date(),
    archived_at: null,
  };

  it('verifies the canonical end-to-end pilot pipeline execution', async () => {
    // 1. Verify metrics quality semaphore classification directly via metricsService
    const calculatedClassification = metricsService.classifyQualityStatus({
      totalRuns: 1,
      successCount: 1,
      failureCount: 0,
      avgDurationMs: 450,
      humanApprovalsCount: 0,
      retryCount: 0,
      delayCount: 0,
    });
    assert.equal(calculatedClassification.status, 'exact');
    assert.equal(calculatedClassification.hint, null);

    // 2. Mock database responses for the pilot project
    const sampleMetric: ProjectMetricRow = {
      id: '880e8400-e29b-41d4-a716-446655440003',
      company_id: mockCompanyId,
      project_id: mockProjectId,
      program_id: null,
      name: 'Manifest Extraction Accuracy',
      key: 'extraction_accuracy',
      value: 99.4,
      unit: '%',
      source: 'calculated',
      quality_status: 'exact',
      owner: 'system',
      period: 'total',
      period_start: null,
      period_end: null,
      remediation_hint: null,
      metadata: {},
      created_at: new Date(),
      updated_at: new Date(),
    };

    mock.method(db, 'query', async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM projects')) {
        return { rows: [samplePilotProject], rowCount: 1 };
      }
      if (sql.includes('FROM project_metrics')) {
        return { rows: [sampleMetric], rowCount: 1 };
      }
      if (sql.includes('FROM program_runs')) {
        return {
          rows: [
            {
              id: '990e8400-e29b-41d4-a716-446655440004',
              project_id: mockProjectId,
              status: 'success',
              name: 'Rate Sheet Extractor',
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    });

    // 3. Query the unified dashboard summary
    const summary = await dashboardService.getDashboardSummary(mockCompanyId, {});

    // 4. Assertions on the canonical pilot flow results
    assert.equal(summary.length, 1);
    const pilotItem = summary[0];

    assert.equal(pilotItem.project.name, 'Pilot Freight Intake & Analysis');
    assert.equal(pilotItem.runStats.total, 1);
    assert.equal(pilotItem.runStats.success, 1);
    assert.equal(pilotItem.runStats.failed, 0);
    assert.equal(pilotItem.runStats.awaitingApproval, 0);

    // Assert that the successful run produced zero roadblocks
    assert.equal(pilotItem.blockages.length, 0);

    // Assert that the latest metrics are mapped and carry exact quality semaphore
    assert.equal(pilotItem.latestMetrics.length, 1);
    assert.equal(pilotItem.latestMetrics[0].name, 'Manifest Extraction Accuracy');
    assert.equal(pilotItem.latestMetrics[0].qualityStatus, 'exact');
    assert.equal(pilotItem.latestMetrics[0].value, 99.4);
  });

  it('verifies roadblock and anomaly detection for failed runs, pending approvals, and missing metrics', async () => {
    const missingMetric: ProjectMetricRow = {
      id: '880e8400-e29b-41d4-a716-446655440005',
      company_id: mockCompanyId,
      project_id: mockProjectId,
      program_id: null,
      name: 'Customs Duty Rate',
      key: 'customs_duty_rate',
      value: null,
      unit: '%',
      source: 'missing',
      quality_status: 'missing',
      owner: 'system',
      period: 'total',
      period_start: null,
      period_end: null,
      remediation_hint: 'Execute HS Classification Program to compute customs rate',
      metadata: {},
      created_at: new Date(),
      updated_at: new Date(),
    };

    mock.method(db, 'query', async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM projects')) {
        return { rows: [samplePilotProject], rowCount: 1 };
      }
      if (sql.includes('FROM project_metrics')) {
        return { rows: [missingMetric], rowCount: 1 };
      }
      if (sql.includes('FROM program_runs')) {
        return {
          rows: [
            {
              id: '990e8400-e29b-41d4-a716-446655440006',
              project_id: mockProjectId,
              status: 'failed',
              name: 'Invoice OCR Parser',
            },
            {
              id: '990e8400-e29b-41d4-a716-446655440007',
              project_id: mockProjectId,
              status: 'awaiting_approval',
              name: 'Payment Order Dispatch',
            },
          ],
          rowCount: 2,
        };
      }
      return { rows: [], rowCount: 0 };
    });

    const summary = await dashboardService.getDashboardSummary(mockCompanyId, {});

    assert.equal(summary.length, 1);
    const pilotItem = summary[0];

    assert.equal(pilotItem.runStats.total, 2);
    assert.equal(pilotItem.runStats.failed, 1);
    assert.equal(pilotItem.runStats.awaitingApproval, 1);

    // Blockages should include: 1 failed run, 1 awaiting approval run, and 1 missing metric
    assert.equal(pilotItem.blockages.length, 3);

    const types = pilotItem.blockages.map((b) => b.type);
    assert(types.includes('program_run'));
    assert(types.includes('metric'));

    // Test qualityStatus filter logic
    const filteredMissing = await dashboardService.getDashboardSummary(mockCompanyId, {
      qualityStatus: 'missing',
    });
    assert.equal(filteredMissing.length, 1);

    const filteredExact = await dashboardService.getDashboardSummary(mockCompanyId, {
      qualityStatus: 'exact',
    });
    assert.equal(filteredExact.length, 0);
  });
});
