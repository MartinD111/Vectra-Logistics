import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NAV } from '../../lib/shell/navModel';
import { RailNav } from './RailNav';

const html = renderToStaticMarkup(<RailNav items={NAV.dispatcher} slug="acme" activeKey="clients" />);

test('one Primary nav with an anchor per item in order', () => {
  assert.equal((html.match(/<nav /g) ?? []).length, 1);
  assert.match(html, /aria-label="Primary"/);
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, NAV.dispatcher.map((i) => `/w/acme${i.path}`));
  assert.ok(hrefs.includes('/w/acme/records'));
});

test('only the active item has aria-current', () => {
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  assert.match(html, /<a [^>]*href="\/w\/acme\/records"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/w\/acme\/records"/);
});

test('short labels shown, no Settings', () => {
  for (const label of ['Today', 'Tower', 'Clients', 'Fleet', 'Projects', 'Programs', 'Automate']) assert.match(html, new RegExp(`>${label}<`));
  assert.doesNotMatch(html, /Settings/);
  assert.match(html, /aria-hidden="true"/);
});
