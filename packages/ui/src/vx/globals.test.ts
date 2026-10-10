import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// File-text assertions over the three app globals.css files and the shared base. CSS is read with
// fs and never imported (the ts-node test runner has no CSS loader).

const repoRoot = path.resolve(__dirname, '../../../..');
const TOKENS_IMPORT = "@import '@vectra/ui/src/vx/tokens.css'";
const APPS = ['workspaces', 'cmr', 'marketplace'] as const;

function read(relative: string): string {
  return readFileSync(path.join(repoRoot, relative), 'utf8');
}

function appGlobals(app: string): string {
  return read(`apps/${app}/src/app/globals.css`);
}

function firstStatement(css: string): string {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const end = stripped.indexOf(';');
  return (end === -1 ? stripped : stripped.slice(0, end)).trim();
}

for (const app of APPS) {
  test(`${app} globals.css starts with the tokens import`, () => {
    assert.equal(firstStatement(appGlobals(app)), TOKENS_IMPORT);
  });
}

test('workspaces imports tokens before @tailwind base', () => {
  const css = appGlobals('workspaces');
  const tokens = css.indexOf(TOKENS_IMPORT);
  const base = css.indexOf('@tailwind base');
  assert.ok(tokens >= 0, 'tokens import present');
  assert.ok(base >= 0, '@tailwind base present');
  assert.ok(tokens < base, 'tokens import precedes @tailwind base');
});

for (const app of ['cmr', 'marketplace'] as const) {
  test(`${app} imports tokens before the shared base`, () => {
    const css = appGlobals(app);
    const tokens = css.indexOf(TOKENS_IMPORT);
    const shared = css.indexOf("@import '@vectra/config/globals.css'");
    assert.ok(shared >= 0, 'shared base import still present');
    assert.ok(tokens >= 0 && tokens < shared, 'tokens import precedes shared base import');
  });
}

test('shared base body rule sets antialiased font smoothing', () => {
  assert.match(read('packages/config/globals.css'), /body\s*\{[^}]*-webkit-font-smoothing:\s*antialiased/);
});

test('legacy workspaces styles are not removed', () => {
  const css = appGlobals('workspaces');
  assert.ok(css.includes('--workspace-canvas'));
  assert.ok(css.includes('body.workspace-app'));
  assert.ok(css.includes('.saas-'));
});

test('legacy shared base styles are not removed', () => {
  const css = read('packages/config/globals.css');
  assert.ok(css.includes('.saas-card'));
  assert.ok(css.includes('@layer components'));
});

test('tokens.css is a plain leaf file without @import', () => {
  assert.ok(!read('packages/ui/src/vx/tokens.css').includes('@import'));
});
