import { getDataSource, type Block, type MiniProgramConfig } from './blocks';

export class ConfigHistory {
  private past: MiniProgramConfig[] = [];
  private future: MiniProgramConfig[] = [];
  private group: { key: string; time: number } | null = null;
  constructor(public current: MiniProgramConfig) {}
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  apply(next: MiniProgramConfig, key?: string, time = Date.now()): MiniProgramConfig {
    if (next === this.current || JSON.stringify(next) === JSON.stringify(this.current)) return this.current;
    if (!key || this.group?.key !== key || time - this.group.time >= 400) {
      this.past.push(this.current);
      if (this.past.length > 100) this.past.shift();
    }
    this.current = next;
    this.future = [];
    this.group = key ? { key, time } : null;
    return next;
  }
  commit() { this.group = null; }
  undo(): MiniProgramConfig {
    this.commit();
    const previous = this.past.pop();
    if (previous) { this.future.push(this.current); this.current = previous; }
    return this.current;
  }
  redo(): MiniProgramConfig {
    this.commit();
    const next = this.future.pop();
    if (next) { this.past.push(this.current); this.current = next; }
    return this.current;
  }
}

/** Group only one changed primitive field; structural/list changes stay atomic. */
export function changedField(before: unknown, after: unknown, path = ''): string | undefined {
  if (before === after) return undefined;
  if (before && after && typeof before === 'object' && typeof after === 'object' && !Array.isArray(before) && !Array.isArray(after)) {
    const a = before as Record<string, unknown>, b = after as Record<string, unknown>;
    const changed = Object.keys({ ...a, ...b }).filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
    return changed.length === 1 ? changedField(a[changed[0]], b[changed[0]], `${path}.${changed[0]}`) : undefined;
  }
  return !Array.isArray(before) && !Array.isArray(after) ? path : undefined;
}

export function moveBlock(config: MiniProgramConfig, id: string, direction: -1 | 1): { config: MiniProgramConfig; error?: string } {
  const index = config.blocks.findIndex(block => block.id === id), target = index + direction;
  if (index < 0 || target < 0 || target >= config.blocks.length) return { config };
  const blocks = [...config.blocks];
  [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
  const position = new Map(blocks.map((block, i) => [block.id, i]));
  const invalid = blocks.some((block, i) => {
    const sources = [getDataSource(block), ...(block.kind === 'lookup' ? [block.lookupSource] : [])];
    return sources.some(source => source && (position.get(source.blockId) === undefined || position.get(source.blockId)! >= i));
  });
  return invalid ? { config, error: 'This move would place a block before its data source. Move its source first.' } : { config: { ...config, blocks } };
}

export function removeBlock(config: MiniProgramConfig, id: string): { config: MiniProgramConfig; repaired: number } {
  let repaired = 0;
  const blocks = config.blocks.filter(block => block.id !== id).map(block => {
    if (getDataSource(block)?.blockId !== id) return block;
    repaired++;
    return { ...block, dataSource: undefined } as Block;
  });
  return { config: { ...config, blocks }, repaired };
}

export function applyGenerated(config: MiniProgramConfig, generated: MiniProgramConfig, mode: 'replace' | 'append'): MiniProgramConfig {
  return mode === 'replace' ? generated : { ...config, meta: config.blocks.length ? config.meta : generated.meta, blocks: [...config.blocks, ...generated.blocks] };
}

export function sameConfig(a: MiniProgramConfig, b: MiniProgramConfig): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
