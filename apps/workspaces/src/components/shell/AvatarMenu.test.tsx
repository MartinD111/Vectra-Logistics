import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AvatarMenu, type AvatarMenuProps } from './AvatarMenu';

const noop = () => undefined;
const base: AvatarMenuProps = {
  name: 'Ana Horvat',
  email: 'ana@acme.test',
  companyName: 'Acme Logistics',
  slug: 'acme',
  isDark: false,
  defaultOpen: true,
  onToggleTheme: noop,
  onSignOut: noop,
  onNavigate: noop,
};

test('trigger is the Account menu button', () => {
  const html = renderToStaticMarkup(<AvatarMenu {...base} defaultOpen={false} />);
  assert.match(html, /aria-label="Account menu"/);
  assert.match(html, /aria-haspopup="menu"/);
});

test('header and entries appear in the specified order', () => {
  const html = renderToStaticMarkup(<AvatarMenu {...base} />);
  for (const text of ['Ana Horvat', 'ana@acme.test', 'Acme Logistics']) assert.match(html, new RegExp(text));
  const order = ['Settings', 'Team', 'Billing', 'Documents', 'Marketplace Intelligence', 'CMR Manager', 'Dark theme', 'Sign out'];
  let last = -1;
  for (const label of order) {
    const at = html.indexOf(label, last + 1);
    assert.ok(at > last, `${label} out of order`);
    last = at;
  }
  assert.equal((html.match(/role="separator"/g) ?? []).length, 2);
});

test('dark theme is a checkbox item reflecting isDark', () => {
  assert.match(renderToStaticMarkup(<AvatarMenu {...base} />), /role="menuitemcheckbox"[^>]*aria-checked="false"|aria-checked="false"[^>]*role="menuitemcheckbox"/);
  assert.match(renderToStaticMarkup(<AvatarMenu {...base} isDark />), /role="menuitemcheckbox"[^>]*aria-checked="true"|aria-checked="true"[^>]*role="menuitemcheckbox"/);
});

test('CMR Manager opens in a new tab safely with hidden text', () => {
  const html = renderToStaticMarkup(<AvatarMenu {...base} />);
  const anchor = /<a [^>]*>[\s\S]*?<\/a>/.exec(html)?.[0] ?? '';
  assert.match(anchor, /target="_blank"/);
  assert.match(anchor, /rel="noopener noreferrer"/);
  assert.match(anchor, /CMR Manager/);
  assert.match(anchor, /\(opens in a new tab\)/);
});

test('without a slug the workspace-scoped links are omitted', () => {
  const html = renderToStaticMarkup(<AvatarMenu {...base} slug={null} />);
  for (const label of ['Settings', 'Team', 'Billing', 'Documents', 'Marketplace Intelligence']) {
    assert.doesNotMatch(html, new RegExp(`>${label}<`));
  }
  assert.match(html, /CMR Manager/);
  assert.match(html, /Dark theme/);
  assert.match(html, /Sign out/);
});

test('pill trigger shows the name beside the avatar and keeps the account semantics', () => {
  const html = renderToStaticMarkup(<AvatarMenu {...base} defaultOpen={false} triggerVariant="pill" />);
  assert.match(html, /aria-label="Account menu"/);
  assert.match(html, /aria-haspopup="menu"/);
  assert.match(html, /launch-pill/);
  assert.match(html, />Ana Horvat</);
});
