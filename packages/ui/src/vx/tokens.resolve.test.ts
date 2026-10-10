import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// The resolver is a CommonJS dev script (scripts/lib/vx-tokens.cjs). It loads culori with a native
// dynamic import, so culori never reaches an app bundle.

interface CuloriColorLike {
  mode: string;
  alpha?: number;
  l?: number;
  h?: number;
}
interface TokenContext {
  colors: Record<string, CuloriColorLike>;
  declaredAtShell: string[];
}
interface CuloriLike {
  parse: unknown;
  converter: (mode: string) => (color: CuloriColorLike) => CuloriColorLike;
  wcagContrast: unknown;
  clampChroma: unknown;
  formatHex: unknown;
  interpolate: unknown;
}
interface VxTokensModule {
  loadCulori: () => Promise<CuloriLike>;
  loadVxTokens: (css: string) => Promise<{ contexts: Record<string, TokenContext> }>;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const vx = require('../../../../scripts/lib/vx-tokens.cjs') as VxTokensModule;
const tokensCss = readFileSync(path.join(__dirname, 'tokens.css'), 'utf8');

async function hueOf(color: CuloriColorLike): Promise<number> {
  const culori = await vx.loadCulori();
  const h = culori.converter('oklch')(color).h;
  assert.ok(typeof h === 'number', 'colour has no hue');
  return h;
}

function assertNear(actual: number, expected: number, tolerance: number, label: string): void {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);
}

test('culori loads through loadCulori and exposes parse, converter, wcagContrast, clampChroma, formatHex and interpolate', async () => {
  const culori = await vx.loadCulori();
  for (const name of ['parse', 'converter', 'wcagContrast', 'clampChroma', 'formatHex', 'interpolate'] as const) {
    assert.equal(typeof culori[name], 'function', `${name} is not a function`);
  }
});

test('the workspace accent hue follows data-ws in the light theme', async () => {
  const { contexts } = await vx.loadVxTokens(tokensCss);
  assertNear(await hueOf(contexts['light:dispatcher'].colors['--vx-accent']), 245, 1, 'dispatcher');
  assertNear(await hueOf(contexts['light:spedition'].colors['--vx-accent']), 295, 1, 'spedition');
  assertNear(await hueOf(contexts['light:delivery'].colors['--vx-accent']), 40, 1, 'delivery');
});

test('the derived accent-soft token follows data-ws with the per-theme alpha', async () => {
  const { contexts } = await vx.loadVxTokens(tokensCss);
  const light = contexts['light:spedition'].colors['--vx-accent-soft'];
  assertNear(await hueOf(light), 295, 1, 'light spedition soft hue');
  assertNear(light.alpha ?? 1, 0.12, 0.0001, 'light spedition soft alpha');
  const dark = contexts['dark:delivery'].colors['--vx-accent-soft'];
  assertNear(await hueOf(dark), 40, 1, 'dark delivery soft hue');
  assertNear(dark.alpha ?? 1, 0.18, 0.0001, 'dark delivery soft alpha');
});

test('a derived token declared only under :root keeps the dispatcher hue under spedition (Pitfall 2 model)', async () => {
  const css = `
    :root {
      --vx-accent: oklch(0.54 0.17 245);
      --vx-accent-soft: color-mix(in oklch, var(--vx-accent) 12%, transparent);
    }
    [data-ws="spedition"] { --vx-accent: oklch(0.56 0.18 295); }
    .dark { --vx-accent: oklch(0.66 0.17 245); }
  `;
  const { contexts } = await vx.loadVxTokens(css);
  assertNear(await hueOf(contexts['light:spedition'].colors['--vx-accent']), 295, 1, 'accent');
  assertNear(await hueOf(contexts['light:spedition'].colors['--vx-accent-soft']), 245, 1, 'soft');
});

test('accent-fg is ink in dark and white in light', async () => {
  const { contexts } = await vx.loadVxTokens(tokensCss);
  const culori = await vx.loadCulori();
  const formatHex = culori.formatHex as (c: CuloriColorLike) => string;
  assert.equal(formatHex(contexts['dark:delivery'].colors['--vx-accent-fg']).toUpperCase(), '#0E1726');
  assert.equal(formatHex(contexts['light:dispatcher'].colors['--vx-accent-fg']).toUpperCase(), '#FFFFFF');
});

test('the dark canvas is #0E1726 and ink-2 differs between themes', async () => {
  const { contexts } = await vx.loadVxTokens(tokensCss);
  const culori = await vx.loadCulori();
  const formatHex = culori.formatHex as (c: CuloriColorLike) => string;
  assert.equal(formatHex(contexts['dark:none'].colors['--vx-canvas']).toUpperCase(), '#0E1726');
  assert.notEqual(
    formatHex(contexts['dark:none'].colors['--vx-ink-2']),
    formatHex(contexts['light:none'].colors['--vx-ink-2']),
  );
});

test('color-mix in oklch resolves between its two endpoints', async () => {
  const css = ':root { --vx-a: color-mix(in oklch, #000000 25%, #FFFFFF); }';
  const { contexts } = await vx.loadVxTokens(css);
  const culori = await vx.loadCulori();
  const l = culori.converter('oklch')(contexts['light:none'].colors['--vx-a']).l;
  assert.ok(typeof l === 'number' && l > 0 && l < 1, `lightness ${String(l)} is not strictly between 0 and 1`);
});

test('declaredAtShell lists the accent tokens declared for a workspace shell', async () => {
  const { contexts } = await vx.loadVxTokens(tokensCss);
  const declared = contexts['light:spedition'].declaredAtShell;
  assert.ok(declared.includes('--vx-accent'), 'accent missing');
  assert.ok(declared.includes('--vx-accent-soft'), 'accent-soft missing');
});
