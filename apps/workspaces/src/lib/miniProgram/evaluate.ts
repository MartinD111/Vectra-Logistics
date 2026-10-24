import { applyStep, projectColumns } from '../programBuilder/engine';
import { getDataSource, sourceKey, ROW_PRODUCING_KINDS, type Block, type Row } from './blocks';
import type { PluginBlockManifest } from './plugins/manifest';
import { runInSandbox } from './plugins/sandbox';
import { lookupRows } from './lookup';
import { expression, validExpression, validOperation, operationSources, processRows } from './dataOperations';

export interface RuntimeState {
  inputs: Record<string, Row[]>;
  vars: Record<string, unknown>;
  records: Row[];
  pluginOutputs: Record<string, Row[]>;
}

export interface EvalResult {
  inputTo: Record<string, Row[]>;
  outputOf: Record<string, Row[]>;
  final: Row[];
  vars: Record<string, unknown>;
}

export const emptyRuntimeState = (): RuntimeState => ({ inputs: {}, vars: {}, records: [], pluginOutputs: {} });
export const emptyEvalResult = (): EvalResult => ({ inputTo: {}, outputOf: {}, final: [], vars: {} });
export const defaultVariables = (blocks: Block[]): Record<string, unknown> => Object.fromEntries(blocks.flatMap(b => b.kind === 'form' && b.target === 'vars' ? b.fields.filter(f => f.defaultValue !== undefined).map(f => [f.key, f.defaultValue]) : []));

export interface EvaluationOptions {
  signal?: AbortSignal;
  getPlugin?: (id: string) => PluginBlockManifest | undefined;
  runCode?: typeof runInSandbox;
  beforeBlock?: (block: Block, index: number) => Promise<void>;
  afterBlock?: (block: Block, index: number, rows: Row[]) => void;
}

export class ProgramEvaluationError extends Error {
  constructor(public blockId: string, public stepIndex: number, message: string) {
    super(message);
    this.name = 'ProgramEvaluationError';
  }
}

export function rowCodeSource(code: string): string {
  return `const transform = function(row) {\n${code}\n};\nreturn rows.flatMap((row, index) => {\n` +
    `const copy = { ...row };\ntry { return transform(copy) === false ? [] : [copy]; }\n` +
    `catch (error) { throw new Error('Row ' + (index + 1) + ': ' + error.message); }\n});`;
}

/** Execute each block once, awaiting custom transforms before downstream work. */
export async function evaluateAsync(blocks: Block[], state: RuntimeState, options: EvaluationOptions = {}): Promise<EvalResult> {
  const result = emptyEvalResult();
  const defaults = defaultVariables(blocks);
  result.vars = { ...defaults, ...state.vars };
  const runCode = options.runCode ?? runInSandbox;
  const assertActive = () => {
    if (options.signal?.aborted) throw new DOMException('Execution cancelled', 'AbortError');
  };
  let current: Row[] = [];
  let ready = false;
  const readyOf: Record<string, boolean> = {};
  for (let index = 0; index < blocks.length; index++) {
    assertActive();
    const block = blocks[index];
    try {
      await options.beforeBlock?.(block, index);
      assertActive();
      if (Object.prototype.hasOwnProperty.call(result.outputOf, block.id)) throw new Error('Duplicate block identifier');
      const key = sourceKey(getDataSource(block));
      if (key && !Object.prototype.hasOwnProperty.call(result.outputOf, key)) {
        throw new Error('The selected data source must be an earlier block. Check the block order.');
      }
      const input = key ? result.outputOf[key] : current;
      ready = key ? readyOf[key] : ready;
      result.inputTo[block.id] = input;
      if (block.when !== undefined) {
        if (!validExpression(block.when)) throw new Error('Invalid block condition');
        if (!expression(block.when, {}, result.vars)) {
          result.outputOf[block.id] = [];
          readyOf[block.id] = false;
          current = []; ready = false;
          continue;
        }
      }
      const customCode = async (source: string, rows: Row[]): Promise<Row[]> => {
        const output = await runCode(source, { rows, config: {}, vars: result.vars }, { signal: options.signal });
        return output.rows ?? rows;
      };
      switch (block.kind) {
        case 'file-input':
        case 'paste-input': current = state.inputs[block.id] ?? []; ready = Object.hasOwn(state.inputs, block.id); break;
        case 'telematics-source': {
          ready = Object.hasOwn(state.inputs, block.id);
          let rows = state.inputs[block.id] ?? [];
          if (block.vehicleFilter?.trim()) {
            const q = block.vehicleFilter.trim().toLowerCase();
            rows = rows.filter((r) => String(r.plate || '').toLowerCase().includes(q));
          }
          if (block.limit && block.limit > 0) {
            rows = rows.slice(0, block.limit);
          }
          current = rows;
          break;
        }
        case 'columns': current = block.columns.length ? projectColumns(input, block.columns) : input; break;
        case 'data-process': {
          if (!validOperation(block.operation)) throw new Error('Invalid data operation');
          for (const ref of operationSources(block.operation)) {
            if (!Object.hasOwn(result.outputOf, ref.blockId) || !blocks.slice(0, index).some(b => b.id === ref.blockId && ROW_PRODUCING_KINDS.includes(b.kind))) throw new Error('Data operation sources must be earlier datasets');
          }
          if (block.operation.op === 'select') {
            const ref = block.operation.choices.find(choice => !!expression(choice.when, {}, result.vars))?.source ?? block.operation.fallback;
            if (!readyOf[ref.blockId]) throw new Error('Load the selected input before using results.');
            current = result.outputOf[ref.blockId]; ready = true;
          } else {
            if (!ready) throw new Error('Load the calculation input before using results.');
            current = processRows(block.operation, input, result.vars);
          }
          break;
        }
        case 'lookup': {
          for (const ref of [block.dataSource, block.lookupSource]) {
            const source = blocks.slice(0, index).find(candidate => candidate.id === ref?.blockId);
            if (!source || !ROW_PRODUCING_KINDS.includes(source.kind)) throw new Error('Match sources must be earlier dataset blocks.');
          }
          const rightKey = sourceKey(block.lookupSource);
          if (!rightKey || !Object.hasOwn(result.outputOf, rightKey)) throw new Error('The reference data source must be an earlier block.');
          if (!ready || !readyOf[rightKey]) throw new Error('Load both match inputs before viewing or exporting results.');
          current = lookupRows(block, input, result.outputOf[rightKey]);
          break;
        }
        case 'code': current = block.code.trim() ? await customCode(rowCodeSource(block.code), input) : input; break;
        case 'transform':
          current = input;
          for (const step of block.steps) {
            assertActive();
            current = step.op === 'code'
              ? (step.code.trim() ? await customCode(rowCodeSource(step.code), current) : current)
              : applyStep(current, step);
          }
          break;
        case 'plugin': {
          const plugin = options.getPlugin?.(block.pluginId);
          if (!plugin) throw new Error(`Plugin "${block.pluginId}" is not installed`);
          if (plugin.logic.kind === 'transform') {
            const output = await runCode(plugin.logic.source, { rows: input, config: block.config, vars: result.vars }, { signal: options.signal });
            current = output.rows ?? input;
            if (output.vars) Object.assign(result.vars, output.vars);
          } else {
            current = state.pluginOutputs[block.id] ?? input;
          }
          break;
        }
        case 'records': current = state.records; ready = true; break;
        default: current = input;
      }
      assertActive();
      result.outputOf[block.id] = current;
      readyOf[block.id] = ready;
      options.afterBlock?.(block, index, current);
    } catch (error) {
      assertActive();
      throw new ProgramEvaluationError(block.id, index, error instanceof Error ? error.message : 'Block evaluation failed');
    }
  }
  result.final = current;
  return result;
}
