import type { PlainKey } from '@vectra/ui';

export type AuthMode = 'login' | 'signup' | 'forgot';

export type MappedAuthError = { kind: 'key'; key: PlainKey } | { kind: 'verbatim'; message: string };

function statusOf(err: unknown): number | null {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : null;
}

function messageOf(err: unknown): string {
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === 'string' ? message : '';
}

/** Map a login/signup/forgot failure to dictionary copy. Raw server text only for signup 4xx validation. */
export function mapAuthError(err: unknown, mode: AuthMode): MappedAuthError {
  if (err instanceof TypeError) return { kind: 'key', key: 'auth.error.network' };
  const status = statusOf(err);
  const message = messageOf(err);
  if (mode === 'login') {
    if (status === 401 || (status === null && message === 'Invalid credentials')) {
      return { kind: 'key', key: 'auth.error.invalidCredentials' };
    }
  }
  if (mode === 'signup' && status !== null && status >= 400 && status < 500 && message) {
    return { kind: 'verbatim', message };
  }
  return { kind: 'key', key: 'auth.error.generic' };
}
