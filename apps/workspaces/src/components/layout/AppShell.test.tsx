import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { findDictionaryKeyLiterals, findHardcodedEnglish, readAppSource } from '../../../../../packages/ui/src/vx/sourceScan';
import { VxI18nProvider } from '../../../../../packages/ui/src/i18n/VxI18nProvider';
import Module from 'node:module';
import path from 'node:path';
import type { AppShellViewProps } from './AppShell';

// The node test runner does not resolve the '@/' alias used by transitive hooks; map it to src/.
const resolver = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
const originalResolve = resolver._resolveFilename;
resolver._resolveFilename = (request, ...rest) =>
  originalResolve.call(resolver, request.startsWith('@/') ? path.resolve(__dirname, '../..', request.slice(2)) : request, ...rest);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AppShellView } = require('./AppShell') as typeof import('./AppShell');

function base(over: Partial<AppShellViewProps> = {}): AppShellViewProps {
  const noop = () => {};
  return {
    kind: 'dispatcher',
    slug: 'acme',
    state: 'ready',
    workspaceName: 'Acme',
    workspaces: [],
    workspacesState: 'ready',
    isAdmin: false,
    user: { name: 'Ana Test', email: 'ana@example.com', companyName: 'Acme' },
    isDark: false,
    isDesktop: true,
    activeKey: 'fleet',
    enabledModules: ['fleet', 'projects', 'programs', 'automations', 'crm', 'team', 'settings', 'dispatch', 'billing'],
    bell: null,
    onToggleTheme: noop,
    onSignOut: noop,
    onNavigate: noop,
    onSelectWorkspace: noop,
    onSetUpKind: noop,
    onAllWorkspaces: noop,
    onRetryWorkspaces: noop,
    onOpenPalette: noop,
    children: createElement('p', null, 'page-body'),
    ...over,
  };
}

function render(over: Partial<AppShellViewProps> = {}): string {
  return renderToStaticMarkup(createElement(VxI18nProvider, null, createElement(AppShellView, base(over))));
}

const count = (html: string, needle: string) => html.split(needle).length - 1;

test('dispatcher desktop: rail, one landmark, main target, skip link first', () => {
  const html = render();
  assert.match(html, /data-ws="dispatcher"/);
  assert.match(html, /class="vx-shell"/);
  assert.equal(count(html, 'aria-label="Primary"'), 1);
  assert.match(html, /shell-rail/);
  assert.match(html, /<main id="main-content" class="[^"]*workspace-main/);
  assert.ok(html.indexOf('href="#main-content"') < html.indexOf('<header'));
  assert.match(html, /page-body/);
});

test('spedition desktop uses the sub-bar, delivery the dock', () => {
  const sp = render({ kind: 'spedition' });
  assert.match(sp, /data-ws="spedition"/);
  assert.match(sp, /shell-subbar/);
  assert.doesNotMatch(sp, /shell-rail/);
  const dl = render({ kind: 'delivery' });
  assert.match(dl, /shell-dock/);
  assert.match(dl, /shell-main--dock/);
  assert.match(dl, /Roadmap preview/);
});

test('mobile renders only the mobile dock', () => {
  const html = render({ isDesktop: false });
  assert.equal(count(html, 'aria-label="Primary"'), 1);
  assert.match(html, /shell-mobile-dock/);
  assert.match(html, /shell-main--mobile/);
  assert.doesNotMatch(html, /shell-rail/);
});

test('unknown breakpoint renders no landmark', () => {
  const html = render({ isDesktop: null });
  assert.equal(count(html, 'aria-label="Primary"'), 0);
  assert.match(html, /aria-hidden="true"/);
});

test('notFound is header-only dispatcher', () => {
  const html = render({ kind: 'delivery', state: 'notFound' });
  assert.match(html, /data-ws="dispatcher"/);
  assert.match(html, /<header/);
  assert.equal(count(html, 'aria-label="Primary"'), 0);
  assert.match(html, /page-body/);
});

test('resolving is aria-busy with loading text', () => {
  const html = render({ state: 'resolving' });
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /Loading workspace…/);
  assert.equal(count(html, 'aria-label="Primary"'), 0);
});

test('active item carries aria-current', () => {
  assert.match(render(), /aria-current="page"/);
});

test('AppShell source has no hard-coded English and only known keys', () => {
  const file = readAppSource('components/layout/AppShell.tsx');
  assert.ok(file);
  assert.deepEqual(findHardcodedEnglish(file.text, file.file), []);
  assert.ok(findDictionaryKeyLiterals(file.text, file.file).length > 0);
});
