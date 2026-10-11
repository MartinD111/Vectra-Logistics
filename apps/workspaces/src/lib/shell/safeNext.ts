// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

/**
 * Post-login redirect guard. Accepts a same-origin relative path (single
 * leading slash) or an absolute http(s) URL whose origin is allow-listed.
 */
export function safeNext(
  next: string | null | undefined,
  allowedOrigins: readonly string[] = [],
): string | null {
  if (!next || next.length > 2048 || CONTROL_RE.test(next)) return null;
  if (next.startsWith('/')) {
    if (next.startsWith('//') || next.includes('\\')) return null;
    return next;
  }
  try {
    const url = new URL(next);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return allowedOrigins.includes(url.origin) ? next : null;
  } catch {
    return null;
  }
}
