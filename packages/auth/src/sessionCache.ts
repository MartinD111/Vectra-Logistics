export interface SessionIdentity { id: string; company_id?: string | null }
interface SessionCache { cancelQueries: () => Promise<unknown>; clear: () => void }

export function sessionIdentity(user: SessionIdentity | null): string {
  return user ? JSON.stringify([user.id, user.company_id ?? null]) : 'anonymous';
}

export function createSessionGuard(
  user: SessionIdentity | null,
  token: string | null,
  current: () => { user: SessionIdentity | null; token: string | null },
) {
  const identity = sessionIdentity(user);
  const isCurrent = () => {
    const active = current();
    return !!user && !!token && active.token === token && sessionIdentity(active.user) === identity;
  };
  const assertCurrent = () => {
    if (!isCurrent()) throw new Error('Session changed. Reopen this page before saving.');
  };
  return {
    isCurrent,
    async run<T>(request: () => Promise<T>): Promise<T> {
      assertCurrent();
      const result = await request();
      assertCurrent();
      return result;
    },
  };
}

/** Called synchronously before authenticated descendants render a new identity. */
export function createSessionCacheBoundary(cache: SessionCache) {
  let previous: string | null | undefined;
  const reset = () => {
    // Cancel synchronously, then remove results before new session queries start.
    void cache.cancelQueries().catch(() => {});
    cache.clear();
  };
  return {
    session(user: SessionIdentity | null) {
      const identity = user ? sessionIdentity(user) : null;
      if (previous !== undefined && previous !== identity) reset();
      previous = identity;
    },
    logout() { reset(); previous = null; },
  };
}
