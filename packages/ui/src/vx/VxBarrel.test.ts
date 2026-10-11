import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const barrel = require('./index') as Record<string, unknown>;

const INVENTORY = [
  'VxButton', 'VxIconButton', 'VxInput', 'VxSearchInput', 'VxSelect', 'VxSwitch', 'VxTabs',
  'VxBadge', 'VxStatusPill', 'VxRiskBadge', 'VxMeter', 'VxCard', 'VxKpiTile', 'VxDrawer',
  'VxDialog', 'VxTooltip', 'VxKbd', 'VxAvatar', 'VxEmptyState', 'VxSkeleton', 'VxSheet',
  'VxMenu', 'VxCommandPalette',
];

test('the vx barrel exports all 23 inventory components', () => {
  assert.equal(INVENTORY.length, 23);
  for (const name of INVENTORY) {
    const kind = typeof barrel[name];
    assert.ok(kind === 'function' || kind === 'object', `${name} is ${kind}`);
  }
});

test('the vx barrel exports the risk helpers', () => {
  assert.equal(typeof barrel.riskTier, 'function');
  assert.equal(typeof barrel.meterPercent, 'function');
});

test('the vx barrel does not reference css and hides overlay internals', () => {
  const text = readFileSync(path.join(__dirname, 'index.ts'), 'utf8');
  assert.ok(!text.includes('.css'));
  for (const hidden of ['useOverlayBehavior', 'overlayStack', './guards']) assert.ok(!text.includes(hidden), hidden);
});

test('the package root re-exports vx and keeps existing exports', () => {
  const text = readFileSync(path.join(__dirname, '..', 'index.ts'), 'utf8');
  assert.ok(text.includes("export * from './vx'"));
  for (const keep of ['Navbar', 'AppProviders', 'AppSwitcher', 'appUrls', 'VxI18nProvider']) assert.ok(text.includes(keep), keep);
});
