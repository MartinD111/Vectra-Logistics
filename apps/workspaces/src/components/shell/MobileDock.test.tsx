import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NAV, splitForMobileDock } from '../../lib/shell/navModel';
import { MobileDock } from './MobileDock';
import { MoreSheet } from './MoreSheet';

test('5 items: all shown, no More button', () => {
  const html = renderToStaticMarkup(<MobileDock items={NAV.spedition} slug="acme" activeKey="pipeline" kind="spedition" renderInlineSheet />);
  assert.equal((html.match(/<a /g) ?? []).length, 5);
  assert.doesNotMatch(html, /<button/);
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
});

test('7 items: 4 links plus More button', () => {
  const html = renderToStaticMarkup(<MobileDock items={NAV.dispatcher} slug="acme" activeKey="today" kind="dispatcher" renderInlineSheet />);
  assert.equal((html.match(/<a /g) ?? []).length, 4);
  const button = /<button[^>]*>/.exec(html)?.[0] ?? '';
  assert.match(button, /aria-haspopup="dialog"/);
  assert.match(button, /aria-expanded="false"/);
  assert.doesNotMatch(button, /data-active/);
  assert.match(html, />More</);
});

test('More is active when the active item is in overflow', () => {
  const html = renderToStaticMarkup(<MobileDock items={NAV.dispatcher} slug="acme" activeKey="automations" kind="dispatcher" renderInlineSheet />);
  assert.match(/<button[^>]*>/.exec(html)?.[0] ?? '', /data-active="true"/);
});

test('MoreSheet lists overflow with full labels and hrefs', () => {
  const { overflow } = splitForMobileDock(NAV.dispatcher);
  const html = renderToStaticMarkup(
    <MoreSheet open onClose={() => undefined} items={overflow} slug="acme" activeKey="programs" workspaceKind="dispatcher" renderInline />,
  );
  assert.match(html, /role="dialog"/);
  assert.match(html, />More</);
  for (const label of ['Projects', 'Programs', 'Automations']) assert.match(html, new RegExp(`>${label}<`));
  for (const i of overflow) assert.ok(html.includes(`href="/w/acme${i.path}"`));
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
});
