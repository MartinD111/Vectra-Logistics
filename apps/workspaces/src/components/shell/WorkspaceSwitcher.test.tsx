import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkspaceSwitcher, type WorkspaceSwitcherProps } from './WorkspaceSwitcher';
import type { WorkspaceListItem } from '../../lib/api/tenantWorkspace.api';

const noop = () => undefined;

function ws(kind: WorkspaceListItem['kind'], slug: string, name: string): WorkspaceListItem {
  return {
    id: slug, slug, name, kind, enabled_modules: [], logo_url: null, primary_color: null,
    accent_color: null, header_title: null, locale: 'en', currency: 'EUR', created_at: '2026-01-01T00:00:00Z',
  };
}

const base: WorkspaceSwitcherProps = {
  kind: 'dispatcher',
  currentSlug: 'acme',
  workspaceName: 'Acme',
  workspaces: [ws('dispatcher', 'acme', 'Acme'), ws('spedition', 'acme-sp', 'Acme Spedition')],
  state: 'ready',
  isAdmin: true,
  defaultOpen: true,
  onRetry: noop,
  onSelectWorkspace: noop,
  onSetUpKind: noop,
  onAllWorkspaces: noop,
};

test('lists workspaces as radio rows with the current one checked', () => {
  const html = renderToStaticMarkup(<WorkspaceSwitcher {...base} />);
  assert.match(html, /role="menu"[^>]*aria-label="Switch workspace"|aria-label="Switch workspace"[^>]*role="menu"/);
  assert.equal((html.match(/role="menuitemradio"/g) ?? []).length, 2);
  assert.equal((html.match(/aria-checked="true"/g) ?? []).length, 1);
  assert.equal((html.match(/aria-checked="false"/g) ?? []).length, 1);
  assert.match(html, /Acme Spedition/);
  assert.match(html, /aria-haspopup="menu"/);
});

test('delivery row is a disabled roadmap row and All workspaces is last', () => {
  const html = renderToStaticMarkup(<WorkspaceSwitcher {...base} />);
  assert.match(html, /aria-disabled="true"[^>]*>[\s\S]*?Delivery[\s\S]*?Roadmap/);
  assert.ok(html.lastIndexOf('All workspaces') > html.indexOf('Roadmap'));
  assert.match(html, /role="separator"/);
});

test('missing spedition: admin sees Set up, non-admin sees disabled Ask your admin', () => {
  const only = [ws('dispatcher', 'acme', 'Acme')];
  const admin = renderToStaticMarkup(<WorkspaceSwitcher {...base} workspaces={only} />);
  assert.match(admin, /Set up Spedition/);
  const member = renderToStaticMarkup(<WorkspaceSwitcher {...base} workspaces={only} isAdmin={false} />);
  assert.match(member, /Ask your admin to set up Spedition/);
  assert.doesNotMatch(member, /Set up Spedition/);
  assert.match(member, /aria-disabled="true"[^>]*>[\s\S]*?Ask your admin/);
});

test('error and loading states', () => {
  const error = renderToStaticMarkup(<WorkspaceSwitcher {...base} state="error" />);
  assert.match(error, /We couldn’t load your workspaces\./);
  assert.match(error, /Try again/);
  const loading = renderToStaticMarkup(<WorkspaceSwitcher {...base} state="loading" />);
  assert.equal((loading.match(/aria-disabled="true"/g) ?? []).length, 3);
});

test('trigger shows the name or a skeleton; compact is an icon trigger', () => {
  const closed = renderToStaticMarkup(<WorkspaceSwitcher {...base} defaultOpen={false} />);
  assert.match(closed, /Acme/);
  assert.doesNotMatch(closed, /role="menu"/);
  const skeleton = renderToStaticMarkup(<WorkspaceSwitcher {...base} defaultOpen={false} workspaceName={null} />);
  assert.match(skeleton, /animate-vx-shimmer/);
  const compact = renderToStaticMarkup(<WorkspaceSwitcher {...base} defaultOpen={false} compact />);
  assert.match(compact, /aria-label="Switch workspace: Acme"/);
  assert.match(compact, /vx-touch/);
  assert.doesNotMatch(compact, />Acme</);
});
