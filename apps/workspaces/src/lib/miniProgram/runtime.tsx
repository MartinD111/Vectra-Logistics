'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MiniProgramConfig, Row } from './blocks';
import { hydrateInstalledPlugins, getPlugin, usePlugins } from './plugins/registry';
import { emptyEvalResult, emptyRuntimeState, evaluateAsync, type EvalResult, type RuntimeState } from './evaluate';

export { emptyRuntimeState, evaluateAsync } from './evaluate';
export type { EvalResult, RuntimeState } from './evaluate';

/** Include columns introduced after the first row, retaining their data order. */
export function columnsOf(rows: Row[]): string[] {
  return Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
}

export function resolvePlaceholders(template: string, row: Row | undefined, vars: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path: string) => {
    const value = path.startsWith('vars.') ? vars[path.slice(5)] : row?.[path] ?? vars[path];
    return value === null || value === undefined ? '' : String(value);
  });
}

export interface RuntimeApi {
  state: RuntimeState;
  result: EvalResult;
  busy: boolean;
  error: string | null;
  setInput: (blockId: string, rows: Row[]) => void;
  clearInput: (blockId: string) => void;
  setVar: (key: string, value: unknown) => void;
  setVars: (values: Record<string, unknown>) => void;
  addRecord: (row: Row) => void;
  removeRecord: (index: number) => void;
  setPluginOutput: (blockId: string, rows: Row[] | null) => void;
  resetAll: () => void;
}

const RuntimeContext = createContext<RuntimeApi | null>(null);

export function RuntimeProvider({ config, children, preview = true }: { config: MiniProgramConfig; children: ReactNode; preview?: boolean }) {
  const [state, setState] = useState<RuntimeState>(emptyRuntimeState);
  const plugins = usePlugins();
  const [evaluation, setEvaluation] = useState<{
    state: RuntimeState; blocks: MiniProgramConfig['blocks']; plugins: typeof plugins;
    result: EvalResult; error: string | null;
  } | null>(null);

  useEffect(() => { void hydrateInstalledPlugins(); }, []);
  useEffect(() => {
    if (!preview) return;
    const controller = new AbortController();
    evaluateAsync(config.blocks, state, { signal: controller.signal, getPlugin })
      .then((result) => {
        if (!controller.signal.aborted) setEvaluation({ state, blocks: config.blocks, plugins, result, error: null });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setEvaluation({ state, blocks: config.blocks, plugins, result: emptyEvalResult(), error: error instanceof Error ? error.message : 'Program evaluation failed' });
      });
    return () => controller.abort();
  }, [config.blocks, state, plugins, preview]);

  // Hide old output in the same render as an input/config change. Waiting for
  // effect cleanup would leave a frame where an outdated result can be exported.
  const current = evaluation?.state === state && evaluation.blocks === config.blocks && evaluation.plugins === plugins;
  const result = current && evaluation ? evaluation.result : emptyEvalResult();
  const api = useMemo<RuntimeApi>(() => ({
    state: { ...state, vars: { ...state.vars, ...result.vars } },
    result,
    busy: preview && !current,
    error: current ? evaluation?.error ?? null : null,
    setInput: (blockId, rows) => setState((s) => ({ ...s, inputs: { ...s.inputs, [blockId]: rows }, pluginOutputs: {} })),
    clearInput: (blockId) => setState((s) => {
      const inputs = { ...s.inputs };
      delete inputs[blockId];
      return { ...s, inputs, pluginOutputs: {} };
    }),
    setVar: (key, value) => setState((s) => ({ ...s, vars: { ...s.vars, [key]: value }, pluginOutputs: {} })),
    setVars: (values) => setState((s) => ({ ...s, vars: { ...s.vars, ...values }, pluginOutputs: {} })),
    addRecord: (row) => setState((s) => ({ ...s, records: [...s.records, row], pluginOutputs: {} })),
    removeRecord: (index) => setState((s) => ({ ...s, records: s.records.filter((_, i) => i !== index), pluginOutputs: {} })),
    setPluginOutput: (blockId, rows) => setState((s) => {
      const pluginOutputs = { ...s.pluginOutputs };
      if (rows === null) delete pluginOutputs[blockId];
      else pluginOutputs[blockId] = rows;
      return { ...s, pluginOutputs };
    }),
    resetAll: () => setState(emptyRuntimeState()),
  }), [state, result, current, evaluation, preview]);

  return <RuntimeContext.Provider value={api}>{children}</RuntimeContext.Provider>;
}

export function useRuntime(): RuntimeApi {
  const context = useContext(RuntimeContext);
  if (!context) throw new Error('useRuntime must be used within a RuntimeProvider');
  return context;
}
