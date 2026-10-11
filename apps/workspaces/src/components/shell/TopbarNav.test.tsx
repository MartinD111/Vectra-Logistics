import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NAV } from '../../lib/shell/navModel';
import { TopbarNav } from './TopbarNav';

const html = renderToStaticMarkup(<TopbarNav items={NAV.spedition} slug="acme" activeKey="pipeline" />);

test('tabs use full labels with aria-current and a modes slot first', () => {
  assert.match(html, /aria-label="Primary"/);
  for (const label of ['Pipeline', 'Clients', 'Projects', 'Programs', 'Automations']) assert.match(html, new RegExp(`>${label}<`));
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  assert.ok(html.indexOf('data-slot="spedition-modes"') < html.indexOf('<nav'));
});

test('New shipment is aria-disabled, not natively disabled', () => {
  const button = /<button[^>]*>/.exec(html)?.[0] ?? '';
  assert.match(button, /aria-disabled="true"/);
  assert.doesNotMatch(button, /\sdisabled(=|\s|>)/);
  assert.match(html, /New shipment/);
});

test('no Settings link', () => {
  assert.doesNotMatch(html, /Settings/);
});
