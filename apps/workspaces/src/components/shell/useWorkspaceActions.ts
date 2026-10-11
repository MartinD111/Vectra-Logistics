'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import type { WorkspaceKind, WorkspaceListItem } from '../../lib/api/tenantWorkspace.api';
import { useCreateWorkspaceKind } from '../../lib/hooks/useWorkspaces';
import { clearLastSlug, writeLastSlug } from '../../lib/shell/lastWorkspace';
import { landingPath } from '../../lib/shell/navModel';
import { buildWsHref } from '../../lib/shell/wsPath';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export interface WorkspaceActions {
  switchTo(ws: WorkspaceListItem): void;
  openKind(kind: WorkspaceKind, workspaces: WorkspaceListItem[]): Promise<void>;
  goAllWorkspaces(): void;
  signOut(): void;
  creating: WorkspaceKind | null;
}

/** Shared by the shell header and the command palette. */
export function useWorkspaceActions(): WorkspaceActions {
  const router = useRouter();
  const { logout } = useAuth();
  const create = useCreateWorkspaceKind();

  const switchTo = useCallback(
    (ws: WorkspaceListItem) => {
      writeLastSlug(storage(), ws.slug);
      router.push(buildWsHref(ws.slug, landingPath(ws.kind, ws.enabled_modules)));
    },
    [router],
  );

  const openKind = useCallback(
    async (kind: WorkspaceKind, workspaces: WorkspaceListItem[]) => {
      const existing = workspaces
        .filter((w) => w.kind === kind)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
      if (existing) {
        switchTo(existing);
        return;
      }
      if (kind === 'dispatcher') {
        router.push('/setup');
        return;
      }
      if (kind === 'spedition') {
        const result = await create.mutateAsync('spedition');
        switchTo(result.workspace);
        return;
      }
      router.push('/');
    },
    [create, router, switchTo],
  );

  const goAllWorkspaces = useCallback(() => router.push('/'), [router]);

  const signOut = useCallback(() => {
    clearLastSlug(storage());
    logout();
    router.replace('/auth');
  }, [logout, router]);

  return {
    switchTo,
    openKind,
    goAllWorkspaces,
    signOut,
    creating: create.isPending ? (create.variables ?? null) : null,
  };
}
