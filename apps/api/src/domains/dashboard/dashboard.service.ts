import { db } from '../../core/db';
import { ProjectMetricRow, ProjectMetricPublic, MetricQualityStatus } from '../metrics/metrics.types';
import { Project } from '../projects/projects.types';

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
  latestMetrics: ProjectMetricPublic[];
  runStats: {
    total: number;
    success: number;
    failed: number;
    awaitingApproval: number;
  };
  blockages: DashboardBlockage[];
}

class DashboardService {
  async getDashboardSummary(companyId: string, filters: DashboardFilter): Promise<DashboardProjectSummary[]> {
    const params: unknown[] = [companyId];
    let projectWhere = 'company_id = $1 AND archived_at IS NULL';
    
    if (filters.projects && filters.projects.length > 0) {
      params.push(filters.projects);
      projectWhere += ` AND id = ANY($${params.length}::uuid[])`;
    }
    
    if (filters.owners && filters.owners.length > 0) {
      params.push(filters.owners);
      projectWhere += ` AND owner_id = ANY($${params.length}::uuid[])`;
    }
    
    if (filters.status) {
      params.push(filters.status);
      projectWhere += ` AND status = $${params.length}`;
    }

    const { rows: projects } = await db.query<Project>(
      `SELECT * FROM projects WHERE ${projectWhere} ORDER BY created_at DESC`,
      params
    );

    if (projects.length === 0) {
      return [];
    }

    const projectIds = projects.map(p => p.id);

    // Fetch latest metrics for these projects
    const { rows: metrics } = await db.query<ProjectMetricRow>(
      `SELECT * FROM project_metrics WHERE company_id = $1 AND project_id = ANY($2::uuid[])`,
      [companyId, projectIds]
    );

    // Fetch program runs for stats and blockages
    const { rows: runs } = await db.query<{ id: string, project_id: string, status: string, name: string }>(
      `SELECT pr.id, pr.project_id, pr.status, p.name 
       FROM program_runs pr
       JOIN programs p ON pr.program_id = p.id
       WHERE pr.project_id = ANY($1::uuid[])`,
      [projectIds]
    );

    const result: DashboardProjectSummary[] = projects.map(project => {
      const projectMetrics = metrics.filter(m => m.project_id === project.id);
      const projectRuns = runs.filter(r => r.project_id === project.id);

      const runStats = {
        total: projectRuns.length,
        success: projectRuns.filter(r => r.status === 'success').length,
        failed: projectRuns.filter(r => r.status === 'failed').length,
        awaitingApproval: projectRuns.filter(r => r.status === 'awaiting_approval').length,
      };

      const blockages: DashboardBlockage[] = [];

      // Blockages from program runs
      for (const run of projectRuns) {
        if (run.status === 'awaiting_approval' || run.status === 'failed') {
          blockages.push({
            id: run.id,
            type: 'program_run',
            entityName: run.name,
            reason: run.status === 'failed' ? 'Program failed' : 'Awaiting approval',
          });
        }
      }

      // Blockages from metrics
      for (const m of projectMetrics) {
        if (m.quality_status === 'missing') {
          blockages.push({
            id: m.id,
            type: 'metric',
            entityName: m.name,
            reason: 'Metric quality is missing',
          });
        }
      }

      const mapRowToPublic = (row: ProjectMetricRow): ProjectMetricPublic => ({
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
      });

      let mappedMetrics = projectMetrics.map(mapRowToPublic);
      if (filters.timePeriod) {
        mappedMetrics = mappedMetrics.filter(m => m.period === filters.timePeriod);
      }

      return {
        project,
        latestMetrics: mappedMetrics,
        runStats,
        blockages,
      };
    });

    // Apply qualityStatus filter on the result if needed
    if (filters.qualityStatus) {
      return result.filter(r => 
        r.latestMetrics.some(m => m.qualityStatus === filters.qualityStatus) ||
        (filters.qualityStatus === 'missing' && r.blockages.some(b => b.type === 'metric'))
      );
    }

    return result;
  }
}

export const dashboardService = new DashboardService();
