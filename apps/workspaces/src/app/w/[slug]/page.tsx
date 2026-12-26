'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useT } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { useWorkspaceBySlug } from '@/lib/hooks/useWorkspaces';
import { landingPath } from '@/lib/shell/navModel';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';

function decodeSlug(raw: string): string | null {
  try {
    const decoded = decodeURIComponent(raw);
    return isValidSlug(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

export default function WorkspaceIndexPage() {
  const { t } = useT();
  const router = useRouter();
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] ?? '' : params?.slug ?? '';
  const slug = decodeSlug(rawSlug);
  const { user, isLoading } = useAuth();
  const { workspace, state } = useWorkspaceBySlug(slug);

  useEffect(() => {
    if (isLoading || !user || state !== 'ready' || !workspace) return;
    const target = user.role === 'driver' ? '/driver' : landingPath(workspace.kind, workspace.enabled_modules);
    const safeTarget = target === '/' ? '/projects' : target;
    router.replace(buildWsHref(workspace.slug, safeTarget));
  }, [isLoading, user, state, workspace, router]);

  return (
    <p role="status" className="p-6 text-vx-body text-vx-ink-2">
      {t('shell.workspace.loading')}
    </p>
  );
}
