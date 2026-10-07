import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'tsconfig-paths';

register({
  baseUrl: `${process.cwd()}/apps/workspaces`,
  paths: { '@/*': ['src/*'] },
});

const { projectActivityQueryKey } = require('./useProjects') as typeof import('./useProjects');

test('activity query keys distinguish different response limits', () => {
  assert.notDeepEqual(
    projectActivityQueryKey('project-a', 20),
    projectActivityQueryKey('project-a', 100),
  );
});
