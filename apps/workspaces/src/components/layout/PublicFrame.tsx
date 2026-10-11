'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { parseWsPath } from '../../lib/shell/wsPath';

/** True for /w/{slug}[/...] paths, which are framed by the /w/[slug] layout (AppShell). */
export function isShellPath(pathname: string): boolean {
  return parseWsPath(pathname) !== null;
}

/**
 * Chrome-free frame for every route outside the /w prefix (Launch, auth, setup,
 * how-it-works, dev, legacy redirects). Shell paths render untouched so they never
 * get a nested main element.
 */
export function PublicFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isShellPath(pathname ?? '')) return <>{children}</>;
  return <main className="workspace-main workspace-main-public flex-1 w-full relative">{children}</main>;
}
