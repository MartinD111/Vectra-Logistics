'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { parseWsPath } from '../lib/shell/wsPath';

export type Platform = 'marketplace' | 'fleet' | 'routes' | 'workspace';

interface PlatformContextValue {
  activePlatform: Platform | null;
  setActivePlatform: (platform: Platform) => void;
  sidebarOpen: boolean;
  setSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

const PATHNAME_TO_PLATFORM: Record<string, Platform> = {
  '/marketplace': 'marketplace',
  '/fleet':       'fleet',
  '/routes':      'routes',
  '/workspaces':  'workspace',
};

export function resolvePlatform(pathname: string): Platform | null {
  const path = parseWsPath(pathname)?.rest ?? pathname;
  for (const [prefix, platform] of Object.entries(PATHNAME_TO_PLATFORM)) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return platform;
  }
  return null;
}

export function PlatformProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [activePlatform, setActivePlatform] = useState<Platform | null>(
    resolvePlatform(pathname),
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    const resolved = resolvePlatform(pathname);
    if (resolved !== null) setActivePlatform(resolved);
  }, [pathname]);

  return (
    <PlatformContext.Provider value={{ activePlatform, setActivePlatform, sidebarOpen, setSidebarOpen }}>
      {children}
    </PlatformContext.Provider>
  );
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within a PlatformProvider');
  return ctx;
}
