import assert from 'node:assert/strict';
import { test } from 'node:test';
import Module from 'node:module';
import React from 'react';
import type { DispatchToday, DispatchTodayLoad } from '@/lib/api/dispatch.api';

type Element = { type: unknown; props: Record<string, unknown> };
type Listener = (event: KeyboardEvent) => void;

function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element;
  return [node, ...nodes(node.props.children)];
}

function text(tree: unknown): string {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  if (Array.isArray(tree)) return tree.map(text).join('');
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return '';
  return text((tree as Element).props.children);
}

const baseLoad = (id: string, patch: Partial<DispatchTodayLoad> = {}): DispatchTodayLoad => ({
  id,
  load_number: `LD-${id}`,
  status: 'open',
  lifecycle_status: 'draft',
  client: 'Client',
  driver: null,
  vehicle_plate: null,
  capacity: { weight_kg: 1000, pallets: 2, volume_m3: 3 },
  credit: { blocked: false, reason: null },
  created_at: '2026-10-15T08:00:00.000Z',
  ...patch,
});

function today(loads: DispatchTodayLoad[]): DispatchToday {
  return {
    summary: {
      open: loads.filter((load) => load.status === 'open').length,
      assigned: loads.filter((load) => load.status === 'assigned').length,
      transit: loads.filter((load) => load.status === 'transit').length,
      exception: loads.filter((load) => load.status === 'exception').length,
      total: loads.length,
    },
    loads,
    generated_at: '2026-10-15T08:00:00.000Z',
  };
}

function setup() {
  const hooks = React as unknown as Record<string, (...args: never[]) => unknown>;
  const savedHooks = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect, useMemo: hooks.useMemo, useCallback: hooks.useCallback };
  const values: unknown[] = [];
  const effects: Array<{ deps?: readonly unknown[]; cleanup?: () => void }> = [];
  let cursor = 0;
  hooks.useState = ((initial: unknown) => {
    const slot = cursor++;
    if (!(slot in values)) values[slot] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [values[slot], (next: unknown) => { values[slot] = typeof next === 'function' ? (next as (previous: unknown) => unknown)(values[slot]) : next; }];
  }) as (...args: never[]) => unknown;
  hooks.useRef = ((initial: unknown) => {
    const slot = cursor++;
    if (!(slot in values)) values[slot] = { current: initial };
    return values[slot];
  }) as (...args: never[]) => unknown;
  hooks.useCallback = ((fn: unknown) => fn) as (...args: never[]) => unknown;
  hooks.useMemo = ((factory: () => unknown) => factory()) as (...args: never[]) => unknown;
  hooks.useEffect = ((effect: () => (() => void) | void, deps?: readonly unknown[]) => {
    const slot = cursor++;
    const previous = effects[slot];
    if (!previous || !deps || deps.some((item, index) => item !== previous.deps?.[index])) {
      previous?.cleanup?.();
      effects[slot] = { deps, cleanup: effect() ?? undefined };
    }
  }) as (...args: never[]) => unknown;

  const listeners = new Set<Listener>();
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  const originalHTMLElement = globalThis.HTMLElement;
  class FakeElement {
    constructor(private readonly kind: 'plain' | 'typing' | 'dialog' | 'button' = 'plain') {}
    closest(selector: string) {
      if (this.kind === 'dialog' || (this.kind === 'button' && selector.includes('button'))) return {};
      return this.kind === 'typing' && selector.includes('input') ? {} : null;
    }
  }
  const fakeDocument = {
    documentElement: {
      dataset: {},
      removeAttribute() {},
      setAttribute() {},
      getAttribute() { return null; },
    },
    addEventListener(type: string, listener: Listener) { if (type === 'keydown') listeners.add(listener); },
    removeEventListener(type: string, listener: Listener) { if (type === 'keydown') listeners.delete(listener); },
  };
  Object.assign(globalThis, {
    document: fakeDocument,
    window: { requestAnimationFrame(callback: () => void) { callback(); return 1; } },
    HTMLElement: FakeElement,
  });

  let pushed: string[] = [];
  let refetches = 0;
  let query: { data?: DispatchToday; isLoading: boolean; isError: boolean; refetch: () => void } = {
    data: today([baseLoad('one'), baseLoad('two')]), isLoading: false, isError: false, refetch: () => { refetches++; },
  };
  const AssignmentModal = () => null;
  const ConsolidationHubDrawer = () => null;
  const moduleApi = Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown };
  const originalLoad = moduleApi._load;
  moduleApi._load = (request, parent, isMain) => {
    if (request === 'next/navigation') return { useRouter: () => ({ push: (path: string) => pushed.push(path) }) };
    if (request === '@/lib/hooks/useDispatchToday') return { useDispatchToday: () => query };
    if (request === '@/lib/hooks/useTenantWorkspace') return { useCurrentWorkspace: () => ({ data: { company_id: 'tenant' } }) };
    if (request === '@/lib/hooks/useControlTower') return { useControlTower: () => ({ funnel: { metrics: { pending_margin_review_count: 0, active_tenders_count: 0, auto_tender_win_rate: 0, avg_acceptance_minutes: 0 }, stages: { pending_review: [], exhausted: [] } }, isLoading: false }) };
    if (request === '@/components/projectPage/LoadAssignmentModal') return { LoadAssignmentModal: AssignmentModal };
    if (request === '@/components/dispatch/ConsolidationHubDrawer') return { ConsolidationHubDrawer };
    if (request === 'lucide-react') return new Proxy({}, { get: () => () => null });
    return originalLoad(request, parent, isMain);
  };
  delete require.cache[require.resolve('./DispatchToday')];
  const component = require('./DispatchToday') as typeof import('./DispatchToday');
  moduleApi._load = originalLoad;

  const render = () => { cursor = 0; return component.DispatchToday({ slug: 'acme' }); };
  const key = (key: string, target: EventTarget | null = null) => {
    let prevented = false;
    listeners.forEach(listener => listener({ key, target, preventDefault: () => { prevented = true; } } as unknown as KeyboardEvent));
    return prevented;
  };
  return {
    component,
    render,
    key,
    setQuery(next: typeof query) { query = next; },
    pushed: () => pushed,
    refetches: () => refetches,
    assignmentOpen() { return Boolean(nodes(render()).find(node => node.type === AssignmentModal)?.props.isOpen); },
    buttonTarget: () => new FakeElement('button') as unknown as EventTarget,
    typingTarget: () => new FakeElement('typing') as unknown as EventTarget,
    dialogTarget: () => new FakeElement('dialog') as unknown as EventTarget,
    restore() {
      effects.forEach(effect => effect?.cleanup?.());
      Object.assign(hooks, savedHooks);
      Object.assign(globalThis, { document: originalDocument, window: originalWindow, HTMLElement: originalHTMLElement });
    },
  };
}

test('renders loading, error retry, and an empty success queue', () => {
  const s = setup();
  try {
    s.setQuery({ isLoading: true, isError: false, refetch() {} });
    assert.match(text(s.render()), /Loading today's dispatch queue/);
    let retries = 0;
    s.setQuery({ isLoading: false, isError: true, refetch: () => { retries++; } });
    const errorTree = s.render();
    assert.ok(nodes(errorTree).some(node => node.props.role === 'alert'));
    (nodes(errorTree).find(node => text(node).trim() === 'Try again')!.props.onClick as () => void)();
    assert.equal(retries, 1);
    s.setQuery({ data: today([]), isLoading: false, isError: false, refetch() {} });
    assert.match(text(s.render()), /No active loads today/);
  } finally { s.restore(); }
});

test('uses the server credit semaphore for reason text and disabled assignment', () => {
  const s = setup();
  try {
    s.setQuery({ data: today([
      baseLoad('overdue', { credit: { blocked: true, reason: 'credit_overdue' } }),
      baseLoad('unavailable', { credit: { blocked: true, reason: 'credit_data_unavailable' } }),
    ]), isLoading: false, isError: false, refetch() {} });
    const tree = s.render();
    assert.match(text(tree), /Overdue payment history/);
    assert.match(text(tree), /Credit data unavailable/);
    const assignButtons = nodes(tree).filter(node => node.type === 'button' && text(node).trim() === 'Assign');
    assert.equal(assignButtons.length, 2);
    assert.ok(assignButtons.every(button => button.props.disabled === true));
    s.key('a');
    assert.equal(s.assignmentOpen(), false);
  } finally { s.restore(); }
});

test('keyboard navigation, tower routing, and assignment respect safeguards', () => {
  const s = setup();
  try {
    s.setQuery({ data: today([
      baseLoad('blocked', { credit: { blocked: true, reason: 'credit_limit_exceeded' } }),
      baseLoad('ready'),
      baseLoad('assigned', { status: 'assigned' }),
    ]), isLoading: false, isError: false, refetch() {} });
    s.render();
    assert.equal(s.key('a'), false);
    assert.equal(s.assignmentOpen(), false);
    assert.equal(s.key('j'), true);
    s.render();
    assert.equal(s.key('ArrowDown'), true);
    s.render();
    assert.equal(s.key('a'), false);
    assert.equal(s.assignmentOpen(), false);
    assert.equal(s.key('ArrowUp'), true);
    s.render();
    assert.equal(s.key('Enter', s.buttonTarget()), false);
    assert.equal(s.key('Enter'), true);
    assert.deepEqual(s.pushed(), ['/w/acme/tower?load=ready']);
    assert.equal(s.key('a'), true);
    assert.equal(s.assignmentOpen(), true);
    assert.equal(s.key('Enter'), false);
    assert.equal(s.key('a', s.typingTarget()), false);
    assert.equal(s.key('a', s.dialogTarget()), false);
  } finally { s.restore(); }
});
