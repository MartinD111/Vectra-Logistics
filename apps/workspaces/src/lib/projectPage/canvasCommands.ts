import type { BlockSpan, PageBlock, PageConfig } from './blocks';

export function spanClass(span: BlockSpan): string {
  return span === 'half' ? 'col-span-1 md:col-span-3' : span === 'third' ? 'col-span-1 md:col-span-2' : 'col-span-1 md:col-span-6';
}
export function movePageBlock(config: PageConfig, id: string, direction: -1 | 1): PageConfig {
  const from = config.blocks.findIndex(b => b.id === id), to = from + direction;
  if (from < 0 || to < 0 || to >= config.blocks.length) return config;
  const blocks = [...config.blocks]; [blocks[from], blocks[to]] = [blocks[to], blocks[from]];
  return { ...config, blocks };
}
export function removePageBlock(config: PageConfig, id: string): { config: PageConfig; focusId: string | null } {
  const index = config.blocks.findIndex(b => b.id === id);
  if (index < 0) return { config, focusId: null };
  const blocks = config.blocks.filter(b => b.id !== id);
  return { config: { ...config, blocks }, focusId: blocks[index]?.id ?? blocks[index - 1]?.id ?? null };
}
export function slashChange(config: PageConfig, index: number, created: PageBlock, context: { isEmpty: boolean; cleanHtml: string }, content: boolean): { config: PageConfig; focusId: string } {
  const result = slashChangeBlocks(config.blocks, index, created, context, content);
  return { config: result.blocks === config.blocks ? config : { ...config, blocks: result.blocks }, focusId: result.focusId };
}

/** Apply a slash conversion within one sibling list. This deliberately has no
 * knowledge of the top-level page, so nested editors cannot mutate a parent
 * or a different column/toggle list. */
export function slashChangeBlocks(blocks: PageBlock[], index: number, created: PageBlock, context: { isEmpty: boolean; cleanHtml: string }, content: boolean): { blocks: PageBlock[]; focusId: string } {
  const host = blocks[index];
  if (!host) return { blocks, focusId: created.id };
  const next = [...blocks];
  if (context.isEmpty && content) next[index] = { ...created, id: host.id, span: host.span };
  else {
    if (host.kind === 'rich-text' || host.kind === 'list') next[index] = { ...host, html: context.cleanHtml };
    next.splice(index + 1, 0, created);
  }
  return { blocks: next, focusId: context.isEmpty && content ? host.id : created.id };
}
function fieldChange(before: unknown, after: unknown, path = ''): string | undefined {
  if (before === after) return undefined;
  if (before && after && typeof before === 'object' && typeof after === 'object' && !Array.isArray(before) && !Array.isArray(after)) {
    const a = before as Record<string, unknown>, b = after as Record<string, unknown>;
    const changed = Object.keys({ ...a, ...b }).filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
    return changed.length === 1 ? fieldChange(a[changed[0]], b[changed[0]], `${path}.${changed[0]}`) : undefined;
  }
  return !Array.isArray(before) && !Array.isArray(after) ? path : undefined;
}
export function pageFieldChange(before: PageBlock, after: PageBlock): string | undefined {
  const field = fieldChange(before, after);
  return field ? `block:${before.id}${field}` : undefined;
}

/** Configuration only; Undo returns through the same route-owned autosave callback. */
export class PageConfigHistory {
  private past: PageConfig[] = [];
  private future: PageConfig[] = [];
  private group: { key: string; time: number } | null = null;
  constructor(public current: PageConfig) {}
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  apply(next: PageConfig, key?: string, time = Date.now()): PageConfig {
    if (next === this.current || JSON.stringify(next) === JSON.stringify(this.current)) return this.current;
    if (!key || key !== this.group?.key || time - this.group.time >= 400) { this.past.push(this.current); if (this.past.length > 100) this.past.shift(); }
    this.current = next; this.future = []; this.group = key ? { key, time } : null; return next;
  }
  commit() { this.group = null; }
  undo() { this.commit(); const previous = this.past.pop(); if (previous) { this.future.push(this.current); this.current = previous; } return this.current; }
  redo() { this.commit(); const next = this.future.pop(); if (next) { this.past.push(this.current); this.current = next; } return this.current; }
}
