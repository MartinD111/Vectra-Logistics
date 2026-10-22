import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiRequire = createRequire(path.join(root, 'apps/api/package.json'));
const suites = [
  { name: 'Workspaces / shared UI', roots: ['apps/workspaces/src', 'packages/ui/src'], project: 'apps/workspaces/tsconfig.json' },
  { name: 'Marketplace', roots: ['apps/marketplace/src'], project: 'apps/marketplace/tsconfig.json' },
  { name: 'CMR', roots: ['apps/cmr/src'], project: 'apps/cmr/tsconfig.json' },
];

function findTests(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? findTests(target) : entry.name.endsWith('.test.ts') || entry.name.endsWith('.test.tsx') ? [target] : [];
  });
}
export function discoverWebTests(rootDirectory = root, filters = []) {
  return suites.map((suite) => ({
    ...suite,
    tests: suite.roots.flatMap((dir) => findTests(path.join(rootDirectory, dir))).sort().filter((file) => {
      const normalized = path.relative(rootDirectory, file).split(path.sep).join('/');
      return !filters.length || filters.some((filter) => normalized.includes(filter));
    }),
  }));
}

export function runWebTests({ rootDirectory = root, filters = [], list = false } = {}) {
  const selected = discoverWebTests(rootDirectory, filters).filter((suite) => suite.tests.length);
  if (!selected.length) {
    console.error('No matching frontend tests.');
    return 1;
  }
  let status = 0;
  for (const suite of selected) {
    if (list) {
      for (const file of suite.tests) console.log(path.relative(rootDirectory, file).split(path.sep).join('/'));
      continue;
    }
    console.log(`Running ${suite.tests.length} ${suite.name} test files.`);
    const result = spawnSync(process.execPath, ['--require', apiRequire.resolve('ts-node/register'), '--test', '--test-concurrency=4', ...suite.tests], {
      cwd: rootDirectory,
      env: {
        ...process.env,
        TS_NODE_PROJECT: path.join(rootDirectory, suite.project),
        TS_NODE_COMPILER_OPTIONS: JSON.stringify({ module: 'commonjs', moduleResolution: 'node', jsx: 'react-jsx', target: 'es2022', incremental: false }),
      },
      stdio: 'inherit',
    });
    if (result.error) console.error(`Unable to run ${suite.name} tests: ${result.error.message}`);
    if (result.status !== 0) status = 1;
  }
  return status;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  process.exitCode = runWebTests({
    filters: args.filter((arg) => arg !== '--list'),
    list: args.includes('--list'),
  });
}
