import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import Module from 'node:module';
import type { SpotQuote, SpotQuoteInput } from '../../lib/api/fleet.api';
import type { SpotQuoteBlock } from '../../lib/projectPage/blocks';
import { buildSpotQuoteInput, initialSpotQuoteForm } from './spotQuoteForm';

type Element = React.ReactElement<Record<string, unknown>>;
function nodes(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!React.isValidElement(value)) return [];
  const element = value as Element;
  return [element, ...nodes(element.props.children)];
}
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join(' ');
  if (React.isValidElement(value)) return text((value as Element).props.children);
  return value === null || value === undefined || typeof value === 'boolean' ? '' : String(value);
}
const result: SpotQuote = {
  origin: 'Ljubljana', destination: 'Munich', equipment: 'tautliner', distance_km: 1000,
  drive_time_h: 14.71, days: 2, breakdown: { fuel_eur: 450, tolls_eur: 200, driver_eur: 500,
    overhead_eur: 100, consumption_l_100km: 30, fuel_price_eur_l: 1.5, toll_rate_eur_km: 0.2,
    driver_cost_eur_day: 250, overhead_eur_km: 0.1 },
  break_even_eur: 1250, break_even_eur_per_km: 1.25, margin_pct: 20,
  suggested_rate_eur: 1500, profit_eur: 250, effective_margin_pct: 16.67,
  assumptions: { model_version: 'spot-cost-v1', generated_at: '2026-11-05T10:00:00Z',
    reference_rates_verified_at: null, distance_source: 'user', driver_days_source: 'user',
    cost_sources: { fuel_price_eur_l: 'user', consumption_l_100km: 'user', toll_rate_eur_km: 'user',
      driver_cost_eur_day: 'user', overhead_eur_km: 'user' }, average_speed_kmh: 68, planning_drive_hours_per_day: 9 },
  note: 'Cost estimate, not a market offer.',
};

function harness(run: (h: ReturnType<typeof setup>) => void) {
  const hooks = React as unknown as Record<string, unknown>;
  const names = ['useState', 'useRef', 'useEffect', 'useId'];
  const original = Object.fromEntries(names.map((name) => [name, hooks[name]]));
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const oldLoad = loader._load;
  const state: unknown[] = [];
  const effects: { deps: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0, dirty = false;
  let queue: (() => void)[] = [];
  let user: { id: string; company_id: string } | null = { id: 'user', company_id: 'company' };
  let pending = false;
  const calls: { input: SpotQuoteInput; onSuccess: (data: SpotQuote) => void; onError: (cause: Error) => void }[] = [];
  const mutation = { get isPending() { return pending; }, reset: () => { pending = false; },
    mutate: (input: SpotQuoteInput, callbacks: { onSuccess: (data: SpotQuote) => void; onError: (cause: Error) => void }) => {
      pending = true; calls.push({ input, ...callbacks });
    } };
  hooks.useId = () => ':test:';
  hooks.useRef = (initial: unknown) => { const slot = cursor++; if (!(slot in state)) state[slot] = { current: initial }; return state[slot]; };
  hooks.useState = (initial: unknown) => {
    const slot = cursor++;
    if (!(slot in state)) state[slot] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [state[slot], (value: unknown) => {
      const next = typeof value === 'function' ? (value as (previous: unknown) => unknown)(state[slot]) : value;
      if (!Object.is(next, state[slot])) { state[slot] = next; dirty = true; }
    }];
  };
  hooks.useEffect = (fn: () => (() => void) | void, deps: unknown[]) => {
    const slot = cursor++, previous = effects[slot];
    if (!previous || deps.some((value, index) => value !== previous.deps[index])) {
      effects[slot] = { deps };
      queue.push(() => { previous?.cleanup?.(); effects[slot].cleanup = fn() || undefined; });
    }
  };
  loader._load = (name, parent, main) => {
    if (name === '@/lib/hooks/useFleet') return { useQuoteCities: () => ({ data: [{ name: 'Ljubljana', country: 'SI' }] }), useSpotQuote: () => mutation };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user }) };
    return oldLoad(name, parent, main);
  };
  let block: SpotQuoteBlock = { id: 'quote-one', kind: 'spot-quote', span: 'half', defaultMarginPct: 20 };
  let tree: unknown;
  function setup() {
    delete require.cache[require.resolve('./SpotQuoteBlock')];
    const { SpotQuoteView } = require('./SpotQuoteBlock') as { SpotQuoteView: (props: { block: SpotQuoteBlock }) => unknown };
    function render() {
      let rounds = 0;
      do {
        assert.ok(++rounds < 5, 'effect loop');
        cursor = 0; dirty = false; queue = [];
        tree = SpotQuoteView({ block }); queue.forEach((effect) => effect());
      } while (dirty);
      return nodes(tree);
    }
    const field = (key: string) => render().find((node) => String(node.props.id).endsWith(`-${key}`))!;
    const h = {
      calls, render, text: () => { render(); return text(tree); },
      value: (key: string) => field(key).props.value,
      change: (key: string, value: string) => { (field(key).props.onChange as (event: unknown) => void)({ target: { value } }); render(); },
      submit: () => { (render().find((node) => node.type === 'form')!.props.onSubmit as (event: unknown) => void)({ preventDefault() {} }); render(); },
      success: (index: number, data = result) => { pending = false; calls[index].onSuccess(data); render(); },
      failure: (index: number) => { pending = false; calls[index].onError(new Error('Temporary calculation failure')); render(); },
      setUser: (value: typeof user) => { user = value; render(); },
      setBlock: (value: Partial<SpotQuoteBlock>) => { block = { ...block, ...value }; render(); },
      unmount: () => { effects.forEach((effect) => effect.cleanup?.()); },
    };
    render(); return h;
  }
  try { run(setup()); } finally {
    effects.forEach((effect) => effect.cleanup?.());
    Object.assign(hooks, original); loader._load = oldLoad;
    delete require.cache[require.resolve('./SpotQuoteBlock')];
  }
}

test('blank override fields stay absent; entered zeros and decimal commas reach the typed request', () => {
  assert.deepEqual(buildSpotQuoteInput(initialSpotQuoteForm()).input,
    { origin: 'Ljubljana', destination: 'Munich', equipment: 'tautliner', margin_pct: 12 });
  const form = { ...initialSpotQuoteForm(0), distance_km: '1000', driver_days: '2', fuel_price_eur_l: '1,5', toll_rate_eur_km: '0' };
  assert.deepEqual(buildSpotQuoteInput(form).input, { origin: 'Ljubljana', destination: 'Munich', equipment: 'tautliner',
    margin_pct: 0, distance_km: 1000, driver_days: 2, costs: { fuel_price_eur_l: 1.5, toll_rate_eur_km: 0 } });
  for (const patch of [{ origin: ' ' }, { distance_km: '0' }, { distance_km: 'Infinity' }, { fuel_price_eur_l: '-1' },
    { driver_days: '1.5' }, { margin_pct: '' }, { margin_pct: '51' }, { distance_km: '0x10' }]) {
    assert.ok(buildSpotQuoteInput({ ...form, ...patch }).error);
  }
});

test('all controls have unique associated labels; native form submission includes actual overrides', () => harness((h) => {
  const elements = h.render(), controls = elements.filter((node) => node.type === 'input' || node.type === 'select');
  assert.equal(new Set(controls.map((node) => node.props.id)).size, controls.length);
  for (const control of controls) assert.ok(elements.some((node) => node.type === 'label' && node.props.htmlFor === control.props.id));
  h.change('distance_km', '1000'); h.change('fuel_price_eur_l', '0'); h.submit(); h.submit();
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].input.distance_km, 1000);
  assert.equal(h.calls[0].input.costs?.fuel_price_eur_l, 0);
  assert.ok(h.render().find((node) => node.type === 'button')?.props.disabled);
}));

test('current result shows route, achieved margin and source age; any edit hides it', () => harness((h) => {
  h.submit(); h.success(0);
  assert.match(h.text(), /Ljubljana.*Munich/);
  assert.match(h.text(), /margin on selling price.*16.67/);
  assert.match(h.text(), /Reference price date: unknown/);
  assert.match(h.text(), /not a market offer/);
  h.change('destination', 'Vienna');
  assert.doesNotMatch(h.text(), /Break-even cost/);
}));

test('editing pending input ignores late success and late error; retry keeps the new route', () => harness((h) => {
  h.submit(); h.change('destination', 'Vienna'); h.success(0);
  assert.doesNotMatch(h.text(), /Break-even cost/);
  h.submit(); h.change('origin', 'Koper'); h.failure(1);
  assert.doesNotMatch(h.text(), /Temporary calculation failure/);
  h.submit(); assert.equal(h.calls[2].input.destination, 'Vienna'); assert.equal(h.calls[2].input.origin, 'Koper');
}));

test('failure preserves entered costs and retry; invalid input creates no request', () => harness((h) => {
  h.change('fuel_price_eur_l', '1,6'); h.submit(); h.failure(0);
  assert.match(h.text(), /Temporary calculation failure/);
  assert.equal(h.value('fuel_price_eur_l'), '1,6'); h.submit();
  assert.equal(h.calls[1].input.costs?.fuel_price_eur_l, 1.6); h.success(1);
  h.change('distance_km', '-5'); h.submit();
  assert.equal(h.calls.length, 2); assert.match(h.text(), /Road distance/);
}));

test('session, block defaults and unmount invalidate earlier callbacks; signed-out submit is inert', () => harness((h) => {
  h.submit(); h.setUser({ id: 'other', company_id: 'other-company' }); h.success(0);
  assert.doesNotMatch(h.text(), /Break-even cost/);
  h.submit(); h.setBlock({ defaultMarginPct: 25 }); h.success(1);
  assert.equal(h.value('margin_pct'), '25'); assert.doesNotMatch(h.text(), /Break-even cost/);
  h.submit(); h.unmount(); h.success(2);
  assert.doesNotMatch(h.text(), /Break-even cost/);
  h.setUser(null); h.submit(); assert.equal(h.calls.length, 3);
}));

test('an older response without estimate provenance fails visibly instead of rendering an unchecked result', () => harness((h) => {
  h.submit(); h.success(0, { ...result, assumptions: undefined } as unknown as SpotQuote);
  assert.match(h.text(), /Estimate details are unavailable/);
  assert.doesNotMatch(h.text(), /Break-even cost/);
}));
