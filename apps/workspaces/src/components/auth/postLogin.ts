import { appUrls } from '@vectra/ui';
import { safeNext } from '../../lib/shell/safeNext';

export type PostLogin = { type: 'internal'; path: string } | { type: 'external'; url: string };

function allowedOrigins(): string[] {
  const origins: string[] = [];
  for (const url of Object.values(appUrls)) {
    try {
      origins.push(new URL(url).origin);
    } catch {
      /* ignore malformed app url */
    }
  }
  return origins;
}

/** Post-login destination: Launch ('/') by default; ?next= only when same-origin path or an allow-listed app. */
export function resolvePostLogin(rawNext: string | null): PostLogin {
  const next = safeNext(rawNext, allowedOrigins());
  if (!next) return { type: 'internal', path: '/' };
  return next.startsWith('/') ? { type: 'internal', path: next } : { type: 'external', url: next };
}
