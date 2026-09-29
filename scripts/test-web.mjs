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
    return entry.isDirectory() ? findTests(target) : entry.name.endsWith('.test.ts') ? [target] : [];
  });
}
const filters = process.argv.slice(2);
const tests = findTests(path.join(root, 'apps/workspaces/src')).sort().filter((file) => !filters.length || filters.some((filter) => file.includes(filter)));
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
