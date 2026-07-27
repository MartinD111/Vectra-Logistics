'use client';

// React Query hooks wrapping plugins.api.ts's installed-plugins endpoints
// (Plan 37-04/37-05's `/api/v1/plugins*` routes). Mirrors useAi.ts's
// established `qk`/useQuery/useMutation conventions exactly.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { pluginsApi } from '@/lib/api/plugins.api';
import type { PluginBlockManifest } from '@/lib/miniProgram/plugins/manifest';

const qk = ['plugins', 'installs'] as const;
const availableQk = ['plugins', 'available'] as const;

/**
 * Every installed plugin (builtin + company/ai/marketplace) for the current
 * company. Shorter staleTime than useAiConfig's 60s — install state (e.g.
 * update-available badges) is more likely to change from other admin actions.
 */
export function useListInstalls() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk,
    queryFn: async () => (await pluginsApi.listInstalls()).installs,
    enabled: !!user?.company_id,
    staleTime: 1000 * 30,
  });
}

export function useInstallPlugin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { pluginId: string; version: string; confirmedActionKinds: string[] }) =>
      pluginsApi.install(input.pluginId, {
        version: input.version,
        confirmed_action_kinds: input.confirmedActionKinds,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}

export function useUpgradePluginInstall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { installId: string; version: string; confirmedActionKinds?: string[] }) =>
      pluginsApi.upgrade(input.installId, {
        version: input.version,
        confirmed_action_kinds: input.confirmedActionKinds,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}

export function useUninstallPluginInstall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (installId: string) => pluginsApi.uninstall(installId),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}

export function useAuthorPlugin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { pluginId: string; manifest: PluginBlockManifest }) => pluginsApi.author(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}

export function useGrantCapabilities() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (installId: string) => pluginsApi.grantCapabilities(installId),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}

export function useSubmitForReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (installId: string) => pluginsApi.submitForReview(installId),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}

/**
 * D-06's read path for the "Available from other companies" section; feeds
 * pluginsApi.listAvailable(), the already-existing, previously-frontend-
 * unconsumed GET /plugins endpoint (RESEARCH.md Open Question 2's exact
 * finding).
 */
export function useAvailablePlugins() {
  const { user } = useAuth();
  return useQuery({
    queryKey: availableQk,
    queryFn: async () => (await pluginsApi.listAvailable()).plugins,
    enabled: !!user?.company_id,
    staleTime: 1000 * 30,
  });
}

export function useInstallFromCatalog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { versionId: string; confirmedActionKinds: string[] }) =>
      pluginsApi.installFromCatalog(input.versionId, { confirmed_action_kinds: input.confirmedActionKinds }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk });
      qc.invalidateQueries({ queryKey: availableQk });
    },
  });
}
