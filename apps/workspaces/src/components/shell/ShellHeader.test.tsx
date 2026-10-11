import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ShellHeader, type ShellHeaderProps } from './ShellHeader';

const noop = () => undefined;
const base: ShellHeaderProps = {
  kind: 'dispatcher',
  currentSlug: 'acme',
  workspaceName: 'Acme',
  workspaces: [],
  state: 'ready',
  isAdmin: true,
  onRetry: noop,
  onSelectWorkspace: noop,
  onSetUpKind: noop,
  onAllWorkspaces: noop,
  name: 'Ana Horvat',
  email: 'ana@acme.test',
  companyName: 'Acme',
  slug: 'acme',
  isDark: false,
  onToggleTheme: noop,
  onSignOut: noop,
  onNavigate: noop,
  bell: <span data-testid="bell-slot">BELL</span>,
  onOpenPalette: noop,
  onWordmark: noop,
};

test('renders one header with the pieces in order', () => {
  const html = renderToStaticMarkup(<ShellHeader {...base} />);
  assert.equal((html.match(/<header/g) ?? []).length, 1);
  const order = ['aria-label="All workspaces"', 'Acme', 'Search pages, workspaces', 'BELL', 'aria-label="Account menu"'];
  let last = -1;
  for (const token of order) {
    const at = html.indexOf(token, last + 1);
    assert.ok(at > last, `${token} out of order`);
    last = at;
  }
  assert.match(html, /<img[^>]*src="\/brand\/vectra-wordmark\.png"[^>]*alt=""|<img[^>]*alt=""[^>]*src="\/brand\/vectra-wordmark\.png"/);
});

test('roadmap badge only for delivery', () => {
  assert.doesNotMatch(renderToStaticMarkup(<ShellHeader {...base} />), /Roadmap preview/);
  assert.doesNotMatch(renderToStaticMarkup(<ShellHeader {...base} kind="spedition" />), /Roadmap preview/);
  const delivery = renderToStaticMarkup(<ShellHeader {...base} kind="delivery" />);
  assert.match(delivery, /Roadmap preview/);
  assert.match(delivery, /data-ws="delivery"/);
});

test('compact omits wordmark and divider and uses the condensed class', () => {
  const html = renderToStaticMarkup(<ShellHeader {...base} compact />);
  assert.doesNotMatch(html, /vectra-wordmark/);
  assert.doesNotMatch(html, /w-px/);
  assert.match(html, /shell-header-compact/);
  assert.match(html, /aria-label="Search"/);
  assert.match(html, /BELL/);
});
