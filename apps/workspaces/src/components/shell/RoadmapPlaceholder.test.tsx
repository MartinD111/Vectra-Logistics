import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { RoadmapPlaceholder } from './RoadmapPlaceholder';

test('tower placeholder links to Today', () => {
  const html = renderToStaticMarkup(<RoadmapPlaceholder slug="acme" variant="tower" />);
  assert.match(html, /Control tower is on the roadmap/);
  assert.match(html, /href="\/w\/acme\/dashboard"[^>]*>Open Today</);
});

test('pipeline placeholder links to Clients', () => {
  const html = renderToStaticMarkup(<RoadmapPlaceholder slug="acme" variant="pipeline" />);
  assert.match(html, /href="\/w\/acme\/clients"[^>]*>Open Clients</);
});

test('delivery today placeholder links to Vehicles', () => {
  const html = renderToStaticMarkup(<RoadmapPlaceholder slug="acme" variant="deliveryToday" />);
  assert.match(html, /href="\/w\/acme\/fleet"[^>]*>Open Vehicles</);
});

test('null slug falls back to Launch', () => {
  const html = renderToStaticMarkup(<RoadmapPlaceholder slug={null} variant="tower" />);
  assert.match(html, /href="\/"/);
});
