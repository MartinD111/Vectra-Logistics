import type { WorkspaceListItem } from '../../lib/api/tenantWorkspace.api';
import { resolveLandingSlug } from '../../lib/shell/lastWorkspace';
import { legacyTarget } from '../../lib/shell/wsPath';

export type LegacyDecision = { type: 'wait' } | { type: 'notFound' } | { type: 'redirect'; to: string };

export interface LegacyInput {
  pathname: string;
  search: string;
  hash: string;
  user: unknown;
  authLoading: boolean;
  listState: 'loading' | 'error' | 'ready';
  workspaces: readonly Pick<WorkspaceListItem, 'slug' | 'kind' | 'created_at'>[];
  storedSlug: string | null;
}

/**
 * Every redirect target is produced by legacyTarget (allowlisted first segment, validated slug,
 * always '/w/{slug}...') or is one of the fixed '/auth?next=' and '/' forms.
 */
export function decideLegacyRedirect(input: LegacyInput): LegacyDecision {
  const { pathname, search, hash } = input;
  // Allowlist check first so junk paths (including '//evil.com' and '/w/...') never wait or redirect.
  if (legacyTarget(pathname, search, hash, 'x') === null) return { type: 'notFound' };
  if (input.authLoading) return { type: 'wait' };
  if (!input.user) return { type: 'redirect', to: '/auth?next=' + encodeURIComponent(pathname + search + hash) };
  if (input.listState === 'loading') return { type: 'wait' };
  if (input.listState === 'error') return { type: 'redirect', to: '/' };
  const slug = resolveLandingSlug(input.workspaces, input.storedSlug);
  if (!slug) return { type: 'redirect', to: '/' };
  const to = legacyTarget(pathname, search, hash, slug);
  return to ? { type: 'redirect', to } : { type: 'notFound' };
}
