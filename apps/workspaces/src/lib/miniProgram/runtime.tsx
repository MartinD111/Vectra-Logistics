'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MiniProgramConfig, Row } from './blocks';
import { hydrateInstalledPlugins, getPlugin, usePlugins } from './plugins/registry';
import { defaultVariables, emptyEvalResult, emptyRuntimeState, evaluateAsync, type EvalResult, type RuntimeState } from './evaluate';
import { EvaluationScheduler } from './evaluationScheduler';
import { renderText } from './workbook';
import { executionSignature } from './executionSignature';

export { emptyRuntimeState, evaluateAsync } from './evaluate';
export type { EvalResult, RuntimeState } from './evaluate';

/** Include columns introduced after the first row, retaining their data order. */
export function columnsOf(rows: Row[]): string[] {
  return Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
}

export function resolvePlaceholders(template: string, row: Row | undefined, vars: Record<string, unknown>): string {
  return renderText(template, row, vars);
}

export interface RuntimeApi {
  state: RuntimeState;
  rawState: RuntimeState;
  result: EvalResult;
  /** Last successful rows for read-only display while fresh actions stay blocked. */
  displayResult: EvalResult;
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
  restoreState: (state: RuntimeState) => void;
}

const RuntimeContext = createContext<RuntimeApi | null>(null);

export function RuntimeProvider({ config, children, preview = true, debounceMs = 0 }: { config: MiniProgramConfig; children: ReactNode; preview?: boolean; debounceMs?: number }) {
  const [state, setState] = useState<RuntimeState>(emptyRuntimeState);
  const plugins = usePlugins();
  const [evaluation, setEvaluation] = useState<{
    state: RuntimeState; signature: string; plugins: typeof plugins;
    result: EvalResult; error: string | null;
  } | null>(null);
  const [lastResult, setLastResult] = useState<EvalResult>(emptyEvalResult);
  const [scheduler] = useState(() => new EvaluationScheduler<EvalResult>());
  const signature = useMemo(() => executionSignature(config.blocks), [config.blocks]);
  const defaults = useMemo(() => defaultVariables(config.blocks), [config.blocks]);

  useEffect(() => { void hydrateInstalledPlugins(); }, []);
  useEffect(() => {
    if (!preview) return;
    scheduler.schedule(
      (signal) => evaluateAsync(config.blocks, state, { signal, getPlugin }),
      (result) => {
        setLastResult(result);
        setEvaluation({ state, signature, plugins, result, error: null });
      },
      (error: unknown) => setEvaluation({ state, signature, plugins, result: emptyEvalResult(), error: error instanceof Error ? error.message : 'Program evaluation failed' }),
      debounceMs,
    );
    return () => scheduler.cancel();
    // The signature includes every engine-relevant field, but not display labels.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, state, plugins, preview, debounceMs, scheduler]);

  // Hide old output in the same render as an input/config change. Waiting for
  // effect cleanup would leave a frame where an outdated result can be exported.
  const current = evaluation?.state === state && evaluation.signature === signature && evaluation.plugins === plugins;
  const empty = useMemo(emptyEvalResult, []);
  const result = preview && current && evaluation ? evaluation.result : empty;
  const displayResult = !preview ? empty : current ? result : lastResult;
  const api = useMemo<RuntimeApi>(() => ({
    rawState: state,
    state: { ...state, vars: { ...defaults, ...state.vars, ...result.vars } },
    result,
    displayResult,
    busy: preview && !current,
    error: current ? evaluation?.error ?? null : null,
    setInput: (blockId, rows) => setState((s) => ({ ...s, inputs: { ...s.inputs, [blockId]: rows }, pluginOutputs: {} })),
    clearInput: (blockId) => setState((s) => {
      const inputs = { ...s.inputs };
      delete inputs[blockId];
      return { ...s, inputs, pluginOutputs: {} };
    }),
    setVar: (key, value) => setState((s) => Object.is(s.vars[key], value) ? s : ({ ...s, vars: { ...s.vars, [key]: value }, pluginOutputs: {} })),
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
    restoreState: (snapshot) => { setLastResult(emptyEvalResult()); setState(structuredClone(snapshot)); },
  }), [state, defaults, result, displayResult, current, evaluation, preview]);

  return <RuntimeContext.Provider value={api}>{children}</RuntimeContext.Provider>;
}

export function useRuntime(): RuntimeApi {
  const context = useContext(RuntimeContext);
  if (!context) throw new Error('useRuntime must be used within a RuntimeProvider');
  return context;
}
