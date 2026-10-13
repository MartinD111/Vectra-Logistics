'use client';

import { ReactNode, useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthUser } from '@vectra/types';
import { AppProviders } from '@vectra/ui';
import { AuthProvider, getStoredUser, createSessionCacheBoundary } from '@vectra/auth';
import { reconnectSocket, disconnectSocket } from '@vectra/data';

export function Providers({ children }: { children: ReactNode }) {
  return <AppProviders><SessionProvider>{children}</SessionProvider></AppProviders>;
}

function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [boundary] = useState(() => createSessionCacheBoundary(queryClient));
  const handleSession = useCallback(() => { boundary.session(getStoredUser<AuthUser>()); reconnectSocket(); }, [boundary]);
  const handleLogout = useCallback(() => { boundary.logout(); disconnectSocket(); }, [boundary]);

  return (
      <AuthProvider onSession={handleSession} onLogout={handleLogout}>
        {children}
      </AuthProvider>
  );
}
