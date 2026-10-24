import type { ProgramExecutionDetail } from '../api/workflows.api';
import { evaluateAsync } from '../miniProgram/evaluate';
import { validateRestoredDefinition } from '../miniProgram/snapshots';

/** Reuse the player engine, with inert frozen data and no live/plugin capabilities. */
export async function evaluateProgramExecution(detail: ProgramExecutionDetail, signal?: AbortSignal) {
  validateRestoredDefinition(detail.execution.definition);
  if (detail.execution.definition.blocks.some(block => block.kind === 'telematics-source') ||
    Object.keys(detail.execution.state.pluginOutputs).length) throw new Error('Ta izvedba vsebuje nepodprt zunanji vir.');
  const result = await evaluateAsync(detail.execution.definition.blocks, structuredClone(detail.execution.state), { signal });
  return { outputOf: result.outputOf, vars: result.vars };
}
