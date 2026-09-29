'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import {
  spotMarketApi,
  SpotProvider,
  SaveSpotConfigPayload,
  QueryCorridorRateParams,
  QueryLoadRateParams,
  SpotRateIntelligence,
} from '@/lib/api/spot-market.api';

export const spotMarketQueryKeys = {
  list: ['spot-market', 'configs'] as const,
  detail: (provider: SpotProvider) => ['spot-market', 'configs', provider] as const,
  rateIntelligence: {
    corridor: (params: QueryCorridorRateParams) =>
      ['spot-market', 'rate-intelligence', 'corridor', params] as const,
    load: (loadId: string, params?: QueryLoadRateParams) =>
      ['spot-market', 'rate-intelligence', 'load', loadId, params] as const,
    history: (corridorKey: string, equipmentType?: string) =>
      ['spot-market', 'rate-intelligence', 'history', corridorKey, equipmentType] as const,
  },
};

export function useSpotMarketConfigs() {
  const { user } = useAuth();
  return useQuery({
    queryKey: spotMarketQueryKeys.list,
    queryFn: spotMarketApi.list,
    enabled: !!user?.company_id,
    staleTime: 1000 * 30,
  });
}

export function useSpotMarketConfig(provider: SpotProvider) {
  const { user } = useAuth();
  return useQuery({
    queryKey: spotMarketQueryKeys.detail(provider),
    queryFn: () => spotMarketApi.get(provider),
    enabled: !!user?.company_id && !!provider,
    staleTime: 1000 * 30,
  });
}

export function useSaveSpotMarketConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      provider,
      data,
    }: {
      provider: SpotProvider;
      data: SaveSpotConfigPayload;
    }) => spotMarketApi.save(provider, data),
    onSuccess: (_, { provider }) => {
      queryClient.invalidateQueries({ queryKey: spotMarketQueryKeys.list });
      queryClient.invalidateQueries({ queryKey: spotMarketQueryKeys.detail(provider) });
    },
  });
}

export function useTestSpotMarketConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (provider: SpotProvider) => spotMarketApi.testConnection(provider),
    onSuccess: (_, provider) => {
      queryClient.invalidateQueries({ queryKey: spotMarketQueryKeys.list });
      queryClient.invalidateQueries({ queryKey: spotMarketQueryKeys.detail(provider) });
    },
  });
}

export function useDeleteSpotMarketConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (provider: SpotProvider) => spotMarketApi.delete(provider),
    onSuccess: (_, provider) => {
      queryClient.invalidateQueries({ queryKey: spotMarketQueryKeys.list });
      queryClient.invalidateQueries({ queryKey: spotMarketQueryKeys.detail(provider) });
    },
  });
}

export function useCorridorRateIntelligence(
  params: QueryCorridorRateParams,
  options?: { enabled?: boolean }
) {
  const { user } = useAuth();
  return useQuery({
    queryKey: spotMarketQueryKeys.rateIntelligence.corridor(params),
    queryFn: () => spotMarketApi.getCorridorIntelligence(params),
    enabled:
      !!user?.company_id &&
      (options?.enabled ?? true) &&
      !!params.originCountry &&
      !!params.destCountry,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export function useLoadRateIntelligence(
  loadId: string,
  params?: QueryLoadRateParams,
  options?: { enabled?: boolean }
) {
  const { user } = useAuth();
  return useQuery({
    queryKey: spotMarketQueryKeys.rateIntelligence.load(loadId, params),
    queryFn: () => spotMarketApi.getLoadIntelligence(loadId, params),
    enabled: !!user?.company_id && !!loadId && (options?.enabled ?? true),
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export function useRefreshLoadRateIntelligence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ loadId, params }: { loadId: string; params?: QueryLoadRateParams }) =>
      spotMarketApi.refreshLoadIntelligence(loadId, params),
    onSuccess: (data, { loadId }) => {
      queryClient.invalidateQueries({
        queryKey: ['spot-market', 'rate-intelligence', 'load', loadId],
      });
      queryClient.invalidateQueries({
        queryKey: ['control-tower', 'loads'],
      });
    },
  });
}

export function useBenchmarkHistory(corridorKey: string, equipmentType?: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: spotMarketQueryKeys.rateIntelligence.history(corridorKey, equipmentType),
    queryFn: () => spotMarketApi.getBenchmarkHistory(corridorKey, equipmentType),
    enabled: !!user?.company_id && !!corridorKey,
    staleTime: 1000 * 60 * 15,
  });
}

export function usePublishLoadToSpot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ loadId, payload }: { loadId: string; payload?: any }) =>
      spotMarketApi.publishLoadToSpot(loadId, payload),
    onSuccess: (data, { loadId }) => {
      queryClient.invalidateQueries({ queryKey: ['control-tower-funnel'] });
      queryClient.invalidateQueries({ queryKey: ['spot-market', 'postings', loadId] });
    },
  });
}

export function useWithdrawLoadFromSpot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ loadId, provider }: { loadId: string; provider?: string }) =>
      spotMarketApi.withdrawLoadFromSpot(loadId, provider), // passing provider as reason for now, API takes reason
    onSuccess: (data, { loadId }) => {
      queryClient.invalidateQueries({ queryKey: ['control-tower-funnel'] });
      queryClient.invalidateQueries({ queryKey: ['spot-market', 'postings', loadId] });
    },
  });
}

export function useLoadSpotPostings(loadId: string, options?: { enabled?: boolean }) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['spot-market', 'postings', loadId],
    queryFn: () => spotMarketApi.getLoadSpotPostings(loadId),
    enabled: !!user?.company_id && !!loadId && (options?.enabled ?? true),
  });
}

