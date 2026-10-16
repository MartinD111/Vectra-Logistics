import assert from 'node:assert/strict';
import { test } from 'node:test';
import { translate } from '../../../../../packages/ui/src/i18n/translate';
import type { PlainKey } from '../../../../../packages/ui/src/i18n/translate';
import type { WorkspaceKind, WorkspaceListItem } from '../api/tenantWorkspace.api';
import { buildPaletteGroups, type PaletteContext } from './paletteItems';

function ws(kind: WorkspaceKind, slug: string, name: string): WorkspaceListItem {
  return {
    id: slug, slug, name, kind, enabled_modules: [], logo_url: null, primary_color: null,
    accent_color: null, header_title: null, locale: 'en', currency: 'EUR', created_at: '2026-01-01T00:00:00Z',
  };
}

function make(over: Partial<PaletteContext> = {}) {
  const calls: string[] = [];
  const ctx: PaletteContext = {
    screen: 'shell',
    kind: 'dispatcher',
    slug: 'acme',
    enabledModules: ['records', 'fleet', 'programs', 'automations'],
    workspaces: [ws('dispatcher', 'acme', 'Acme')],
    currentSlug: 'acme',
    isAdmin: true,
    isDark: false,
    t: (key, vars) => translate(key, vars),
    cmrUrl: 'https://cmr.example/',
    handlers: {
      go: (h) => calls.push(`go:${h}`),
      openExternal: (u) => calls.push(`ext:${u}`),
      switchWorkspace: (w) => calls.push(`switch:${w.slug}`),
      openKind: (k) => calls.push(`kind:${k}`),
      newProject: () => calls.push('newProject'),
      toggleTheme: () => calls.push('theme'),
      allWorkspaces: () => calls.push('all'),
      signOut: () => calls.push('signOut'),
    },
    ...over,
  };
  return { ctx, calls };
}

const group = (groups: ReturnType<typeof buildPaletteGroups>, id: string) => groups.find((g) => g.id === id);

test('goTo lists nav then extras in order with hints', () => {
  const goTo = group(buildPaletteGroups(make().ctx), 'goTo');
  assert.ok(goTo);
  assert.equal(goTo.items.length, 13);
  assert.deepEqual(
    goTo.items.slice(7).map((i) => i.label),
    ['Settings', 'Team', 'Billing', 'Documents', 'Marketplace Intelligence', 'CMR Manager'],
  );
  assert.equal(goTo.items[0].hint, 'Alt+1');
  assert.equal(goTo.items[6].hint, 'Alt+7');
  assert.equal(goTo.items[12].hint, '↗');
});

test('launch screen hides goTo and New project', () => {
  const groups = buildPaletteGroups(make({ screen: 'launch', slug: null }).ctx);
  assert.equal(group(groups, 'goTo'), undefined);
  assert.ok(!group(groups, 'actions')!.items.some((i) => i.label === 'New project'));
});

test('modules filter nav entries', () => {
  const goTo = group(buildPaletteGroups(make({ enabledModules: [] }).ctx), 'goTo')!;
  assert.deepEqual(goTo.items.slice(0, 3).map((i) => i.label), ['Today', 'Control tower', 'Projects']);
  assert.equal(goTo.items.length, 3 + 6);
});

test('switchWorkspace items for admin and non-admin', () => {
  const admin = group(buildPaletteGroups(make().ctx), 'switchWorkspace')!;
  assert.deepEqual(admin.items.map((i) => i.label), ['Acme', 'Set up Spedition', 'Delivery']);
  assert.equal(admin.items[0].hint, 'Dispatcher');
  assert.equal(admin.items[2].hint, 'Roadmap');
  const member = group(buildPaletteGroups(make({ isAdmin: false }).ctx), 'switchWorkspace')!;
  assert.deepEqual(member.items.map((i) => i.label), ['Acme', 'Delivery']);
});

test('actions order and theme label', () => {
  const light = group(buildPaletteGroups(make().ctx), 'actions')!;
  assert.deepEqual(light.items.map((i) => i.label), ['New project', 'Switch to dark theme', 'All workspaces', 'Sign out']);
  const dark = group(buildPaletteGroups(make({ isDark: true }).ctx), 'actions')!;
  assert.equal(dark.items[1].label, 'Switch to light theme');
});

test('loads and clients are reserved and empty', () => {
  const groups = buildPaletteGroups(make().ctx);
  assert.deepEqual(group(groups, 'loads')!.items, []);
  assert.deepEqual(group(groups, 'clients')!.items, []);
});

test('items run the matching handler', () => {
  const { ctx, calls } = make();
  const groups = buildPaletteGroups(ctx);
  group(groups, 'goTo')!.items[0].run();
  group(groups, 'goTo')!.items[12].run();
  const sw = group(groups, 'switchWorkspace')!.items;
  sw[0].run();
  sw[1].run();
  group(groups, 'actions')!.items.forEach((i) => i.run());
  assert.deepEqual(calls, [
    'go:/w/acme/dashboard', 'ext:https://cmr.example/', 'switch:acme', 'kind:spedition',
    'newProject', 'theme', 'all', 'signOut',
  ]);
});

test('labels use only documented dictionary keys', () => {
  const seen: string[] = [];
  const { ctx } = make({ t: (key: PlainKey) => { seen.push(key); return key; } });
  buildPaletteGroups(ctx);
  assert.ok(seen.length > 10);
  for (const key of seen) assert.ok(/^shell\.(palette|nav\.label|menu|kind|switcher)\./.test(key), key);
});
