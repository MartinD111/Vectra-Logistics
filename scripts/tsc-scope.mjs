// Scoped typecheck wrapper. Fails when tsc crashes, reports config errors, never loads the
// files under test (--require) or reports an error line that matches --scope.
// Usage: node scripts/tsc-scope.mjs --project <tsconfig> --scope <regex> [--require <substring>]...
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

function fail(reason) {
  console.error(`tsc-scope: FAIL ${reason}`);
  process.exit(1);
}

const args = process.argv.slice(2);
let project = '';
let scope = '';
const required = [];
for (let i = 0; i < args.length; i += 2) {
  const flag = args[i];
  const value = args[i + 1];
  if (value === undefined) fail(`missing value for ${flag}`);
  if (flag === '--project') project = value;
  else if (flag === '--scope') scope = value;
  else if (flag === '--require') required.push(value.replace(/\\/g, '/'));
  else fail(`unknown argument ${flag}`);
}
if (!project || !scope) fail('--project and --scope are required');

let scopeRe;
try {
  scopeRe = new RegExp(scope);
} catch {
  fail(`invalid --scope regex ${scope}`);
}

let tscBin;
try {
  tscBin = createRequire(import.meta.url).resolve('typescript/bin/tsc');
} catch {
  fail('could not resolve typescript/bin/tsc');
}

const result = spawnSync(process.execPath, [tscBin, '--noEmit', '--incremental', 'false', '--listFiles', '-p', project], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (result.error || result.status === null) fail(`tsc did not run to completion (${result.error ? result.error.message : 'signal ' + result.signal})`);

const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.replace(/\\/g, '/');
if (output.includes('error TS5') || output.includes('error TS6')) fail('tsc reported a config or option error');

const lines = output.split('\n');
const errorLines = lines.filter((line) => /error TS\d+/.test(line));
const listed = lines.filter((line) => /^\/|^[A-Za-z]:\//.test(line.trim()));
for (const marker of required) {
  if (!listed.some((line) => line.includes(marker))) fail(`tsc never loaded ${marker}`);
}
const inScope = errorLines.filter((line) => scopeRe.test(line));
if (inScope.length > 0) {
  for (const line of inScope) console.error(line);
  fail(`${inScope.length} error line(s) in scope`);
}
console.log(`tsc-scope: ran, ${listed.length} file(s) listed, ${errorLines.length} error line(s) total, 0 in scope`);
