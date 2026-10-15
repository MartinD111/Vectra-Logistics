import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import path from 'node:path';

const here = __dirname;
const read = (name: string) => readFileSync(path.join(here, name), 'utf8');

test('Control Tower keeps shared URL selection, focused refresh, and an SSR-safe map boundary', () => {
  const source = read('ControlTowerMap.tsx');
  assert.match(source, /useSearchParams/);
  assert.match(source, /nextParams\.set\('load', loadId\)/);
  const hook = read('../../../lib/hooks/useDispatchTower.ts');
  assert.match(hook, /refetchInterval: pageFocused \? 30_000 : false/);
  assert.match(source, /ssr: false/);
  assert.match(source, /focusLocation=\{selectedLoad\?\.location\.coordinates \?\? null\}/);
});

test('panel and drawer surface locked operational fields and factual blocked-credit states', () => {
  const panel = read('LiveLoadsPanel.tsx');
  const drawer = read('LoadDetailDrawer.tsx');
  assert.match(panel, /load_number/);
  assert.match(panel, /routeFor\(load\)/);
  assert.match(panel, /vehicle_plate/);
  assert.match(panel, /formatTime\(load\.created_at\)/);
  assert.match(panel, /credit_blocked/);
  assert.match(panel, /assignment/);
  assert.match(drawer, /buildAssignmentErrorPresentation/);
  assert.match(drawer, /creditPresentation\.title/);
  assert.match(drawer, /No local success state is shown/);
  assert.match(drawer, /ltl_suggestions/);
});
