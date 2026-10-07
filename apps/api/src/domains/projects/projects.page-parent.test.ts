import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { projectsService } from './projects.service';
import { projectsRepository } from './projects.repository';
import * as activity from '../../core/events/activityLog';
import type { Project, ProjectPage } from './projects.types';

afterEach(() => mock.restoreAll());
const pageId = '00000000-0000-4000-8000-000000000001';
const parentId = '00000000-0000-4000-8000-000000000002';
const page: ProjectPage = {
  id: pageId, company_id: 'company-a', project_id: 'project-a', parent_page_id: null,
  title: 'Page', icon: null, is_default: false, sort_order: 0, config: {},
  cover_image_url: null, header_settings: {}, created_by: null,
  created_at: new Date(), updated_at: new Date(), archived_at: null,
};
const project: Project = {
  id: 'project-a', company_id: 'company-a', name: 'Project', description: null,
  color: null, folder_id: null, type: 'generic', status: 'draft', owner_id: null,
  created_by: null, created_at: new Date(), updated_at: new Date(), archived_at: null,
};

test('createPage rejects inaccessible or different-project parent before insertion', async () => {
  mock.method(projectsRepository, 'findProjectForCompany', async () => project);
  const lookup = mock.method(projectsRepository, 'findPageForCompany', async () => null as ProjectPage | null);
  const insert = mock.method(projectsRepository, 'createPage', async () => page);
  const body = { parent_page_id: parentId };
  await assert.rejects(projectsService.createPage('project-a', 'company-a', null, body), { status: 404 });
  assert.deepEqual(lookup.mock.calls[0].arguments, [parentId, 'company-a']);
  lookup.mock.mockImplementation(async () => ({ ...page, id: parentId, project_id: 'project-b' }));
  await assert.rejects(projectsService.createPage('project-a', 'company-a', null, body), { status: 404 });
  lookup.mock.mockImplementation(async () => ({ ...page, id: parentId, company_id: 'company-b' }));
  await assert.rejects(projectsService.createPage('project-a', 'company-a', null, body), { status: 404 });
  assert.equal(insert.mock.calls.length, 0);
});

test('updatePage rejects self-parent and cross-project parents before mutation', async () => {
  const lookup = mock.method(projectsRepository, 'findPageForCompany', async (id: string) => id === pageId ? page : null as ProjectPage | null);
  const update = mock.method(projectsRepository, 'updatePage', async () => page);
  await assert.rejects(projectsService.updatePage(pageId, 'company-a', null, { parent_page_id: pageId }), { status: 400 });
  await assert.rejects(projectsService.updatePage(pageId, 'company-a', null, { parent_page_id: parentId }), { status: 404 });
  lookup.mock.mockImplementation(async (id: string) => id === pageId ? page : { ...page, id: parentId, project_id: 'project-b' });
  await assert.rejects(projectsService.updatePage(pageId, 'company-a', null, { parent_page_id: parentId }), { status: 404 });
  assert.equal(update.mock.calls.length, 0);
});

test('same-project parents and explicit null unparenting remain supported', async () => {
  mock.method(projectsRepository, 'findProjectForCompany', async () => project);
  const lookup = mock.method(projectsRepository, 'findPageForCompany', async (id: string) => ({ ...page, id }));
  const insert = mock.method(projectsRepository, 'createPage', async () => ({ ...page, parent_page_id: parentId }));
  const update = mock.method(projectsRepository, 'updatePage', async () => page);
  mock.method(activity, 'recordEvent', async () => {});
  await projectsService.createPage('project-a', 'company-a', null, { parent_page_id: parentId });
  await projectsService.updatePage(pageId, 'company-a', null, { parent_page_id: parentId });
  const lookupsBeforeNull = lookup.mock.calls.length;
  await projectsService.updatePage(pageId, 'company-a', null, { parent_page_id: null });
  assert.equal(lookup.mock.calls.length, lookupsBeforeNull + 1); // existing-page lookup only
  assert.equal(insert.mock.calls.length, 1);
  assert.equal(update.mock.calls.length, 2);
  assert.deepEqual(insert.mock.calls[0].arguments.slice(0, 3), ['company-a', 'project-a', null]);
  assert.equal(insert.mock.calls[0].arguments[3]?.parent_page_id, parentId);
  assert.deepEqual(update.mock.calls[0].arguments.slice(0, 2), [pageId, 'project-a']);
  assert.equal(update.mock.calls[0].arguments[2]?.parent_page_id, parentId);
  assert.deepEqual(update.mock.calls[1].arguments.slice(0, 2), [pageId, 'project-a']);
  assert.equal(update.mock.calls[1].arguments[2]?.parent_page_id, null);
});
