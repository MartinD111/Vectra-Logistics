import type { NavItemDef } from './navModel';

/** First segments that stay at the flat root (never redirected into /w/{slug}). */
export const STAY_FLAT = ['auth', 'invite', 'setup', 'how-it-works', 'dev', 'mini-program-sandbox', 'w'] as const;

/** Allowlist of first segments the legacy catch-all redirects under /w/{slug}. */
export const FLAT_PREFIXES: readonly string[] = [
  'dashboard', 'archive', 'automations', 'billing', 'records', 'clients', 'fleet', 'projects', 'programs',
  'settings', 'team', 'notifications', 'vehicles', 'drivers', 'driver', 'company', 'collections',
  'integrations', 'plugins', 'profile', 'routes', 'workspaces', 'marketplace', 'dispatch',
  'management', 'tower', 'pipeline', 'today',
];

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,99}$/;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

export function isValidSlug(slug: unknown): slug is string {
  return typeof slug === 'string' && SLUG_RE.test(slug);
}

export function parseWsPath(pathname: string): { slug: string; rest: string } | null {
  const m = /^\/w\/([^/]+)(\/.*)?$/.exec(pathname);
  if (!m || !isValidSlug(m[1])) return null;
  return { slug: m[1], rest: m[2] && m[2] !== '' ? m[2] : '/' };
}

export function buildWsHref(slug: string, rest: string): string {
  if (!isValidSlug(slug)) return '/';
  if (!rest || rest === '/') return `/w/${slug}`;
  return `/w/${slug}${rest.startsWith('/') ? rest : `/${rest}`}`;
}

export function legacyTarget(
  pathname: string,
  search: string,
  hash: string,
  slug: string,
): string | null {
  if (!isValidSlug(slug)) return null;
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//')) return null;
  if (pathname.includes('\\') || CONTROL_RE.test(pathname)) return null;
  if (pathname === '/w' || pathname.startsWith('/w/')) return null;
  const first = pathname.split('/').filter(Boolean)[0];
  if (!first || !FLAT_PREFIXES.includes(first)) return null;
  const s = typeof search === 'string' && search.startsWith('?') && !CONTROL_RE.test(search) ? search : '';
  const h = typeof hash === 'string' && hash.startsWith('#') && !CONTROL_RE.test(hash) ? hash : '';
  return `/w/${slug}${pathname}${s}${h}`;
}

export function activeNavKey(rest: string, items: readonly NavItemDef[]): NavItemDef['key'] | null {
  let best: NavItemDef | null = null;
  for (const item of items) {
    if (rest === item.path || rest.startsWith(`${item.path}/`)) {
      if (!best || item.path.length > best.path.length) best = item;
    }
  }
  return best ? best.key : null;
}
