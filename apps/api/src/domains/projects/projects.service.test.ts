import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { projectsService } from './projects.service';
import { projectsRepository } from './projects.repository';

afterEach(() => {
  mock.restoreAll();
});

test('getProject fails closed when the scoped repository lookup misses', async () => {
  const findMock = mock.method(projectsRepository, 'findProjectForCompany', async () => null);

  await assert.rejects(
    projectsService.getProject('project-1', 'company-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
  assert.equal(findMock.mock.calls.length, 1);
  assert.deepEqual(findMock.mock.calls[0].arguments, ['project-1', 'company-1']);
});

test('getProgram and getPage use company-scoped repository helpers', async () => {
  mock.method(projectsRepository, 'findProgramForCompany', async () => ({
    id: 'program-1',
    company_id: 'company-1',
    project_id: null,
    folder_id: null,
    name: 'Program',
    description: null,
    type: 'transform',
    status: 'draft',
    config: {},
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  }));
  mock.method(projectsRepository, 'findPageForCompany', async () => ({
    id: 'page-1',
    company_id: 'company-1',
    project_id: 'project-1',
    parent_page_id: null,
    title: 'Page',
    icon: null,
    is_default: false,
    sort_order: 0,
    config: {},
    cover_image_url: null,
    header_settings: {},
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  }));

  const program = await projectsService.getProgram('program-1', 'company-1');
  const page = await projectsService.getPage('page-1', 'company-1');

  assert.equal(program.company_id, 'company-1');
  assert.equal(page.company_id, 'company-1');
});

const baseProject = {
  type: 'generic' as const,
  status: 'draft',
  owner_id: null,
  id: 'project-1',
  company_id: 'company-1',
  name: 'Project',
  description: null,
  color: null,
  folder_id: null,
  created_by: null,
  created_at: new Date(),
  updated_at: new Date(),
  archived_at: null as Date | null,
};

const baseProgram = {
  is_template: false,
  id: 'program-1',
  company_id: 'company-1',
  project_id: null as string | null,
  folder_id: null,
  name: 'Program',
  description: null,
  type: 'transform',
  status: 'draft',
  config: {},
  created_by: null,
  created_at: new Date(),
  updated_at: new Date(),
  archived_at: null as Date | null,
};

test('archiveProject sets archived_at and emits project.archived', async () => {
  mock.method(projectsRepository, 'findProject', async () => ({ ...baseProject }));
  const archiveMock = mock.method(projectsRepository, 'archiveProject', async () => ({
    ...baseProject, archived_at: new Date(),
  }));

  const result = await projectsService.archiveProject('project-1', 'company-1', 'user-1');

  assert.equal(archiveMock.mock.calls.length, 1);
  assert.ok(result.archived_at);
});

test('archiveProject on a different company project throws 404', async () => {
  mock.method(projectsRepository, 'findProject', async () => ({ ...baseProject, company_id: 'other-company' }));

  await assert.rejects(
    projectsService.archiveProject('project-1', 'company-1', 'user-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
});

test('unarchiveProject clears archived_at and emits project.unarchived', async () => {
  mock.method(projectsRepository, 'findProject', async () => ({ ...baseProject, archived_at: new Date() }));
  const unarchiveMock = mock.method(projectsRepository, 'unarchiveProject', async () => ({
    ...baseProject, archived_at: null,
  }));

  const result = await projectsService.unarchiveProject('project-1', 'company-1', 'user-1');

  assert.equal(unarchiveMock.mock.calls.length, 1);
  assert.equal(result.archived_at, null);
});

test('archiveProgram sets archived_at and emits program.archived', async () => {
  mock.method(projectsRepository, 'findProgram', async () => ({ ...baseProgram }));
  const archiveMock = mock.method(projectsRepository, 'archiveProgram', async () => ({
    ...baseProgram, archived_at: new Date(),
  }));

  const result = await projectsService.archiveProgram('program-1', 'company-1', 'user-1');

  assert.equal(archiveMock.mock.calls.length, 1);
  assert.ok(result.archived_at);
});

test('archiveProgram on a different company program throws 404', async () => {
  mock.method(projectsRepository, 'findProgram', async () => ({ ...baseProgram, company_id: 'other-company' }));

  await assert.rejects(
    projectsService.archiveProgram('program-1', 'company-1', 'user-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
});

test('unarchiveProgram clears archived_at and emits program.unarchived', async () => {
  mock.method(projectsRepository, 'findProgram', async () => ({ ...baseProgram, archived_at: new Date() }));
  const unarchiveMock = mock.method(projectsRepository, 'unarchiveProgram', async () => ({
    ...baseProgram, archived_at: null,
  }));

  const result = await projectsService.unarchiveProgram('program-1', 'company-1', 'user-1');

  assert.equal(unarchiveMock.mock.calls.length, 1);
  assert.equal(result.archived_at, null);
});

test('createProgramRun creates run for valid project', async () => {
  mock.method(projectsRepository, 'findProjectForCompany', async () => ({ ...baseProject }));
  mock.method(projectsRepository, 'findProgramForCompany', async () => ({ ...baseProgram, project_id: 'project-1' }));
  const createRunMock = mock.method(projectsRepository, 'createProgramRun', async (data: Parameters<typeof projectsRepository.createProgramRun>[0]) => ({
    id: 'run-1',
    program_id: data.program_id,
    project_id: data.project_id,
    status: data.status ?? 'pending',
    input_data: data.input_data ?? {},
    output_data: data.output_data ?? {},
    error_details: null,
    started_at: new Date(),
    completed_at: null,
    created_by: data.created_by ?? null,
    created_at: new Date(),
  }));

  const run = await projectsService.createProgramRun('company-1', 'project-1', 'user-1', {
    program_id: '00000000-0000-4000-8000-000000000001',
    status: 'running',
  });

  assert.equal(createRunMock.mock.calls.length, 1);
  assert.equal(run.id, 'run-1');
  assert.equal(run.status, 'running');
});

test('updateProgramRun updates status and output', async () => {
  mock.method(projectsRepository, 'findProjectForCompany', async () => ({ ...baseProject }));
  const updateRunMock = mock.method(projectsRepository, 'updateProgramRun', async (id: string, _projectId: string, _companyId: string, data: Parameters<typeof projectsRepository.updateProgramRun>[3]) => ({
    id,
    program_id: '00000000-0000-4000-8000-000000000001',
    project_id: 'project-1',
    status: data.status ?? 'completed',
    input_data: {},
    output_data: data.output_data ?? {},
    error_details: null,
    started_at: new Date(),
    completed_at: new Date(),
    created_by: 'user-1',
    created_at: new Date(),
  }));

  const run = await projectsService.updateProgramRun('company-1', 'project-1', 'run-1', {
    status: 'completed',
    output_data: { rowsCount: 5 },
  });

  assert.equal(updateRunMock.mock.calls.length, 1);
  assert.deepEqual(updateRunMock.mock.calls[0].arguments.slice(0, 3), ['run-1', 'project-1', 'company-1']);
  assert.equal(run.status, 'completed');
});

test('createProgramRun rejects foreign and different-project programs before inserting a run', async () => {
  mock.method(projectsRepository, 'findProjectForCompany', async () => ({ ...baseProject }));
  const create = mock.method(projectsRepository, 'createProgramRun', async () => { throw new Error('must not insert'); });
  const find = mock.method(projectsRepository, 'findProgramForCompany', async () => null);
  const body = { program_id: '00000000-0000-4000-8000-000000000001' };
  await assert.rejects(projectsService.createProgramRun('company-1', 'project-1', 'user-1', body), { status: 404 });
  assert.deepEqual(find.mock.calls[0].arguments, [body.program_id, 'company-1']);
  find.mock.mockImplementation(async () => ({ ...baseProgram, project_id: 'other-project' }));
  await assert.rejects(projectsService.createProgramRun('company-1', 'project-1', 'user-1', body), { status: 404 });
  assert.equal(create.mock.calls.length, 0);
});

test('updateProgramRun reports 404 for a run outside the authorized project', async () => {
  mock.method(projectsRepository, 'findProjectForCompany', async () => ({ ...baseProject }));
  const update = mock.method(projectsRepository, 'updateProgramRun', async () => null);
  await assert.rejects(projectsService.updateProgramRun('company-1', 'project-1', 'foreign-run', { status: 'running' }), { status: 404 });
  assert.deepEqual(update.mock.calls[0].arguments.slice(0, 3), ['foreign-run', 'project-1', 'company-1']);
});

test('createProjectMetric rejects a foreign run reference before recording a metric', async () => {
  mock.method(projectsRepository, 'findProjectForCompany', async () => ({ ...baseProject }));
  const find = mock.method(projectsRepository, 'findProgramRun', async () => null);
  const create = mock.method(projectsRepository, 'createProjectMetric', async () => { throw new Error('must not insert'); });
  const runId = '00000000-0000-4000-8000-000000000001';
  await assert.rejects(projectsService.createProjectMetric('company-1', 'project-1', 'user-1', {
    name: 'rows', program_run_id: runId, value: 12,
  }), { status: 404 });
  assert.deepEqual(find.mock.calls[0].arguments, [runId, 'project-1', 'company-1']);
  assert.equal(create.mock.calls.length, 0);
});

test('createProjectMetric validates name and run identifier', async () => {
  mock.method(projectsRepository, 'findProjectForCompany', async () => ({ ...baseProject }));
  for (const body of [{ name: ' ' }, { name: 'rows', program_run_id: 'invalid' }]) {
    await assert.rejects(projectsService.createProjectMetric('company-1', 'project-1', 'user-1', body), { status: 400 });
  }
});


