import type { ReactNode } from 'react';

export type VxPaletteGroupId = 'goTo' | 'switchWorkspace' | 'actions' | 'loads' | 'clients';

export interface VxPaletteItem {
  id: string;
  label: string;
  hint?: string;
  icon?: ReactNode;
  run: () => void;
}

export interface VxPaletteGroup {
  id: VxPaletteGroupId;
  label: string;
  items: VxPaletteItem[];
}

/**
 * Case-insensitive substring match over label + group label + hint. Groups left empty are dropped,
 * so reserved groups ('loads', 'clients') render nothing until a later phase fills them.
 */
export function filterPaletteGroups(groups: readonly VxPaletteGroup[], query: string): VxPaletteGroup[] {
  const needle = query.trim().toLowerCase();
  const result: VxPaletteGroup[] = [];
  for (const group of groups) {
    const items = needle
      ? group.items.filter((item) => `${item.label} ${group.label} ${item.hint ?? ''}`.toLowerCase().includes(needle))
      : group.items;
    if (items.length > 0) result.push({ ...group, items: [...items] });
  }
  return result;
}

/** Flat item list in group-then-item order; the index here is the palette's active index. */
export function flattenPaletteGroups(groups: readonly VxPaletteGroup[]): VxPaletteItem[] {
  return groups.flatMap((group) => group.items);
}
