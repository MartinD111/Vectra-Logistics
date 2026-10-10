// Type-checks packages/ui and fails only on errors under src/vx or src/i18n.
// Pre-existing errors elsewhere in packages/ui are reported as baseline but do not fail the run.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

const result = spawnSync('npx', ['tsc', '--noEmit', '--incremental', 'false', '-p', 'packages/ui/tsconfig.json'], {
  cwd: root,
  encoding: 'utf8',
  shell: process.platform === 'win32',
  maxBuffer: 64 * 1024 * 1024,
});

if (result.error || result.status === null) {
  console.error(`ui typecheck: tsc did not run to completion (${result.error ? result.error.message : 'signal ' + result.signal})`);
  process.exit(1);
}

const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.replace(/\\/g, '/');
if (/error TS(?:5|6)\d+/.test(output)) {
  console.error('ui typecheck: tsc reported a config or option error');
  console.error(output);
  process.exit(1);
}

const errorLines = output.split('\n').filter((line) => /error TS\d+/.test(line));
const inScope = errorLines.filter((line) => /packages\/ui\/src\/(?:vx|i18n)\//.test(line) || /^src\/(?:vx|i18n)\//.test(line.trim()));

console.log(`ui typecheck: ${errorLines.length} error line(s) total, ${inScope.length} under packages/ui/src/vx or packages/ui/src/i18n`);
if (inScope.length > 0) {
  for (const line of inScope) console.error(line);
  process.exit(1);
}
if (errorLines.length > 0) {
  console.log('ui typecheck: errors outside vx/i18n are baseline and do not fail this check');
}
process.exit(0);
