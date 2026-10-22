import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { discoverWebTests } from './test-web.mjs';

const runner = new URL('./test-web.mjs', import.meta.url).href;
const roots = ['apps/workspaces/src', 'packages/ui/src', 'apps/marketplace/src', 'apps/cmr/src'];

function fixture(t, failingSurface) {
  const root = mkdtempSync(path.join(tmpdir(), 'vectra-web-runner-'));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(tmpdir()));
    assert.ok(path.basename(root).startsWith('vectra-web-runner-'));
    rmSync(root, { recursive: true, force: true });
  });
  for (const [index, directory] of roots.entries()) {
    mkdirSync(path.join(root, directory, 'nested'), { recursive: true });
    const extension = index % 2 ? 'tsx' : 'ts';
    writeFileSync(path.join(root, directory, 'nested', `surface-${index}.test.${extension}`), `
      import assert from 'node:assert/strict';
      import { test } from 'node:test';
      import type { Expected } from 'suite-config';
      test('surface ${index}', () => {
        const value: Expected = ${index};
        assert.equal(value, ${failingSurface === index ? -1 : index});
      });
    `);
    writeFileSync(path.join(root, directory, 'not-a-test.ts'), 'invalid unselected source');
  }
  for (const app of ['workspaces', 'marketplace', 'cmr']) {
    // Each app must load its own config: only its corresponding test literal is accepted.
    writeFileSync(path.join(root, 'apps', app, 'tsconfig.json'), JSON.stringify({
      compilerOptions: { strict: true, esModuleInterop: true, types: ['node'],
        baseUrl: '.', paths: { 'suite-config': ['./suite-config.d.ts'] },
        typeRoots: [fileURLToPath(new URL('../node_modules/@types/', import.meta.url))] },
    }));
    writeFileSync(path.join(root, 'apps', app, 'suite-config.d.ts'),
      `export type Expected = ${app === 'workspaces' ? '0 | 1' : app === 'marketplace' ? '2' : '3'};`);
  }
  return root;
}

function run(rootDirectory, filters = [], list = false) {
  const env = { ...process.env };
  // A subprocess test runner must not inherit the parent node:test worker marker.
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { runWebTests } from ${JSON.stringify(runner)};
    process.exitCode = runWebTests(${JSON.stringify({ rootDirectory, filters, list })});
  `], { encoding: 'utf8', timeout: 60000, env });
}

test('default inventory recursively includes all frontends and shared UI, with TS and TSX filters', (t) => {
  const root = fixture(t);
  const inventory = discoverWebTests(root).flatMap((suite) => suite.tests);
  assert.equal(inventory.length, 4);
  for (const directory of roots) assert.ok(inventory.some((file) => file.startsWith(path.join(root, directory))));
  const listed = run(root, [], true);
  assert.equal(listed.status, 0, listed.stderr);
  assert.equal(listed.stdout.trim().split(/\r?\n/).length, 4);
  assert.equal(discoverWebTests(root, ['surface-1', 'surface-3']).flatMap((suite) => suite.tests).length, 2);
  const selected = run(root, ['surface-3']);
  assert.equal(selected.status, 0, selected.stdout + selected.stderr);
  assert.match(selected.stdout, /surface 3/);
  assert.doesNotMatch(selected.stdout, /surface [012]/);
  assert.equal(run(root, ['missing']).status, 1);
});

for (const [surface, name] of [[2, 'Marketplace'], [3, 'CMR']]) {
  test(`${name} failure makes the combined command fail without concealing other suites`, (t) => {
    const result = run(fixture(t, surface));
    assert.equal(result.status, 1, result.stdout + result.stderr);
    for (let index = 0; index < 4; index += 1) assert.match(result.stdout, new RegExp(`surface ${index}`));
    assert.match(result.stdout + result.stderr, /AssertionError/);
  });
}
