import type { MiniProgramConfig } from './blocks';
import type { RuntimeState } from './evaluate';
import { blockDef, ROW_PRODUCING_KINDS } from './blocks';
import { validateGeneratedBlock } from './validation';
import { blockSources } from './dependencies';

export interface SnapshotMeta { id: string; label: string; status: 'draft' | 'final'; created_at: string }
export interface ExecutionSnapshot extends SnapshotMeta {
  definition: MiniProgramConfig; state: RuntimeState; results: { outputOf: RuntimeState['inputs']; vars: RuntimeState['vars'] };
}
/** Server JSON is inert until a user explicitly chooses Restore; validate before rendering it. */
export function validateRestoredDefinition(config: MiniProgramConfig): void {
  if (config.version !== 2 || !Array.isArray(config.blocks) || config.blocks.length > 200) throw new Error('Invalid saved definition');
  const positions = new Map<string, number>();
  for (const [i, block] of config.blocks.entries()) {
    if (!blockDef(block.kind) || ['code', 'plugin'].includes(block.kind) || block.kind === 'transform' && block.steps.some(s => s.op === 'code')) throw new Error('This saved execution contains unsupported executable blocks.');
    const error = validateGeneratedBlock(block as unknown as Record<string, unknown>);
    if (error) throw new Error(error);
    if (typeof block.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(block.id) || positions.has(block.id)) throw new Error('Invalid saved block identifier');
    positions.set(block.id, i);
    for (const source of blockSources(block)) {
      const index = positions.get(source.blockId);
      if (index === undefined || index >= i || source.port || !ROW_PRODUCING_KINDS.includes(config.blocks[index].kind)) throw new Error('Invalid saved data dependencies');
    }
  }
}
