'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import {
  tenantWorkspaceApi,
  type WorkspaceKind,
  type WorkspaceListItem,
} from '@/lib/api/tenantWorkspace.api';
import { resolveWorkspaceState, type WorkspaceResolution } from '@/lib/shell/workspaceState';

const qk = {
  list: (companyId: string | null | undefined) => ['workspaces', 'list', companyId] as const,
};

/**
 * All workspaces of the caller's company. Gated on company_id: an
 * unauthenticated request would 401 and apiFetch hard-redirects to /auth.
 */
export function useWorkspaces() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.list(user?.company_id),
    queryFn: tenantWorkspaceApi.list,
    enabled: !!user?.company_id,
    staleTime: 1000 * 60 * 5,
    retry: false,
  });
}

/** Resolves a URL slug only against the caller company's own list. */
export function useWorkspaceBySlug(slug: string | null): {
  workspace: WorkspaceListItem | null;
  workspaces: WorkspaceListItem[];
  state: WorkspaceResolution;
  refetch(): void;
} {
  const query = useWorkspaces();
  const { state, workspace } = resolveWorkspaceState(
    query.data,
    { isLoading: query.isLoading || (query.isPending && !query.isError), isError: query.isError },
    slug,
  );
  return {
    workspace,
    workspaces: query.data ?? [],
    state,
    refetch: () => {
      void query.refetch();
    },
  };
}

export function useCreateWorkspaceKind() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (kind: WorkspaceKind) => tenantWorkspaceApi.createKind(kind),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workspaces'] });
      qc.invalidateQueries({ queryKey: ['workspace', 'current'] });
    },
  });
}
