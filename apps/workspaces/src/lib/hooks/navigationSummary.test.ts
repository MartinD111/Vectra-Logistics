import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import { hashKey, QueryClient } from '@tanstack/react-query';

// Capture actual hook options without React/browser/server dependencies.
test('summary hook separates companies; all scoped mutations refresh metadata except canvas-only autosave', async () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load;
  let companyId: string | null = 'company-a';
  const invalidated: readonly unknown[][] = [];
  const qc = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  qc.invalidateQueries = async ({ queryKey } = {}) => { if (queryKey) (invalidated as unknown[][]).push([...queryKey]); };
  const page = { id: 'page', title: 'Title', company_id: 'company-a', project_id: 'p', config: { version: 1, blocks: [] } };
  let override: Record<string, unknown> = {};
  const api = new Proxy({
    navigationSummary: async () => ({ projects: [], programs: [], pages: [], folders: [] }),
    getPage: async () => ({ ...page, ...override }),
    updatePage: async (_id: string, patch: unknown) => ({ ...page, ...patch as object, ...override }),
  }, {
    get: (target, key) => key in target ? target[key as keyof typeof target] : async () => ({ project_id: 'p' }),
  });
  loader._load = (name, parent, main) => {
    if (name === '@tanstack/react-query') return { hashKey, useQuery: (options: unknown) => options, useMutation: (options: unknown) => options, useQueryClient: () => qc };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { company_id: companyId } }) };
    if (name === '@/lib/api/projects.api') return { projectsApi: api };
    if (name === '@/lib/api/folders.api') return { foldersApi: api };
    if (name === '@vectra/auth') return { sessionIdentity: () => companyId };
    if (name === './useSessionMutation') return { useSessionMutation: (options: unknown) => options };
    if (name === 'react') return { useRef: (value: unknown) => ({ current: value }) };
    return original(name, parent, main);
  };
  try {
    const projects = require('./useProjects');
    const pages = require('./useProjectPages');
    const folders = require('./useFolders');
    assert.deepEqual(projects.useNavigationSummary().queryKey, ['navigation-summary', 'company-a', 'company-a']);
    companyId = 'company-b';
    assert.deepEqual(projects.useNavigationSummary().queryKey, ['navigation-summary', 'company-b', 'company-b']);
    companyId = null;
    assert.equal(projects.useNavigationSummary().enabled, false);
    companyId = 'company-a';
    for (const hook of [projects.useUpdateProgram, projects.useUpdateProject, projects.useCreateProject, projects.useCreateProgram, projects.useDeleteProject, projects.useArchiveProject, projects.useUnarchiveProject, pages.useCreateProjectPage, pages.useDeleteProjectPage]) {
      (invalidated as unknown[][]).length = 0;
      hook('p').onSuccess({ project_id: 'p' });
      assert.ok(invalidated.some(key => key[0] === 'navigation-summary'));
    }
    for (const name of ['useCreateFolder', 'useUpdateFolder', 'useMoveFolder', 'useDeleteFolder', 'useArchiveFolder', 'useUnarchiveFolder', 'useReorderTree', 'useMoveTreeNode']) {
      (invalidated as unknown[][]).length = 0;
      folders[name]().onSuccess();
      assert.ok(invalidated.some(key => key[0] === 'navigation-summary'), name);
    }
    const update = pages.useUpdateProjectPage('page', 'p');
    const read = pages.useProjectPage('page');
    assert.equal(read.refetchOnMount, 'always');
    override = { company_id: 'company-b' };
    await assert.rejects(read.queryFn(), /Unexpected page/);
    await assert.rejects(update.mutationFn({ title: 'Lost' }), /did not match/);
    const config = { version: 1, blocks: [{ id: 'block', text: 'Keep me' }] };
    override = { config: page.config };
    await assert.rejects(update.mutationFn({ config }), /did not match/);
    override = { config: { blocks: [{ text: 'Keep me', id: 'block' }], version: 1 } };
    const reordered = await update.mutationFn({ config });
    let finishRead!: () => void;
    const oldRead = qc.fetchQuery({ queryKey: read.queryKey, queryFn: () =>
      new Promise(resolve => { finishRead = () => resolve(page); }) }).catch(() => undefined);
    update.onSuccess(reordered);
    finishRead(); await oldRead;
    assert.deepEqual(qc.getQueryData(read.queryKey), reordered);
    override = {};
    (invalidated as unknown[][]).length = 0;
    const canvasResult = await update.mutationFn({ config: { blocks: [] } });
    assert.equal(canvasResult.id, 'page'); // Public mutation result remains a page.
    update.onSuccess(canvasResult);
    assert.ok(!invalidated.some(key => key[0] === 'navigation-summary'));
    const titleResult = await update.mutationFn({ title: 'Renamed' });
    update.onSuccess(titleResult);
    assert.ok(invalidated.some(key => key[0] === 'navigation-summary'));
  } finally { loader._load = original; }
});
