import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { emptyMiniProgram } from '../../lib/miniProgram/blocks';
import { emptyRuntimeState } from '../../lib/miniProgram/evaluate';

interface Element { type: unknown; props: Record<string, any> }
function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const element = tree as Element;
  return [element, ...nodes(element.props.children)];
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('history uses the versioned API, saves raw inputs, requires explicit restore and ignores a late unmounted response', async () => {
  const hooks = React as unknown as Record<string, any>;
  const saved = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
  const state: any[] = [], effects: { deps?: unknown[]; cleanup?: () => void }[] = [];
  let index = 0, updatesAfterUnmount = 0, unmounted = false;
  hooks.useState = (initial: unknown) => {
    const slot = index++; if (!(slot in state)) state[slot] = initial;
    return [state[slot], (value: unknown) => { if (unmounted) updatesAfterUnmount++; state[slot] = value; }];
  };
  hooks.useRef = (initial: unknown) => { const slot = index++; return state[slot] ?? (state[slot] = { current: initial }); };
  hooks.useEffect = (effect: () => (() => void) | void, deps: unknown[]) => {
    const slot = index++, previous = effects[slot];
    if (!previous || deps.some((value, i) => value !== previous.deps?.[i])) {
      previous?.cleanup?.(); effects[slot] = { deps, cleanup: effect() || undefined };
    }
  };
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load;
  const config = emptyMiniProgram('Synthetic'), rawState = { ...emptyRuntimeState(), inputs: { input: [{ VIN: 'TESTVIN-A' }] }, vars: { T1: true } };
  const item = { id: 'saved-id', label: 'Saved', status: 'final', created_at: '2026-10-24T12:00:00Z' };
  const snapshot = { ...item, definition: config, state: rawState, results: { outputOf: {}, vars: { derived: 3 } } };
  const calls: { path: string; method: string; body?: any }[] = [];
  let restored: unknown = null, releaseLate: ((value: unknown) => void) | undefined, delay = false;
  loader._load = (name, parent, main) => {
    if (name === '@/lib/miniProgram/runtime') return { useRuntime: () => ({ rawState, state: { ...rawState, vars: { T1: true, derived: 3 } }, result: snapshot.results, busy: false, error: null }) };
    if (name === '@/lib/miniProgram/snapshots') return require('../../lib/miniProgram/snapshots');
    if (name === '@/lib/api/client') return { apiFetch: async (path: string, method = 'GET', body?: unknown) => {
      calls.push({ path, method, body });
      if (path.endsWith('/saved-id')) {
        if (delay) return new Promise(resolve => { releaseLate = resolve; });
        return { snapshot };
      }
      return method === 'POST' ? { snapshot: item } : { snapshots: [item] };
    } };
    return original(name, parent, main);
  };
  try {
    const { ExecutionHistory } = require('./ExecutionHistory');
    const render = () => { index = 0; return nodes(ExecutionHistory({ programId: 'program-id', config, onRestore: (value: unknown) => { restored = value; } })); };
    let tree = render(); await flush(); tree = render();
    assert.equal(calls[0].path, '/api/v1/projects/programs/program-id/snapshots');
    tree.find(n => n.type === 'button' && n.props.children === 'Save final execution')!.props.onClick();
    await flush(); tree = render();
    const post = calls.find(call => call.method === 'POST')!;
    assert.deepEqual(post.body.state, rawState);
    assert.equal(post.body.state.vars.derived, undefined);
    assert.equal(post.body.results.vars.derived, 3);
    assert.match(post.body.requestKey, /^[0-9a-f-]{36}$/);
    tree.find(n => n.type === 'button' && n.props.children === 'Review restore')!.props.onClick();
    await flush(); tree = render();
    assert.equal(restored, null);
    tree.find(n => n.type === 'button' && n.props.children === 'Restore execution')!.props.onClick();
    assert.deepEqual(restored, snapshot);
    delay = true; tree = render();
    tree.find(n => n.type === 'button' && n.props.children === 'Review restore')!.props.onClick();
    effects.forEach(effect => effect?.cleanup?.()); unmounted = true;
    releaseLate!({ snapshot }); await flush();
    assert.equal(updatesAfterUnmount, 0);
  } finally { loader._load = original; Object.assign(hooks, saved); }
});
