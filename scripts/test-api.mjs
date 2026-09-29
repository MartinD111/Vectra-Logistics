import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';

const root = fileURLToPath(new URL('../', import.meta.url));
const envPath = path.join(root, '.env.test.local');
if (!existsSync(envPath)) {
  console.error('Run npm run test:setup first. API tests require an isolated database.');
  process.exit(1);
}
const config = dotenv.parse(readFileSync(envPath));
const database = new URL(config.DATABASE_URL || 'postgres://invalid');
if (database.pathname !== '/vectra_test' || !['localhost', '127.0.0.1'].includes(database.hostname)) {
  console.error('Refusing to run tests outside the local vectra_test database.');
  process.exit(1);
}
const api = path.join(root, 'apps/api');
function findTests(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? findTests(target) : entry.name.endsWith('.test.ts') ? [target] : [];
  });
}
const filters = process.argv.slice(2);
const tests = findTests(path.join(api, 'src')).sort().filter((file) => !filters.length || filters.some((filter) => file.includes(filter)));
if (!tests.length) throw new Error('No matching API tests.');
console.log(`Running ${tests.length} API test files against the isolated validation database.`);
const result = spawnSync(process.execPath, ['--require', 'ts-node/register', '--test', '--test-concurrency=4', ...tests], {
  cwd: api, env: { ...process.env, ...config }, stdio: 'inherit',
});
process.exitCode = result.status ?? 1;
