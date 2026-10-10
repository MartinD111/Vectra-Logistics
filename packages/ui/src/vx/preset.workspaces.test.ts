import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Text assertions over the three app tailwind configs (they are TypeScript with ESM imports, so they
// are read as text rather than loaded).

const ROOT = path.resolve(__dirname, '../../../..');

function read(app: string): string {
  return readFileSync(path.join(ROOT, 'apps', app, 'tailwind.config.ts'), 'utf8');
}

test('the workspaces config imports the shared preset and lists it in presets.', () => {
  const src = read('workspaces');
  assert.ok(src.includes("from '@vectra/config/tailwind.preset.js'"));
  assert.ok(src.includes('presets: [sharedPreset'));
});

test('the workspaces config keeps every content glob.', () => {
  const src = read('workspaces');
  for (const glob of [
    './src/pages/',
    './src/components/',
    './src/app/',
    'packages/ui/src',
    'packages/auth/src',
    'packages/data/src',
  ]) {
    assert.ok(src.includes(glob), 'missing content glob: ' + glob);
  }
});

test('the workspaces config no longer duplicates the colour scale or keyframes.', () => {
  const src = read('workspaces');
  assert.ok(!src.includes('primary:'));
  assert.ok(!src.includes('keyframes:'));
});

test('the cmr and marketplace configs use the preset and scan packages/ui/src.', () => {
  for (const app of ['cmr', 'marketplace']) {
    const src = read(app);
    assert.ok(src.includes('presets:'), app + ' must use presets');
    assert.ok(src.includes('packages/ui/src'), app + ' must scan packages/ui/src');
  }
});
