import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { translate } from '@vectra/ui';
import {
  NotificationPanelView,
  bellBadgeText,
  bellLabel,
  toBellHref,
} from './ShellNotificationBell';
import { SearchTrigger } from './SearchTrigger';

const t = (key: Parameters<typeof translate>[0], vars?: Parameters<typeof translate>[1]) => translate(key, vars, 'en');
const noop = () => undefined;

function item(id: string, isRead: boolean) {
  return { id, user_id: 'u', type: 'x', title: `Title ${id}`, body: null, link: null, is_read: isRead, created_at: '2026-01-01T10:00:00Z' };
}

const base = { unread: 0, formatTime: () => 'Jan 1', onItemClick: noop, onRetry: noop };

test('panel ready and empty shows the caught-up copy', () => {
  const html = renderToStaticMarkup(<NotificationPanelView {...base} state="ready" items={[]} />);
  assert.match(html, /You’re all caught up/);
});

test('panel error shows retry', () => {
  const html = renderToStaticMarkup(<NotificationPanelView {...base} state="error" items={[]} />);
  assert.match(html, /We couldn’t load notifications\./);
  assert.match(html, /Try again/);
});

test('panel loading renders four skeleton rows and aria-busy', () => {
  const html = renderToStaticMarkup(<NotificationPanelView {...base} state="loading" items={[]} />);
  assert.match(html, /aria-busy="true"/);
  assert.equal((html.match(/h-14/g) ?? []).length, 4);
});

test('panel with items renders rows, unread dots and the footer link', () => {
  const html = renderToStaticMarkup(
    <NotificationPanelView {...base} unread={1} state="ready" items={[item('a', false), item('b', true)]} onViewAll={noop} />,
  );
  assert.match(html, /Title a/);
  assert.match(html, /Title b/);
  assert.equal((html.match(/data-unread-dot/g) ?? []).length, 1);
  assert.match(html, /Jan 1/);
  assert.match(html, /View all notifications/);
});

test('bell accessible name and overflow', () => {
  assert.equal(bellLabel(t, 0), 'Notifications');
  assert.equal(bellLabel(t, 3), 'Notifications, 3 unread');
  assert.equal(bellLabel(t, 120), 'Notifications, 120 unread');
  assert.equal(bellBadgeText(t, 120), '99+');
  assert.equal(bellBadgeText(t, 7), '7');
});

test('toBellHref maps allowlisted flat paths and rejects everything else', () => {
  assert.equal(toBellHref('/projects/abc', 'acme'), '/w/acme/projects/abc');
  assert.equal(toBellHref('//evil.com', 'acme'), null);
  assert.equal(toBellHref('https://evil.example/x', 'acme'), null);
  assert.equal(toBellHref(null, 'acme'), null);
  assert.equal(toBellHref('/unknown/place', 'acme'), null);
  assert.equal(toBellHref('/projects/abc', null), null);
  assert.equal(toBellHref('/\\evil.com', 'acme'), null);
});

test('SearchTrigger renders placeholder and key chip, compact renders icon button', () => {
  const full = renderToStaticMarkup(<SearchTrigger onOpen={noop} />);
  assert.match(full, /Search pages, workspaces or run a command/);
  assert.match(full, /Ctrl/);
  assert.match(full, /<kbd/);
  const compact = renderToStaticMarkup(<SearchTrigger compact onOpen={noop} />);
  assert.match(compact, /aria-label="Search"/);
});
