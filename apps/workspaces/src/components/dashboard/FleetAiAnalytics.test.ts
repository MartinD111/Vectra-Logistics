import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TelematicsSnapshot } from '../../lib/api/fleet.api';
import {
  getFleetAnalyticsState,
  isAiConfigured,
  parseAiChartResponse,
  runFleetAiAnalysis,
} from '../../lib/fleet/fleetAiAnalytics';
import { StatusNotice } from './FleetAiAnalyticsStatus';

const liveSnapshot: TelematicsSnapshot = {
  demo: false,
  provider: 'samsara',
  vehicles: [{
    id: 'vehicle-1',
    plate: 'TEST-123',
    driver_name: 'Test Driver',
    provider: 'samsara',
    trip_status: 'in_transit',
    position: { lat: 46.05, lng: 14.5 },
    speed_kmh: 62,
    fuel_pct: 71,
    route: null,
    aetr: {
      continuous_drive_min: 30,
      daily_drive_min: 120,
      weekly_drive_min: 800,
      remaining_continuous_min: 240,
      remaining_daily_min: 420,
      next_rest: 'break_45min',
      status: 'ok',
    },
  }],
};

const validResponse = JSON.stringify({
  summary: 'One vehicle is reporting current readings.',
  insights: ['The reported speed is 62 km/h.'],
  chartType: 'bar',
  title: 'Current speed',
  xAxisKey: 'plate',
  dataKeys: [{ key: 'speed', label: 'Speed' }],
  data: [{ plate: 'TEST-123', speed: 62 }],
});

type ElementNode = { type: unknown; props: { children?: unknown; [key: string]: unknown } };

function nodes(tree: unknown): ElementNode[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as ElementNode;
  return [node, ...nodes(node.props.children)];
}

function textContent(tree: unknown): string {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  if (Array.isArray(tree)) return tree.map(textContent).join('');
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return '';
  return textContent((tree as ElementNode).props.children);
}

test('fleet analytics distinguishes demo, unavailable and live telemetry', () => {
  assert.equal(getFleetAnalyticsState(true, false), 'loading');
  assert.equal(getFleetAnalyticsState(false, true), 'error');
  assert.equal(getFleetAnalyticsState(false, false), 'unavailable');
  assert.equal(getFleetAnalyticsState(false, false, { demo: true, vehicles: [{}] }), 'demo');
  assert.equal(getFleetAnalyticsState(false, false, { demo: false, vehicles: [] }), 'empty');
  assert.equal(getFleetAnalyticsState(false, false, liveSnapshot), 'live');
});

test('AI availability respects cloud credentials and local endpoints', () => {
  assert.equal(isAiConfigured(undefined), false);
  assert.equal(isAiConfigured({ provider: 'openai', hasApiKey: false, localEndpoint: null, model: null, localModel: null, updatedAt: null }), false);
  assert.equal(isAiConfigured({ provider: 'openai', hasApiKey: true, localEndpoint: null, model: null, localModel: null, updatedAt: null }), true);
  assert.equal(isAiConfigured({ provider: 'local', hasApiKey: false, localEndpoint: 'http://localhost:11434', model: null, localModel: null, updatedAt: null }), true);
});

test('demo and empty telemetry are never sent to AI', async () => {
  let completionCalls = 0;
  const complete = async () => {
    completionCalls++;
    return { text: validResponse, provider: 'openai' as const, model: 'test' };
  };

  await assert.rejects(
    runFleetAiAnalysis('Show current status', { ...liveSnapshot, demo: true }, complete),
    /generated demo telemetry/,
  );
  await assert.rejects(
    runFleetAiAnalysis('Show current status', { ...liveSnapshot, vehicles: [] }, complete),
    /No live vehicle readings/,
  );
  assert.equal(completionCalls, 0);
});

test('live analysis sends only the current snapshot and parses the AI result', async () => {
  let prompt = '';
  const result = await runFleetAiAnalysis('Summarize the readings', liveSnapshot, async (request) => {
    prompt = request.prompt;
    return { text: validResponse, provider: 'openai', model: 'test' };
  });

  assert.match(prompt, /TEST-123/);
  assert.doesNotMatch(prompt, /LJ-101|fuel_consumed_liters|DTC Faults|Safety Scores/);
  assert.equal(result.title, 'Current speed');
  assert.deepEqual(result.data, [{ plate: 'TEST-123', speed: 62 }]);
});

test('AI failures and invalid responses do not produce a fallback chart', async () => {
  await assert.rejects(
    runFleetAiAnalysis('Summarize the readings', liveSnapshot, async () => { throw new Error('AI offline'); }),
    /AI offline/,
  );
  assert.throws(() => parseAiChartResponse('{"summary":"incomplete"}'), /incomplete chart response/);
  assert.throws(() => parseAiChartResponse('not json'), /unreadable chart response/);
});

test('demo notice is explicit and unavailable notice offers retry', () => {
  const demoTree = StatusNotice({ state: 'demo', onRetry() {} });
  const demoMarkup = renderToStaticMarkup(demoTree);
  assert.match(demoMarkup, /Demo data/);
  assert.match(demoMarkup, /not sent to AI/);
  assert.doesNotMatch(demoMarkup, /Retry/);

  let retries = 0;
  const errorTree = StatusNotice({ state: 'error', onRetry: () => { retries++; } });
  const retryButton = nodes(errorTree).find((node) => node.type === 'button');
  assert.ok(retryButton);
  assert.match(renderToStaticMarkup(errorTree), /could not be loaded/);
  (retryButton.props.onClick as () => void)();
  assert.equal(retries, 1);
  assert.equal(textContent(errorTree).includes('Retry'), true);
});
