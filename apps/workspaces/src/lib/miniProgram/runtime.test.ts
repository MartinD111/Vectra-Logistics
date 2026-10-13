import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import type { MiniProgramConfig } from './blocks';
import type { EvalResult } from './evaluate';
import type { RuntimeApi } from './runtime';

// Real provider callbacks/effects, controlled evaluation. Layout is tested separately.
test('provider keeps readonly preview but blocks stale actions immediately and skips label-only work', async () => {
  const hooks = React as unknown as Record<string, unknown>;
  const saved = { useState: hooks.useState, useEffect: hooks.useEffect, useMemo: hooks.useMemo };
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const originalLoad = loader._load;
  const values: unknown[] = [];
  const dependencies: (readonly unknown[] | undefined)[] = [];
  const cleanups: Record<number, (() => void) | undefined> = {};
  const effects: (() => void)[] = [];
  let cursor = 0;
  const changed = (index: number, deps?: readonly unknown[]) => !deps || !dependencies[index] || deps.some((value, i) => !Object.is(value, dependencies[index]![i]));
  hooks.useState = (initial: unknown) => {
    const index = cursor++;
    if (!(index in values)) values[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [values[index], (next: unknown) => { values[index] = typeof next === 'function' ? (next as (previous: unknown) => unknown)(values[index]) : next; }];
  };
  hooks.useMemo = (make: () => unknown, deps: readonly unknown[]) => {
    const index = cursor++;
    if (changed(index, deps)) { values[index] = make(); dependencies[index] = deps; }
    return values[index];
  };
  hooks.useEffect = (effect: () => (() => void) | void, deps?: readonly unknown[]) => {
    const index = cursor++;
    if (changed(index, deps)) {
      dependencies[index] = deps;
      effects.push(() => { cleanups[index]?.(); cleanups[index] = effect() || undefined; });
    }
  };
  const plugins: unknown[] = [];
  const pending: { resolve: (result: EvalResult) => void; reject: (error: Error) => void }[] = [];
  loader._load = (name, parent, main) => {
    if (name === './plugins/registry') return { hydrateInstalledPlugins: async () => {}, getPlugin() {}, usePlugins: () => plugins };
    const loaded = originalLoad(name, parent, main);
    if (name === './evaluate') return { ...(loaded as object), evaluateAsync: () => new Promise<EvalResult>((resolve, reject) => { pending.push({ resolve, reject }); }) };
    return loaded;
  };
  const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  try {
    const { RuntimeProvider } = require('./runtime') as typeof import('./runtime');
    let config: MiniProgramConfig = { version: 2, meta: { title: 'Test' }, blocks: [{ id: 'table', kind: 'table', columns: [] }] };
    const render = (preview = true): RuntimeApi => {
      cursor = 0;
      return (RuntimeProvider({ config, preview, children: null }) as React.ReactElement<{ value: RuntimeApi }>).props.value;
    };
    const commit = async () => { effects.splice(0).forEach(effect => effect()); await settle(); };
    const rows = [{ amount: 5 }];
    const result: EvalResult = { inputTo: { table: rows }, outputOf: { table: rows }, final: rows, vars: {} };
    assert.equal(render().busy, true);
    await commit();
    pending[0].resolve(result);
    await settle();
    let api = render();
    assert.equal(api.busy, false);
    assert.equal(api.result.final, rows);
    config = { ...config, blocks: [{ ...config.blocks[0], maxHeight: 900 } as typeof config.blocks[number]] };
    assert.equal(render().result.final, rows);
    await commit();
    assert.equal(pending.length, 1);
    api.setVar('query', 'new');
    api = render(); // Before effect cleanup, stale export is already impossible.
    assert.equal(api.busy, true);
    assert.deepEqual(api.result.final, []);
    assert.equal(api.displayResult.final, rows);
    await commit();
    pending[1].reject(new Error('Invalid transform'));
    await settle();
    api = render();
    assert.equal(api.error, 'Invalid transform');
    assert.deepEqual(api.displayResult.final, []);
    assert.deepEqual(render(false).result.final, []);
    await commit();
  } finally {
    Object.values(cleanups).forEach(cleanup => cleanup?.());
    Object.assign(hooks, saved);
    loader._load = originalLoad;
  }
});
