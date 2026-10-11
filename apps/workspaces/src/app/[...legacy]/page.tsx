'use client';

import { useEffect, useState } from 'react';
import { notFound, usePathname, useRouter } from 'next/navigation';
import { useT } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { useWorkspaceBySlug } from '@/lib/hooks/useWorkspaces';
import { readLastSlug } from '@/lib/shell/lastWorkspace';
import { decideLegacyRedirect } from './legacyRedirect';

/** Flat legacy paths (/fleet, /projects/42?tab=2) redirect into /w/{last-used or first slug}. */
export default function LegacyRedirectPage() {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const { user, isLoading } = useAuth();
  const { workspaces, state } = useWorkspaceBySlug(null);
  const [loc, setLoc] = useState<{ search: string; hash: string; stored: string | null } | null>(null);

  useEffect(() => {
    setLoc({ search: window.location.search, hash: window.location.hash, stored: readLastSlug(window.localStorage) });
  }, []);

  const decision = loc
    ? decideLegacyRedirect({
        pathname,
        search: loc.search,
        hash: loc.hash,
        user,
        authLoading: isLoading,
        listState: state === 'loading' ? 'loading' : state === 'error' ? 'error' : 'ready',
        workspaces,
        storedSlug: loc.stored,
      })
    : { type: 'wait' as const };

  const target = decision.type === 'redirect' ? decision.to : null;
  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (decision.type === 'notFound') notFound();

  return (
    <div role="status" aria-busy="true" className="sr-only">
      {t('shell.workspace.loading')}
    </div>
  );
}
