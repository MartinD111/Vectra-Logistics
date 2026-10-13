'use client';

// App-local AuthProvider wrapper. The implementation lives in @vectra/auth
// (shared across all three apps for SSO); this wrapper wires in the
// workspaces-app socket so logging in/out (re)connects realtime as before.
// Existing imports (`@/context/AuthContext`) keep working unchanged.

import { ReactNode, useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AuthProvider as SharedAuthProvider, useAuth, getStoredUser, createSessionCacheBoundary } from '@vectra/auth';
import type { AuthUser } from '@vectra/types';
import { reconnectSocket, disconnectSocket } from '@vectra/data';

export type { AuthUser, SignupData, UserRole } from '@vectra/types';
export { useAuth };

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [boundary] = useState(() => createSessionCacheBoundary(queryClient));
  const handleSession = useCallback(() => {
    boundary.session(getStoredUser<AuthUser>());
    reconnectSocket();
  }, [boundary]);

  const handleLogout = useCallback(() => {
    boundary.logout();
    disconnectSocket();
  }, [boundary]);

  return (
    <SharedAuthProvider onSession={handleSession} onLogout={handleLogout}>
      {children}
    </SharedAuthProvider>
  );
}
