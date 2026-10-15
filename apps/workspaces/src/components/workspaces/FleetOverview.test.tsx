import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync('apps/workspaces/src/components/workspaces/FleetOverview.tsx', 'utf8');

test('fleet landing has accessible Vehicles and Drivers tabs, truthful evidence helpers, and scoped detail links', () => {
  assert.match(source, /useFleetOverview\(\)/);
  assert.match(source, /VxTabs/);
  assert.match(source, /fleet\.tabs\.vehicles/);
  assert.match(source, /fleet\.tabs\.drivers/);
  assert.match(source, /\/w\/\$\{slug\}\/vehicles\/\$\{vehicle\.id\}/);
  assert.match(source, /\/w\/\$\{slug\}\/drivers\/\$\{driver\.id\}/);
  assert.match(source, /presentFleetHealth/);
  assert.match(source, /presentDriverCompliance/);
  assert.match(source, /presentDriverSafety/);
  assert.match(source, /presentDriverWarnings/);
});

test('fleet landing does not fabricate driver safety/compliance or run remediation actions', () => {
  assert.doesNotMatch(source, /getDriversCompliance|getSafetyLeaderboard|getDtcFaultLog/);
  assert.doesNotMatch(source, /clearDtc|scheduleMaintenance|dispatch block|certif/iu);
  assert.match(source, /fleet\.driver\.unavailable/);
  assert.match(source, /health\.meterEligible/);
});

test('fleet landing provides refresh, failed retry, add feedback, and responsive desktop/mobile drivers', () => {
  assert.match(source, /query\.refetch/);
  assert.match(source, /fleet\.action\.retry/);
  assert.match(source, /invalidateQueries/);
  assert.match(source, /hidden overflow-x-auto md:block/);
  assert.match(source, /grid gap-3 md:hidden/);
});
