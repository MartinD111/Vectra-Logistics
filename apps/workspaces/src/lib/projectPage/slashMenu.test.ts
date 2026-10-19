import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE_BLOCK_REGISTRY } from './blocks';

type LoadParent = { filename?: string } | null;
type ModuleApi = {
  _load: (request: string, parent: LoadParent, isMain: boolean) => unknown;
};

const moduleApi = require('node:module') as ModuleApi;
const originalLoad = moduleApi._load;
const pageBlockRegistry = {
  list: () => PAGE_BLOCK_REGISTRY.map((definition) => ({
    key: definition.kind,
    group: definition.group,
    title: definition.title,
    description: definition.description,
    icon: definition.icon,
    available: definition.available,
    create: definition.create,
  })),
};

moduleApi._load = function loadSlashMenuDependencies(request, parent, isMain) {
  const parentFilename = parent?.filename?.replace(/\\/g, '/') ?? '';
  if (parentFilename.endsWith('/lib/projectPage/slashMenu.ts') && request === './registry') {
    return { pageBlockRegistry };
  }
  if (parentFilename.endsWith('/lib/projectPage/slashMenu.ts') && request === '@/lib/workspaceEngine') {
    return originalLoad.call(this, '../workspaceEngine/palette', parent, isMain);
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { buildSlashMenuItems, filterSlashMenuItems, isNestableItem } = require('./slashMenu') as typeof import('./slashMenu');
moduleApi._load = originalLoad;

test('slash search exposes the maintained Kanban board, not the legacy block', () => {
  const matches = filterSlashMenuItems(buildSlashMenuItems(), 'kanban');
  const board = matches.find((item) => item.kind === 'collection-view');

  assert.equal(board?.title, 'Kanban board');
  assert.equal(board?.create().kind, 'collection-view');
  assert.equal(matches.some((item) => item.kind === 'kanban'), false);
});

test('AI slash entry is an explicit top-level host action, never a persisted or nested block', () => {
  assert.equal(buildSlashMenuItems().some(item => item.action === 'ask-ai'), false);
  const action = filterSlashMenuItems(buildSlashMenuItems({ includeAi: true }), 'describe').find(item => item.action === 'ask-ai');
  assert.ok(action);
  assert.equal(isNestableItem(action), false);
  assert.throws(() => action.create(), /Review/);
});
