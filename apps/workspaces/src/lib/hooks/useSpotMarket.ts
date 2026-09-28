'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import {
  spotMarketApi,
  SpotProvider,
  SaveSpotConfigPayload,
} from '@/lib/api/spot-market.api';

export const spotMarketQueryKeys = {
  list: ['spot-market', 'configs'] as const,
  detail: (provider: SpotProvider) => ['spot-market', 'configs', provider] as const,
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
