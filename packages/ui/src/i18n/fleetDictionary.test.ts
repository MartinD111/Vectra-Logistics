import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { en } from './en';
import { fleet } from './en/fleet';

test('fleet dictionary is namespaced, complete, and included in English', () => {
  for (const [key, value] of Object.entries(fleet)) {
    assert.ok(key.startsWith('fleet.'), `${key} must use the fleet namespace`);
    assert.ok(value.trim().length > 0, `${key} must have safe copy`);
    assert.equal(en[key as keyof typeof en], value, `${key} must be registered`);
  }
  assert.equal(new Set(Object.keys(en)).size, Object.keys(en).length, 'English dictionary keys must be unique');
});

test('FleetOverview uses only registered fleet labels', () => {
  const source = readFileSync('apps/workspaces/src/components/workspaces/FleetOverview.tsx', 'utf8');
  const keys = [...source.matchAll(/'((?:fleet)\.[^']+)'/g)].map((match) => match[1]);
  for (const key of keys.filter((key) => !key.includes('${'))) {
    const plural = `${key}_one` in fleet || `${key}_other` in fleet;
    assert.ok(key in fleet || plural, `${key} is missing from fleet dictionary`);
  }
});
