import type { WorkspaceListItem } from '@/lib/api/tenantWorkspace.api';

export const LAST_WS_KEY = 'vx.lastWorkspace';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readLastSlug(storage: StorageLike | null | undefined): string | null {
  try {
    return storage?.getItem(LAST_WS_KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeLastSlug(storage: StorageLike | null | undefined, slug: string): void {
  try {
    storage?.setItem(LAST_WS_KEY, slug);
  } catch {
    /* storage unavailable */
  }
}

export function clearLastSlug(storage: StorageLike | null | undefined): void {
  try {
    storage?.removeItem(LAST_WS_KEY);
  } catch {
    /* storage unavailable */
  }
}

type SlugRow = Pick<WorkspaceListItem, 'slug'>;

/** A stored slug is honoured only if the caller company's server list contains it. */
export function pickLastUsed(list: readonly SlugRow[], stored: string | null): string | null {
  if (!stored) return null;
  return list.some((w) => w.slug === stored) ? stored : null;
}

export function resolveLandingSlug(
  list: readonly Pick<WorkspaceListItem, 'slug' | 'kind' | 'created_at'>[],
  stored: string | null,
): string | null {
  const valid = pickLastUsed(list, stored);
  if (valid) return valid;
  const oldest = (rows: typeof list) =>
    [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
  const dispatcher = oldest(list.filter((w) => w.kind === 'dispatcher'));
  if (dispatcher) return dispatcher.slug;
  return list[0]?.slug ?? null;
}
