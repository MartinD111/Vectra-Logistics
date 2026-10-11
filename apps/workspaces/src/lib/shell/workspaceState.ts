import type { WorkspaceListItem } from '@/lib/api/tenantWorkspace.api';

export type WorkspaceResolution = 'loading' | 'error' | 'notFound' | 'ready';

export function resolveWorkspaceState(
  list: readonly WorkspaceListItem[] | undefined,
  query: { isLoading: boolean; isError: boolean },
  slug: string | null,
): { state: WorkspaceResolution; workspace: WorkspaceListItem | null } {
  if (query.isLoading) return { state: 'loading', workspace: null };
  if (query.isError) return { state: 'error', workspace: null };
  if (!list) return { state: 'loading', workspace: null };
  if (slug === null) return { state: 'ready', workspace: null };
  const workspace = list.find((w) => w.slug === slug) ?? null;
  // Same state for unknown and other-tenant slugs: no existence leak.
  return workspace ? { state: 'ready', workspace } : { state: 'notFound', workspace: null };
}
