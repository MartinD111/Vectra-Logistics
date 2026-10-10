import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// VX-REF filesystem smoke test. The prototype Vectra.dc.html is treated as untrusted data and is
// only checked for existence and size here; it is never read as code, imported or rendered.

const ROOT = path.resolve(__dirname, '../../../..');
const DOCS = path.join(ROOT, 'docs/design/redesign-2026-10');
const PROTOTYPE = path.join(DOCS, 'Vectra.dc.html');
const AUDIT = path.join(DOCS, 'TOKEN-AUDIT.md');
const prototypeExists = existsSync(PROTOTYPE);

function read(file: string): string {
  return readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

test('docs folder has the README, token audit and assets folder', () => {
  assert.ok(existsSync(path.join(DOCS, 'README.md')), 'README.md missing');
  assert.ok(existsSync(AUDIT), 'TOKEN-AUDIT.md missing');
  const assets = path.join(DOCS, 'assets');
  assert.ok(existsSync(assets) && statSync(assets).isDirectory(), 'assets/ must be a directory');
});

test('README states the read-only rule and maps phases 97.2 through 97.13', () => {
  const readme = read(path.join(DOCS, 'README.md'));
  assert.ok(readme.includes('READ-ONLY'), 'README must contain READ-ONLY');
  for (let n = 2; n <= 13; n += 1) {
    assert.ok(new RegExp(`\\|\\s*97\\.${n}\\s*\\|`).test(readme), `README is missing a row for phase 97.${n}`);
  }
});

test('prototype Vectra.dc.html is committed (VX-REF)', { todo: prototypeExists ? false : 'Vectra.dc.html not supplied (deferred)' }, () => {
  assert.ok(prototypeExists, 'Vectra.dc.html missing');
  assert.ok(statSync(PROTOTYPE).size > 0, 'Vectra.dc.html is empty');
});

test('TOKEN-AUDIT status is coherent with prototype presence', () => {
  const firstLine = read(AUDIT).split('\n')[0];
  if (prototypeExists) {
    assert.match(firstLine, /^Status: RECONCILED/, 'prototype is present: audit must be RECONCILED');
  } else {
    assert.match(firstLine, /^Status: BLOCKED/, 'prototype is missing: audit must be BLOCKED');
  }
});

test('TOKEN-AUDIT generated section has the measured ratios and the copy inventory', () => {
  const audit = read(AUDIT);
  const begin = audit.indexOf('<!-- BEGIN GENERATED -->');
  const end = audit.indexOf('<!-- END GENERATED -->');
  assert.ok(begin >= 0 && end > begin, 'generated markers missing or out of order');
  const generated = audit.slice(begin, end);
  assert.ok(generated.includes('### Copy strings'), 'Copy strings heading missing');
  assert.ok(generated.includes('Measured ratios'), 'Measured ratios heading missing');
});

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next') continue;
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(target, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(target);
  }
}

test('no application source imports from docs/', () => {
  const roots = [path.join(ROOT, 'packages/ui/src')];
  const appsDir = path.join(ROOT, 'apps');
  for (const app of readdirSync(appsDir, { withFileTypes: true })) {
    const src = path.join(appsDir, app.name, 'src');
    if (app.isDirectory() && existsSync(src)) roots.push(src);
  }
  const files: string[] = [];
  for (const dir of roots) walk(dir, files);
  const self = path.resolve(__filename);
  const offenders: string[] = [];
  for (const file of files) {
    if (path.resolve(file).replace(/\.js$/, '.ts') === self || path.resolve(file) === self) continue;
    const importLines = read(file)
      .split('\n')
      .filter((line) => /\b(import|require|from)\b/.test(line) && line.includes('docs/design'));
    if (importLines.length) offenders.push(path.relative(ROOT, file));
  }
  assert.deepEqual(offenders, [], `files import from docs/design: ${offenders.join(', ')}`);
});
