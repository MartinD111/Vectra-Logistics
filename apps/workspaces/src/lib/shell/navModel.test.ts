import assert from 'node:assert/strict';
import { test } from 'node:test';
import { en } from '@vectra/ui/src/i18n/en';
import { EXTRAS, NAV, landingPath, splitForMobileDock, visibleNav } from './navModel';

type Kind = 'dispatcher' | 'spedition' | 'delivery';
const keys = (kind: Kind, enabled: string[]) => visibleNav(kind, enabled).map((i) => i.key);

test('dispatcher nav hides module-gated items', () => {
  assert.deepEqual(keys('dispatcher', []), ['today', 'tower', 'projects']);
  assert.deepEqual(keys('dispatcher', ['records', 'fleet', 'programs', 'automations']), [
    'today', 'tower', 'clients', 'fleet', 'projects', 'programs', 'automations',
  ]);
});

test('spedition and delivery full lists', () => {
  const all = ['records', 'fleet', 'programs', 'automations'];
  assert.deepEqual(keys('spedition', all), ['pipeline', 'clients', 'projects', 'programs', 'automations']);
  assert.deepEqual(keys('delivery', all), ['today', 'vehicles', 'clients', 'projects', 'programs', 'automations']);
});

test('paths per D-06', () => {
  const p = (k: Kind) => Object.fromEntries(NAV[k].map((i) => [i.key, i.path]));
  assert.deepEqual(p('dispatcher'), {
    today: '/dashboard', tower: '/tower', clients: '/records', fleet: '/fleet',
    projects: '/projects', programs: '/programs', automations: '/automations',
  });
  assert.equal(p('spedition').pipeline, '/pipeline');
  assert.equal(p('delivery').today, '/today');
  assert.equal(p('delivery').vehicles, '/fleet');
});

test('splitForMobileDock', () => {
  assert.deepEqual(splitForMobileDock([1, 2, 3, 4, 5]), { primary: [1, 2, 3, 4, 5], overflow: [] });
  assert.deepEqual(splitForMobileDock([1, 2, 3, 4, 5, 6]), { primary: [1, 2, 3, 4], overflow: [5, 6] });
  assert.deepEqual(splitForMobileDock([1, 2, 3, 4, 5, 6, 7]), { primary: [1, 2, 3, 4], overflow: [5, 6, 7] });
});

test('landingPath is first visible item', () => {
  assert.equal(landingPath('dispatcher', []), '/dashboard');
  assert.equal(landingPath('spedition', []), '/pipeline');
});

test('every label/short/menu key exists in the dictionary', () => {
  const dict = en as Record<string, string>;
  for (const kind of Object.values(NAV)) {
    for (const i of kind) {
      assert.ok(i.labelKey in dict, i.labelKey);
      assert.ok(i.shortKey in dict, i.shortKey);
    }
  }
  for (const e of EXTRAS) assert.ok(e.labelKey in dict, e.labelKey);
});
