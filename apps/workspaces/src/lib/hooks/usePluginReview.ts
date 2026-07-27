'use client';

// React Query hooks wrapping plugins.api.ts's marketplace review/publish
// endpoints (Plan 39-06's `/api/v1/plugins/marketplace/*` routes). Mirrors
// usePluginInstalls.ts's established `qk`/useQuery/useMutation conventions.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { pluginsApi } from '@/lib/api/plugins.api';

const reviewQueueKey = ['plugins', 'marketplace', 'queue'] as const;
const publishedCatalogKey = ['plugins', 'marketplace', 'published'] as const;
const syncStatusKey = ['plugins', 'marketplace', 'sync-status'] as const;

/**
 * Pending-review queue (MKT-03/D-03). `enabled: !!user` only (NOT
 * `!!user?.company_id`) since reviewer eligibility is a cross-tenant email
 * allow-list, orthogonal to company membership. Shorter staleTime than
 * installs (15s vs 30s) since this is an active-review-workflow surface.
 */
export function useReviewQueue() {
  const { user } = useAuth();
  return useQuery({
    queryKey: reviewQueueKey,
    queryFn: async () => (await pluginsApi.listReviewQueue()).queue,
    enabled: !!user,
    staleTime: 1000 * 15,
  });
}

/**
 * The revoke-target browsing list (MKT-04), same enabled/staleTime shape as
 * useReviewQueue.
 */
export function usePublishedCatalog() {
  const { user } = useAuth();
  return useQuery({
    queryKey: publishedCatalogKey,
    queryFn: async () => (await pluginsApi.listPublishedCatalog()).catalog,
    enabled: !!user,
    staleTime: 1000 * 15,
  });
}

export function useApproveVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (versionId: string) => pluginsApi.approveVersion(versionId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reviewQueueKey });
      qc.invalidateQueries({ queryKey: publishedCatalogKey });
    },
  });
}

export function useRejectVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { versionId: string; reason: string }) => pluginsApi.rejectVersion(input.versionId, input.reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: reviewQueueKey }),
  });
}

/**
 * Invalidates publishedCatalogKey (a revoke changes that list's row state
 * from `published` to `revoked`), NOT the installs key: the revoked
 * plugin's install badge (Plan 39-08) belongs to a DIFFERENT company than
 * the reviewer's own session, so there is no local install-list cache to
 * invalidate for the reviewer.
 */
export function useRevokeVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { versionId: string; reason: string }) => pluginsApi.revokeVersion(input.versionId, input.reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: publishedCatalogKey }),
  });
}

/** 60s staleTime, matching this indicator's low-frequency-change nature (D-15). */
export function useSyncStatus() {
  const { user } = useAuth();
  return useQuery({
    queryKey: syncStatusKey,
    queryFn: async () => (await pluginsApi.getSyncStatus()).last_synced_at,
    enabled: !!user?.company_id,
    staleTime: 1000 * 60,
  });
}
