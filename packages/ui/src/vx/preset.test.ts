import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Structure, tokens.css parity and a real Tailwind compile probe for the shared preset.
// App config assertions live in preset.workspaces.test.ts.

/* eslint-disable @typescript-eslint/no-var-requires */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

const preset: Loose = require('../../../config/tailwind.preset.js');
const tokensCss = readFileSync(path.join(__dirname, 'tokens.css'), 'utf8');

const BASE = [
  'canvas', 'surface', 'surface-2', 'ink', 'ink-2', 'ink-3', 'line', 'line-strong',
  'accent', 'accent-fg', 'accent-soft', 'danger', 'danger-fg', 'scrim',
];
const ST_KEYS = ['open', 'assigned', 'transit', 'exception', 'delivered'];
const RISK_KEYS = ['g', 'a', 'r'];
const PARTS = ['fg', 'bg', 'dot'];

const EXPECTED_COLOR_KEYS: string[] = [
  ...BASE,
  ...ST_KEYS.flatMap((k) => PARTS.map((p) => 'st-' + k + '-' + p)),
  ...RISK_KEYS.flatMap((k) => PARTS.map((p) => 'risk-' + k + '-' + p)),
];

const ease = 'cubic-bezier(.2,0,0,1)';

test('legacy preset keys are still defined after the vx additions.', () => {
  assert.equal(preset.darkMode, 'class');
  const ext = preset.theme.extend;
  assert.ok(ext.colors.primary[600]);
  assert.ok(ext.colors.dark.card);
  assert.ok(ext.boxShadow.soft);
  assert.ok(ext.boxShadow['dark-soft']);
  assert.ok(ext.animation['fade-in']);
  assert.ok(ext.animation['slide-up']);
  assert.ok(ext.keyframes.fadeIn);
  assert.ok(ext.keyframes.slideUp);
});

test('colors.vx has exactly the 38 expected keys.', () => {
  assert.equal(EXPECTED_COLOR_KEYS.length, 38);
  const vx = preset.theme.extend.colors.vx;
  assert.ok(vx, 'colors.vx must exist');
  assert.deepStrictEqual(Object.keys(vx).sort(), [...EXPECTED_COLOR_KEYS].sort());
});

test('every colors.vx value is a plain var(--vx-NAME) string.', () => {
  const vx = preset.theme.extend.colors.vx;
  for (const key of EXPECTED_COLOR_KEYS) {
    assert.strictEqual(vx[key], 'var(--vx-' + key + ')', key);
  }
});

test('no colors.vx value uses an alpha-value placeholder or rgb triplet.', () => {
  const vx = preset.theme.extend.colors.vx;
  for (const value of Object.values(vx) as string[]) {
    assert.ok(!value.includes('<alpha-value>'), value);
    assert.ok(!value.includes('rgb('), value);
  }
});

test('every var(--vx-*) referenced by the preset is declared in tokens.css.', () => {
  const ext = preset.theme.extend;
  const serialized = JSON.stringify([ext.colors.vx, ext.borderRadius, ext.boxShadow]);
  const names = new Set<string>();
  for (const m of serialized.matchAll(/var\(--vx-([a-z0-9-]+)\)/g)) names.add(m[1]);
  assert.ok(names.size >= 38, 'expected many references, got ' + names.size);
  for (const name of names) {
    assert.ok(tokensCss.includes('--vx-' + name + ':'), 'tokens.css does not declare --vx-' + name);
  }
});

test('fontFamily.sans and mono start with the Geist CSS variables and keep fallbacks.', () => {
  const ff = preset.theme.extend.fontFamily;
  assert.equal(ff.sans[0], 'var(--font-geist-sans)');
  assert.equal(ff.mono[0], 'var(--font-geist-mono)');
  assert.ok(ff.sans.length >= 2);
  assert.ok(ff.mono.length >= 2);
});

test('fontSize has exactly the four vx sizes with size, line-height and letter-spacing.', () => {
  const fs = preset.theme.extend.fontSize;
  assert.deepStrictEqual(Object.keys(fs).sort(), ['vx-body', 'vx-display', 'vx-heading', 'vx-label']);
  assert.deepStrictEqual(fs['vx-body'], ['14px', { lineHeight: '1.5', letterSpacing: '0' }]);
  assert.deepStrictEqual(fs['vx-label'], ['12px', { lineHeight: '1.35', letterSpacing: '0.02em' }]);
  assert.deepStrictEqual(fs['vx-heading'], ['16px', { lineHeight: '1.3', letterSpacing: '-0.01em' }]);
  assert.deepStrictEqual(fs['vx-display'], ['24px', { lineHeight: '1.2', letterSpacing: '-0.02em' }]);
});

test('borderRadius and boxShadow map the vx radius and shadow tokens.', () => {
  const ext = preset.theme.extend;
  assert.strictEqual(ext.borderRadius['vx-sm'], 'var(--vx-r-sm)');
  assert.strictEqual(ext.borderRadius['vx-md'], 'var(--vx-r-md)');
  assert.strictEqual(ext.borderRadius['vx-lg'], 'var(--vx-r-lg)');
  assert.strictEqual(ext.borderRadius['vx-xl'], 'var(--vx-r-xl)');
  assert.strictEqual(ext.borderRadius['vx-full'], 'var(--vx-r-full)');
  assert.strictEqual(ext.boxShadow['vx-1'], 'var(--vx-sh-1)');
  assert.strictEqual(ext.boxShadow['vx-2'], 'var(--vx-sh-2)');
});

test('vx keyframe names in the preset equal the @keyframes names in tokens.css.', () => {
  const presetNames = Object.keys(preset.theme.extend.keyframes).filter((n) => n.startsWith('vx')).sort();
  const cssNames = [...tokensCss.matchAll(/@keyframes\s+(vx[A-Za-z0-9]+)/g)].map((m) => m[1]).sort();
  assert.equal(cssNames.length, 8);
  assert.deepStrictEqual(presetNames, cssNames);
});

test('the animation map has eight animate-vx utilities with the UI-SPEC durations.', () => {
  const anim = preset.theme.extend.animation;
  const keyframes = preset.theme.extend.keyframes;
  const expected: Record<string, string> = {
    'vx-fade-in': 'vxFadeIn 150ms ' + ease + ' both',
    'vx-slide-up': 'vxSlideUp 200ms ' + ease + ' both',
    'vx-slide-in-right': 'vxSlideInRight 240ms ' + ease + ' both',
    'vx-scale-in': 'vxScaleIn 180ms ' + ease + ' both',
    'vx-pulse': 'vxPulse 1.6s ease-in-out infinite',
    'vx-shimmer': 'vxShimmer 1.4s linear infinite',
    'vx-spin': 'vxSpin 0.8s linear infinite',
    'vx-sheet-up': 'vxSheetUp 240ms ' + ease + ' both',
  };
  const vxKeys = Object.keys(anim).filter((k) => k.startsWith('vx-')).sort();
  assert.deepStrictEqual(vxKeys, Object.keys(expected).sort());
  for (const [key, value] of Object.entries(expected)) {
    assert.strictEqual(anim[key], value, key);
    assert.ok(keyframes[anim[key].split(' ')[0]], 'missing keyframe for ' + key);
  }
});

test('the real Tailwind engine emits CSS for vx utilities and keeps legacy utilities.', async () => {
  const postcss = require('postcss');
  const tailwindcss = require('tailwindcss');
  const PROBE =
    'bg-vx-canvas text-vx-ink border-vx-line text-vx-st-transit-fg bg-vx-risk-r-bg text-vx-body font-mono font-sans ' +
    'animate-vx-fade-in animate-vx-slide-in-right rounded-vx-md shadow-vx-2 focus-visible:outline-vx-accent ' +
    'bg-primary-600 animate-fade-in shadow-soft';
  const config = { ...preset, content: [{ raw: PROBE, extension: 'html' }] };
  const result = await postcss([tailwindcss(config)]).process('@tailwind utilities;', { from: undefined });
  const css: string = result.css.replace(/\s+/g, ' ');
  for (const expected of [
    'var(--vx-canvas)',
    'var(--vx-ink)',
    'var(--vx-st-transit-fg)',
    'font-family: var(--font-geist-mono)',
    'vxFadeIn',
    '@keyframes vxSlideInRight',
    'var(--vx-r-md)',
    'var(--vx-sh-2)',
    '@keyframes fadeIn',
    '.shadow-soft',
  ]) {
    assert.ok(css.includes(expected), 'compiled CSS is missing: ' + expected);
  }
});
