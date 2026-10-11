import assert from 'node:assert/strict';
import test from 'node:test';
import { filterPaletteGroups, flattenPaletteGroups, type VxPaletteGroup } from './paletteModel';

const run = (): void => undefined;
const groups: VxPaletteGroup[] = [
  { id: 'goTo', label: 'Go to', items: [{ id: 'p', label: 'Projects', run }, { id: 'f', label: 'Fleet', hint: 'G F', run }] },
  { id: 'actions', label: 'Actions', items: [{ id: 'd', label: 'Switch to dark theme', run }] },
  { id: 'loads', label: 'Loads', items: [] },
];

test('an empty query returns all non-empty groups in order', () => {
  const result = filterPaletteGroups(groups, '');
  assert.deepEqual(result.map((g) => g.id), ['goTo', 'actions']);
  assert.equal(result[0].items.length, 2);
});

test('filtering is case-insensitive and drops emptied groups', () => {
  const result = filterPaletteGroups(groups, 'DARK');
  assert.deepEqual(result.map((g) => g.id), ['actions']);
});

test('filter matches group label and hint', () => {
  assert.deepEqual(filterPaletteGroups(groups, 'go to').map((g) => g.id), ['goTo']);
  assert.deepEqual(filterPaletteGroups(groups, 'g f')[0].items.map((i) => i.id), ['f']);
});

test('a group with no items is never returned', () => {
  assert.equal(filterPaletteGroups(groups, '').some((g) => g.id === 'loads'), false);
  assert.deepEqual(filterPaletteGroups(groups, 'zzz'), []);
});

test('flattenPaletteGroups preserves group then item order', () => {
  assert.deepEqual(flattenPaletteGroups(groups).map((i) => i.id), ['p', 'f', 'd']);
});
