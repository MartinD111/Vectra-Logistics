import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiRequire = createRequire(path.join(root, 'apps/api/package.json'));
function findTests(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? findTests(target) : entry.name.endsWith('.test.ts') || entry.name.endsWith('.test.tsx') ? [target] : [];
  });
}
const testRoots = ['apps/workspaces/src', 'packages/ui/src'];
const filters = process.argv.slice(2);
const tests = testRoots
  .flatMap((dir) => findTests(path.join(root, dir)))
  .sort()
  .filter((file) => {
    const normalized = file.split(path.sep).join('/');
    return !filters.length || filters.some((filter) => normalized.includes(filter));
  });
if (!tests.length) throw new Error('No matching frontend tests.');
const result = spawnSync(process.execPath, ['--require', apiRequire.resolve('ts-node/register'), '--test', '--test-concurrency=4', ...tests], {
  cwd: root,
  env: {
    ...process.env,
    TS_NODE_PROJECT: path.join(root, 'apps/workspaces/tsconfig.json'),
    TS_NODE_COMPILER_OPTIONS: JSON.stringify({ module: 'commonjs', moduleResolution: 'node', jsx: 'react-jsx', target: 'es2022', incremental: false }),
  },
  stdio: 'inherit',
});
process.exitCode = result.status ?? 1;
