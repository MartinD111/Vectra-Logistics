import type { WorkspaceResolution } from './workspaceState';

export type LayoutShellState = 'resolving' | 'ready' | 'notFound' | 'error';

/**
 * The single place that decides what /w/[slug] renders. An invalid slug is notFound for every
 * resolution value: useWorkspaceBySlug(null) reports 'ready' with a null workspace and must never
 * let children render.
 */
export function shellStateFor(
  validSlug: boolean,
  resolved: WorkspaceResolution,
  workspace: { slug: string } | null,
): LayoutShellState {
  if (!validSlug) return 'notFound';
  if (resolved === 'loading') return 'resolving';
  if (resolved === 'error') return 'error';
  if (resolved === 'notFound') return 'notFound';
  return workspace ? 'ready' : 'notFound';
}
