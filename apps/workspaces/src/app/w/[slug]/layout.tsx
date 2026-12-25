'use client';

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { VxEmptyState, useT } from '@vectra/ui';
import AppShell from '@/components/layout/AppShell';
import { useAuth } from '@/context/AuthContext';
import { useWorkspaceBySlug } from '@/lib/hooks/useWorkspaces';
import { shellStateFor } from '@/lib/shell/layoutState';
import { writeLastSlug } from '@/lib/shell/lastWorkspace';
import { isValidSlug } from '@/lib/shell/wsPath';

function decodeSlug(raw: string): string | null {
  try {
    const decoded = decodeURIComponent(raw);
    return isValidSlug(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

const LINK_CLASS =
  'inline-flex items-center h-10 px-4 rounded-vx-md border border-vx-line-strong bg-vx-surface text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2';

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams<{ slug?: string | string[] }>();
  const { user, isLoading } = useAuth();

  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] ?? '' : params?.slug ?? '';
  const slug = decodeSlug(rawSlug);
  const validSlug = slug !== null;
  const { workspace, workspaces, state, refetch } = useWorkspaceBySlug(slug);
  const shellState = shellStateFor(validSlug, state, workspace);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/auth?next=' + encodeURIComponent((pathname ?? '/') + window.location.search));
    }
  }, [isLoading, user, router, pathname]);

  useEffect(() => {
    if (shellState === 'ready' && workspace) writeLastSlug(window.localStorage, workspace.slug);
  }, [shellState, workspace]);

  if (isLoading || !user) return null;

  const appState = shellState === 'resolving' ? 'resolving' : shellState === 'notFound' ? 'notFound' : 'ready';
  const workspacesState = state === 'loading' ? 'loading' : state === 'error' ? 'error' : 'ready';

  let content: ReactNode = null;
  if (shellState === 'notFound') {
    content = (
      <div className="flex justify-center py-12">
        <VxEmptyState
          variant="error"
          title={t('shell.notFound.title')}
          body={t('shell.notFound.body')}
          action={
            <Link href="/" className={LINK_CLASS}>
              {t('shell.notFound.action')}
            </Link>
          }
        />
      </div>
    );
  } else if (shellState === 'error') {
    content = (
      <div className="flex justify-center py-12">
        <VxEmptyState variant="error" onRetry={refetch} />
      </div>
    );
  } else if (shellState === 'ready') {
    content = children;
  }

  return (
    <AppShell
      slug={slug ?? ''}
      state={appState}
      workspace={shellState === 'ready' ? workspace : null}
      workspaces={workspaces}
      workspacesState={workspacesState}
      onRetryWorkspaces={refetch}
    >
      {content}
    </AppShell>
  );
}
