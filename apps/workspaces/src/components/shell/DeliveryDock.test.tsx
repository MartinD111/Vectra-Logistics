import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NAV } from '../../lib/shell/navModel';
import { DeliveryDock } from './DeliveryDock';

const html = renderToStaticMarkup(<DeliveryDock items={NAV.delivery} slug="acme" activeKey="vehicles" />);

test('dock renders six short-label links inside the wrapper', () => {
  assert.match(html, /class="shell-dock"/);
  assert.match(html, /aria-label="Primary"/);
  assert.equal((html.match(/<a /g) ?? []).length, 6);
  for (const label of ['Today', 'Vehicles', 'Clients', 'Projects', 'Programs', 'Automate']) assert.match(html, new RegExp(`>${label}<`));
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, NAV.delivery.map((i) => `/w/acme${i.path}`));
});

test('one active item and no Settings', () => {
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /Settings/);
});
