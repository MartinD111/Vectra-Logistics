import { AppError } from '../../core/errors/AppError';
import { recordEvent } from '../../core/events/activityLog';
import { foldersRepository } from '../folders/folders.repository';
import { projectsRepository } from './projects.repository';
import { calendarRepository } from '../outlook/calendar.repository';
import { Project, Program, ProjectWithCounts, ProjectStats, ProjectPage, ActivityEventRow, ProgramRun, ProjectMetric, NavigationSummary } from './projects.types';
import { CalendarEvent } from '../outlook/outlook.types';
import { CreateProjectSchema, UpdateProjectSchema } from './dto/project.dto';
import { CreateProgramSchema, UpdateProgramSchema } from './dto/program.dto';
import { CreatePageSchema, UpdatePageSchema } from './dto/page.dto';
import { CreateProgramRunSchema } from './dto/create-program-run.dto';
import { UpdateProgramRunSchema } from './dto/update-program-run.dto';
import { CreateProjectMetricSchema } from './dto/create-project-metric.dto';
import { metricsService } from '../metrics/metrics.service';
import { emitToRoom } from '../../core/realtime/bus';

class ProjectsService {
  navigationSummary(companyId: string): Promise<NavigationSummary> {
    if (!companyId) throw new AppError(403, 'No company associated');
    return projectsRepository.navigationSummary(companyId);
  }

  // ── Projects ────────────────────────────────────────────────────────────────

  listProjects(companyId: string): Promise<ProjectWithCounts[]> {
    return projectsRepository.listProjects(companyId);
  }

  async getProject(id: string, companyId: string): Promise<Project> {
    return this.assertOwnedProject(id, companyId);
  }

  async createProject(companyId: string, actorId: string | null, body: unknown): Promise<Project> {
    const parsed = CreateProjectSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (parsed.data.folder_id) await this.assertOwnedFolder(parsed.data.folder_id, companyId);
    const project = await projectsRepository.createProject(companyId, actorId, parsed.data);
    await recordEvent({
      tenantId: companyId, actorId, verb: 'project.created',
      objectType: 'project', objectId: project.id, projectId: project.id,
      payload: { name: project.name },
    });
    return project;
  }

  async updateProject(id: string, companyId: string, body: unknown): Promise<Project> {
    await this.assertOwnedProject(id, companyId);
    const parsed = UpdateProjectSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (parsed.data.folder_id) await this.assertOwnedFolder(parsed.data.folder_id, companyId);
    const updated = await projectsRepository.updateProject(id, parsed.data);
    if (!updated) throw new AppError(404, 'Project not found');
    return updated;
  }

  async archiveProject(id: string, companyId: string, actorId: string | null): Promise<Project> {
    await this.assertOwnedProjectAnyState(id, companyId);
    const updated = await projectsRepository.archiveProject(id);
    if (!updated) throw new AppError(404, 'Project not found');
    await recordEvent({
      tenantId: companyId, actorId, verb: 'project.archived',
      objectType: 'project', objectId: id, projectId: id,
      payload: { name: updated.name },
    });
    return updated;
  }

  async unarchiveProject(id: string, companyId: string, actorId: string | null): Promise<Project> {
    await this.assertOwnedProjectAnyState(id, companyId);
    const updated = await projectsRepository.unarchiveProject(id);
    if (!updated) throw new AppError(404, 'Project not found');
    await recordEvent({
      tenantId: companyId, actorId, verb: 'project.unarchived',
      objectType: 'project', objectId: id, projectId: id,
      payload: { name: updated.name },
    });
    return updated;
  }

  getProjectStats(id: string, companyId: string): Promise<ProjectStats> {
    return this.assertOwnedProject(id, companyId).then(() =>
      projectsRepository.projectStats(companyId, id),
    );
  }

  // ── Programs ────────────────────────────────────────────────────────────────

  listPrograms(companyId: string, projectId?: string): Promise<Program[]> {
    return projectsRepository.listPrograms(companyId, projectId);
  }

  async getProgram(id: string, companyId: string): Promise<Program> {
    return this.assertOwnedProgram(id, companyId);
  }

  async createProgram(companyId: string, actorId: string | null, body: unknown): Promise<Program> {
    const parsed = CreateProgramSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    // If assigning to a project, verify it belongs to this company.
    if (parsed.data.project_id) await this.assertOwnedProject(parsed.data.project_id, companyId);
    if (parsed.data.folder_id) await this.assertOwnedFolder(parsed.data.folder_id, companyId);

    const program = await projectsRepository.createProgram(companyId, actorId, parsed.data);
    await recordEvent({
      tenantId: companyId, actorId, verb: 'program.created',
      objectType: 'program', objectId: program.id, projectId: program.project_id,
      payload: { name: program.name, type: program.type },
    });
    return program;
  }

  async updateProgram(id: string, companyId: string, actorId: string | null, body: unknown): Promise<Program> {
    const existing = await this.assertOwnedProgram(id, companyId);
    const parsed = UpdateProgramSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (parsed.data.project_id) await this.assertOwnedProject(parsed.data.project_id, companyId);
    if (parsed.data.folder_id) await this.assertOwnedFolder(parsed.data.folder_id, companyId);

    if (parsed.data.status === 'approved' || parsed.data.status === 'archived') {
      const targetProjectId = parsed.data.project_id ?? existing.project_id;
      if (targetProjectId) {
        const project = await projectsRepository.findProject(targetProjectId);
        const isOwner = project && actorId && project.owner_id === actorId;
        if (!isOwner) {
          throw new AppError(403, 'Only project owners or admins can approve or archive programs.');
        }
      }
    }

    const updated = await projectsRepository.updateProgram(id, parsed.data);
    if (!updated) throw new AppError(404, 'Program not found');
    if (parsed.data.status === 'published' || parsed.data.status === 'approved') {
      await recordEvent({
        tenantId: companyId, actorId, verb: 'program.published',
        objectType: 'program', objectId: id, projectId: updated.project_id,
        payload: { name: updated.name },
      });
    }
    return updated;
  }

  async archiveProgram(id: string, companyId: string, actorId: string | null): Promise<Program> {
    const existing = await this.assertOwnedProgramAnyState(id, companyId);
    if (existing.project_id) {
      const project = await projectsRepository.findProject(existing.project_id);
      const isOwner = project && actorId && project.owner_id === actorId;
      if (!isOwner) {
        throw new AppError(403, 'Only project owners or admins can approve or archive programs.');
      }
    }
    const updated = await projectsRepository.archiveProgram(id);
    if (!updated) throw new AppError(404, 'Program not found');
    await recordEvent({
      tenantId: companyId, actorId, verb: 'program.archived',
      objectType: 'program', objectId: id, projectId: updated.project_id,
      payload: { name: updated.name },
    });
    return updated;
  }

  async unarchiveProgram(id: string, companyId: string, actorId: string | null): Promise<Program> {
    await this.assertOwnedProgramAnyState(id, companyId);
    const updated = await projectsRepository.unarchiveProgram(id);
    if (!updated) throw new AppError(404, 'Program not found');
    await recordEvent({
      tenantId: companyId, actorId, verb: 'program.unarchived',
      objectType: 'program', objectId: id, projectId: updated.project_id,
      payload: { name: updated.name },
    });
    return updated;
  }

  // ── Project pages ─────────────────────────────────────────────────────────────

  async listPages(projectId: string, companyId: string): Promise<ProjectPage[]> {
    await this.assertOwnedProject(projectId, companyId);
    return projectsRepository.listPages(companyId, projectId);
  }

  /** All pages across every project in the company — used to build the navbar's project/page hover menu. */
  listAllPages(companyId: string): Promise<ProjectPage[]> {
    return projectsRepository.listAllPages(companyId);
  }

  async getPage(id: string, companyId: string): Promise<ProjectPage> {
    return this.assertOwnedPage(id, companyId);
  }

  async createPage(projectId: string, companyId: string, actorId: string | null, body: unknown): Promise<ProjectPage> {
    await this.assertOwnedProject(projectId, companyId);
    const parsed = CreatePageSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (parsed.data.parent_page_id) {
      await this.assertPageParent(parsed.data.parent_page_id, companyId, projectId);
    }
    const page = await projectsRepository.createPage(companyId, projectId, actorId, parsed.data);
    await recordEvent({
      tenantId: companyId, actorId, verb: 'page.created',
      objectType: 'page', objectId: page.id, projectId,
      payload: { title: page.title },
    });
    return page;
  }

  async updatePage(id: string, companyId: string, actorId: string | null, body: unknown): Promise<ProjectPage> {
    const existing = await this.assertOwnedPage(id, companyId);
    const parsed = UpdatePageSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (parsed.data.parent_page_id) {
      if (parsed.data.parent_page_id === id) throw new AppError(400, 'A page cannot be its own parent');
      await this.assertPageParent(parsed.data.parent_page_id, companyId, existing.project_id);
    }
    const updated = await projectsRepository.updatePage(id, existing.project_id, parsed.data);
    if (!updated) throw new AppError(404, 'Page not found');
    await recordEvent({
      tenantId: companyId, actorId, verb: 'page.updated',
      objectType: 'page', objectId: id, projectId: existing.project_id,
      payload: { title: updated.title },
    });
    return updated;
  }

  async deletePage(id: string, companyId: string, actorId: string | null): Promise<void> {
    const existing = await this.assertOwnedPage(id, companyId);
    await projectsRepository.deletePage(id);
    await recordEvent({
      tenantId: companyId, actorId, verb: 'page.deleted',
      objectType: 'page', objectId: id, projectId: existing.project_id,
      payload: { title: existing.title },
    });
  }

  // ── Project activity feed ──────────────────────────────────────────────────────

  async listActivity(
    projectId: string, companyId: string, opts: { limit?: number; before?: string | null },
  ): Promise<ActivityEventRow[]> {
    await this.assertOwnedProject(projectId, companyId);
    const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
    return projectsRepository.listActivity(companyId, projectId, { limit, before: opts.before ?? null });
  }

  // ── Calendar (synced from Outlook, categorized by project) ────────────────────

  async listCalendarEvents(
    projectId: string, companyId: string, opts: { start: string; end: string },
  ): Promise<CalendarEvent[]> {
    await this.assertOwnedProject(projectId, companyId);
    return calendarRepository.listForProject(companyId, projectId, opts.start, opts.end);
  }

  // ── Internal ──────────────────────────────────────────────────────────────────

  private async assertOwnedProject(id: string, companyId: string): Promise<Project> {
    const p = await projectsRepository.findProjectForCompany(id, companyId);
    if (!p) throw new AppError(404, 'Project not found');
    return p;
  }

  // ── Program Runs & Metrics ───────────────────────────────────────────────────

  async createProgramRun(companyId: string, projectId: string, actorId: string | null, body: unknown): Promise<ProgramRun> {
    await this.assertOwnedProject(projectId, companyId);
    const parsed = CreateProgramRunSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const program = await this.assertOwnedProgram(parsed.data.program_id, companyId);
    if (program.project_id && program.project_id !== projectId) {
      throw new AppError(404, 'Program not found in this project');
    }
    const run = await projectsRepository.createProgramRun({
      program_id: parsed.data.program_id,
      project_id: projectId,
      status: parsed.data.status,
      input_data: parsed.data.input_data,
      output_data: parsed.data.output_data,
      error_details: parsed.data.error_details ?? null,
      started_at: parsed.data.started_at ? new Date(parsed.data.started_at) : new Date(),
      created_by: actorId,
    });
    await recordEvent({
      tenantId: companyId, actorId, verb: 'program_run.created',
      objectType: 'program_run', objectId: run.id, projectId: run.project_id,
      payload: { status: run.status, program_id: run.program_id },
    });
    return run;
  }

  async updateProgramRun(companyId: string, projectId: string, runId: string, body: unknown): Promise<ProgramRun> {
    await this.assertOwnedProject(projectId, companyId);
    const parsed = UpdateProgramRunSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const updates: Partial<ProgramRun> = {};
    if (parsed.data.status) updates.status = parsed.data.status;
    if (parsed.data.output_data) updates.output_data = parsed.data.output_data;
    if (parsed.data.error_details !== undefined) updates.error_details = parsed.data.error_details;
    if (parsed.data.started_at) updates.started_at = new Date(parsed.data.started_at);
    if (parsed.data.completed_at) updates.completed_at = new Date(parsed.data.completed_at);

    const run = await projectsRepository.updateProgramRun(runId, projectId, companyId, updates);
    if (!run) throw new AppError(404, 'Program run not found');

    if (run.status === 'completed' || run.status === 'failed') {
      try {
        await metricsService.recalculateProjectMetrics(companyId, projectId);
        emitToRoom(`project:${projectId}`, 'project:metrics:updated', { projectId });
      } catch (err) {
        console.error('Failed to update project metrics on run update:', err);
      }
    }

    return run;
  }

  async listProgramRuns(companyId: string, projectId: string): Promise<ProgramRun[]> {
    await this.assertOwnedProject(projectId, companyId);
    return projectsRepository.getProgramRuns(projectId);
  }

  async createProjectMetric(companyId: string, projectId: string, actorId: string | null, body: Record<string, unknown>): Promise<ProjectMetric> {
    await this.assertOwnedProject(projectId, companyId);
    const parsed = CreateProjectMetricSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (parsed.data.program_run_id) {
      const run = await projectsRepository.findProgramRun(parsed.data.program_run_id, projectId, companyId);
      if (!run) throw new AppError(404, 'Program run not found');
    }
    return projectsRepository.createProjectMetric({
      project_id: projectId,
      name: parsed.data.name,
      value: parsed.data.value,
      source: parsed.data.source,
      program_run_id: parsed.data.program_run_id ?? null,
      recorded_by: actorId,
    });
  }

  /**
   * Same ownership check as assertOwnedProject, but via the unscoped
   * findProject lookup so it can find an already-archived row (needed by
   * archive/unarchive — findProjectForCompany excludes archived_at rows).
   */
  private async assertOwnedProjectAnyState(id: string, companyId: string): Promise<Project> {
    const p = await projectsRepository.findProject(id);
    if (!p || p.company_id !== companyId) throw new AppError(404, 'Project not found');
    return p;
  }

  private async assertOwnedPage(id: string, companyId: string): Promise<ProjectPage> {
    const p = await projectsRepository.findPageForCompany(id, companyId);
    if (!p) throw new AppError(404, 'Page not found');
    return p;
  }

  private async assertPageParent(id: string, companyId: string, projectId: string): Promise<void> {
    const parent = await projectsRepository.findPageForCompany(id, companyId);
    // Fail closed without disclosing existence in other tenants or projects.
    if (!parent || parent.company_id !== companyId || parent.project_id !== projectId) {
      throw new AppError(404, 'Parent page not found in this project');
    }
  }

  private async assertOwnedProgram(id: string, companyId: string): Promise<Program> {
    const p = await projectsRepository.findProgramForCompany(id, companyId);
    if (!p) throw new AppError(404, 'Program not found');
    return p;
  }

  /**
   * Same ownership check as assertOwnedProgram, but via the unscoped
   * findProgram lookup so it can find an already-archived row (needed by
   * archive/unarchive — findProgramForCompany excludes archived_at rows).
   */
  private async assertOwnedProgramAnyState(id: string, companyId: string): Promise<Program> {
    const p = await projectsRepository.findProgram(id);
    if (!p || p.company_id !== companyId) throw new AppError(404, 'Program not found');
    return p;
  }

  private async assertOwnedFolder(id: string, companyId: string): Promise<void> {
    const f = await foldersRepository.findFolder(id);
    if (!f) throw new AppError(404, 'Folder not found');
    if (f.company_id !== companyId) throw new AppError(403, 'Forbidden');
  }
}

export const projectsService = new ProjectsService();
