import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxBadge } from './VxBadge';
import { VxStatusPill, type VxStatus } from './VxStatusPill';
import { VxRiskBadge } from './VxRiskBadge';
import { VxMeter } from './VxMeter';

const h = React.createElement;
const render = (el: React.ReactElement): string => renderToStaticMarkup(el);
const source = (file: string): string => readFileSync(path.join(__dirname, file), 'utf8');

test('VxBadge neutral renders label typography and rounded token classes', () => {
  const html = render(h(VxBadge, null, 'Beta'));
  assert.match(html, /text-vx-label/);
  assert.match(html, /font-semibold/);
  assert.match(html, /rounded-vx-sm/);
  assert.match(html, /bg-vx-surface-2 text-vx-ink/);
  assert.match(html, />Beta</);
});

test('VxBadge variants map to literal token classes', () => {
  assert.match(render(h(VxBadge, { variant: 'accent', children: 'x' })), /bg-vx-accent-soft text-vx-ink/);
  assert.match(render(h(VxBadge, { variant: 'count', children: '3' })), /bg-vx-accent text-vx-accent-fg font-mono tabular-nums/);
});

test('VxBadge appends consumer className after base classes and spreads DOM props', () => {
  const html = render(h(VxBadge, { className: 'custom-x', 'data-testid': 'b1' } as never, 'x'));
  assert.match(html, /rounded-vx-sm[^"]*custom-x"/);
  assert.match(html, /data-testid="b1"/);
});

const STATUSES: Array<[VxStatus, string]> = [
  ['open', 'Open'],
  ['assigned', 'Assigned'],
  ['transit', 'In transit'],
  ['exception', 'Exception'],
  ['delivered', 'Delivered'],
];

for (const [status, label] of STATUSES) {
  test(`VxStatusPill ${status} renders dot, label text and its own status tokens`, () => {
    const html = render(h(VxStatusPill, { status }));
    assert.ok(html.includes(label), `label ${label}`);
    assert.ok(html.includes(`bg-vx-st-${status}-bg`));
    assert.ok(html.includes(`text-vx-st-${status}-fg`));
    assert.ok(html.includes(`bg-vx-st-${status}-dot`));
    assert.match(html, /aria-hidden="true"/);
  });
}

test('VxStatusPill pulses only for transit with live', () => {
  assert.match(render(h(VxStatusPill, { status: 'transit', live: true })), /animate-vx-pulse/);
  assert.doesNotMatch(render(h(VxStatusPill, { status: 'transit' })), /animate-vx-pulse/);
  assert.doesNotMatch(render(h(VxStatusPill, { status: 'open', live: true })), /animate-vx-pulse/);
});

test('VxRiskBadge renders text label and distinct shape for every tier', () => {
  const g = render(h(VxRiskBadge, { tier: 'g' }));
  const a = render(h(VxRiskBadge, { tier: 'a' }));
  const r = render(h(VxRiskBadge, { tier: 'r' }));
  assert.ok(g.includes('Low') && g.includes('data-shape="circle"'));
  assert.ok(a.includes('Elevated') && a.includes('data-shape="triangle"'));
  assert.ok(r.includes('Blocked') && r.includes('data-shape="octagon"'));
  for (const html of [g, a, r]) {
    assert.match(html, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"|<svg[^>]*focusable="false"[^>]*aria-hidden="true"/);
  }
});

test('VxRiskBadge only the red tier has role status', () => {
  assert.match(render(h(VxRiskBadge, { tier: 'r' })), /role="status"/);
  assert.doesNotMatch(render(h(VxRiskBadge, { tier: 'g' })), /role="status"/);
  assert.doesNotMatch(render(h(VxRiskBadge, { tier: 'a' })), /role="status"/);
});

test('VxRiskBadge red tier exposes the default hint through a linked tooltip and tabindex', () => {
  const html = render(h(VxRiskBadge, { tier: 'r' }));
  const describedBy = /aria-describedby="([^"]+)"/.exec(html);
  assert.ok(describedBy, 'aria-describedby present');
  assert.match(html, /tabindex="0"/);
  const tip = new RegExp(`id="${describedBy![1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*role="tooltip"|role="tooltip"[^>]*id="${describedBy![1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`);
  assert.match(html, tip);
  assert.ok(html.includes('Over credit limit or payment history is poor. Dispatch is blocked.'));
  assert.match(html, /hidden group-hover:block group-focus:block/);
});

test('VxRiskBadge explicit reason enables the tooltip for amber tier', () => {
  const html = render(h(VxRiskBadge, { tier: 'a', reason: 'Near limit' }));
  assert.match(html, /tabindex="0"/);
  assert.match(html, /aria-describedby="/);
  assert.match(html, /role="tooltip"[^>]*>Near limit</);
});

test('VxRiskBadge explicit reason overrides the red default hint', () => {
  const html = render(h(VxRiskBadge, { tier: 'r', reason: 'Invoice 12 is 60 days late' }));
  assert.ok(html.includes('Invoice 12 is 60 days late'));
  assert.ok(!html.includes('Over credit limit'));
});

test('VxRiskBadge green tier without reason has no tabindex, description or tooltip', () => {
  const html = render(h(VxRiskBadge, { tier: 'g' }));
  assert.doesNotMatch(html, /tabindex/);
  assert.doesNotMatch(html, /aria-describedby/);
  assert.doesNotMatch(html, /role="tooltip"/);
});

test('VxRiskBadge instances get distinct tooltip ids', () => {
  const html = render(h('div', null, h(VxRiskBadge, { tier: 'r' }), h(VxRiskBadge, { tier: 'r' })));
  const ids = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
});

test('VxRiskBadge and VxMeter are display only with no title attribute or actions', () => {
  const risk = source('VxRiskBadge.tsx');
  const meter = source('VxMeter.tsx');
  assert.ok(!risk.includes('title='));
  for (const src of [risk, meter]) {
    assert.doesNotMatch(src, /fetch\(|axios|onClick|useRouter|href=/);
  }
});

test('VxMeter clamps aria-valuenow and exposes meter semantics', () => {
  const html = render(h(VxMeter, { value: 150, max: 100 }));
  assert.match(html, /role="meter"/);
  assert.match(html, /aria-valuemin="0"/);
  assert.match(html, /aria-valuemax="100"/);
  assert.match(html, /aria-valuenow="100"/);
  assert.match(html, /width:100%/);
});

test('VxMeter fill width is the exact percentage', () => {
  assert.match(render(h(VxMeter, { value: 25, max: 200 })), /width:12\.5%/);
});

test('VxMeter builds default valuetext from label, and trims the empty label prefix', () => {
  const labelled = render(h(VxMeter, { value: 30, max: 100, label: 'Credit used' }));
  assert.match(labelled, /aria-valuetext="Credit used: 30 of 100"/);
  assert.match(labelled, /aria-label="Credit used"/);
  const bare = render(h(VxMeter, { value: 30, max: 100 }));
  assert.match(bare, /aria-valuetext="30 of 100"/);
  assert.doesNotMatch(bare, /aria-label=/);
});

test('VxMeter valueText prop overrides the default', () => {
  assert.match(render(h(VxMeter, { value: 1, max: 2, valueText: 'half used' })), /aria-valuetext="half used"/);
});

test('VxMeter neutral variant uses the accent fill and shows no tier text', () => {
  const html = render(h(VxMeter, { value: 95, max: 100 }));
  assert.match(html, /bg-vx-accent/);
  assert.doesNotMatch(html, /Low|Elevated|Blocked/);
  assert.doesNotMatch(html, /data-tier/);
});

test('VxMeter risk variant derives tier colour and text from riskTier', () => {
  const g = render(h(VxMeter, { value: 10, max: 100, variant: 'risk' }));
  const a = render(h(VxMeter, { value: 80, max: 100, variant: 'risk' }));
  const r = render(h(VxMeter, { value: 100, max: 100, variant: 'risk' }));
  assert.ok(g.includes('bg-vx-risk-g-dot') && g.includes('data-tier="g"') && g.includes('Low') && g.includes('text-vx-risk-g-fg'));
  assert.ok(a.includes('bg-vx-risk-a-dot') && a.includes('data-tier="a"') && a.includes('Elevated') && a.includes('text-vx-risk-a-fg'));
  assert.ok(r.includes('bg-vx-risk-r-dot') && r.includes('data-tier="r"') && r.includes('Blocked') && r.includes('text-vx-risk-r-fg'));
});

test('VxMeter forwards thresholds to riskTier', () => {
  const html = render(h(VxMeter, { value: 50, max: 100, variant: 'risk', thresholds: { amber: 0.4, red: 0.9 } }));
  assert.match(html, /data-tier="a"/);
});

test('VxMeter with max 0 is red and fully filled in the risk variant', () => {
  const html = render(h(VxMeter, { value: 0, max: 0, variant: 'risk' }));
  assert.match(html, /data-tier="r"/);
  assert.match(html, /width:100%/);
});

test('indicator sources use no dark variants, opacity suffixes or interpolated vx classes', () => {
  for (const file of ['VxBadge.tsx', 'VxStatusPill.tsx', 'VxRiskBadge.tsx', 'VxMeter.tsx']) {
    const src = source(file);
    assert.ok(!src.includes('dark:'), `${file} dark:`);
    assert.doesNotMatch(src, /-vx-[a-z0-9-]+\/\d/, `${file} opacity suffix`);
    assert.doesNotMatch(src, /-vx-[^'"\s]*\$\{/, `${file} interpolated class`);
  }
});
