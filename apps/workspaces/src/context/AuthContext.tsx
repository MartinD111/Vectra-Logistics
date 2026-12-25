'use client';

// App-local AuthProvider wrapper. The implementation lives in @vectra/auth
// (shared across all three apps for SSO); this wrapper wires in the
// workspaces-app socket and Driver PWA offline cache isolation so logging
// in/out or switching users never leaks cached driver routes or queued PODs.

import { ReactNode, useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AuthProvider as SharedAuthProvider, useAuth, getStoredUser, createSessionCacheBoundary } from '@vectra/auth';
import type { AuthUser } from '@vectra/types';
import { reconnectSocket, disconnectSocket } from '@vectra/data';
import { clearDriverOfflineCaches } from '../lib/driver/pwa';

export type { AuthUser, SignupData, UserRole } from '@vectra/types';
export { useAuth };

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [boundary] = useState(() => createSessionCacheBoundary(queryClient));
  const lastIdentityRef = useRef<string | null>(null);

  const handleSession = useCallback(() => {
    const nextUser = getStoredUser<AuthUser>();
    const nextIdentity = nextUser ? `${nextUser.company_id ?? ''}:${nextUser.id}` : null;
    if (lastIdentityRef.current && nextIdentity && lastIdentityRef.current !== nextIdentity) {
      void clearDriverOfflineCaches();
    }
    lastIdentityRef.current = nextIdentity;
    boundary.session(nextUser);
    reconnectSocket();
  }, [boundary]);

  const handleLogout = useCallback(() => {
    lastIdentityRef.current = null;
    void clearDriverOfflineCaches();
    boundary.logout();
    disconnectSocket();
  }, [boundary]);

  return (
    <SharedAuthProvider onSession={handleSession} onLogout={handleLogout}>
      {children}
    </SharedAuthProvider>
  );
}
