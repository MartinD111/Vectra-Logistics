'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSocketRoom, useSocketEvent } from '@vectra/data';
import {
  tenderingApi,
  ControlTowerFunnelData,
  LoadTenderRecord,
  DispatchPacketInfo,
} from '@/lib/api/tendering.api';

export function useControlTower(companyId?: string) {
  const queryClient = useQueryClient();

  // Join the company realtime socket room
  useSocketRoom(companyId ? `company:${companyId}` : null);

  const invalidateFunnel = () => {
    queryClient.invalidateQueries({ queryKey: ['control-tower-funnel'] });
  };

  // Listen to all autonomous tendering socket events to update the funnel live
  useSocketEvent('tendering:offered', invalidateFunnel);
  useSocketEvent('tendering:expired', invalidateFunnel);
  useSocketEvent('tendering:accepted', invalidateFunnel);
  useSocketEvent('tendering:rejected', invalidateFunnel);
  useSocketEvent('tendering:exhausted', invalidateFunnel);
  useSocketEvent('tendering:review_required', invalidateFunnel);
  useSocketEvent('tendering:withdrawn', invalidateFunnel);
  useSocketEvent('tendering:extended', invalidateFunnel);
  useSocketEvent('tendering:spot_published', invalidateFunnel);
  useSocketEvent('tendering:spot_withdrawn', invalidateFunnel);

  const funnelQuery = useQuery<ControlTowerFunnelData>({
    queryKey: ['control-tower-funnel'],
    queryFn: () => tenderingApi.getControlTowerFunnel(),
    refetchInterval: 30000,
  });

  const forceTimeoutMutation = useMutation({
    mutationFn: (tenderId: string) => tenderingApi.forceTimeout(tenderId),
    onSuccess: () => {
      invalidateFunnel();
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: ({ loadId, reason }: { loadId: string; reason?: string }) =>
      tenderingApi.withdrawTender(loadId, reason),
    onSuccess: () => {
      invalidateFunnel();
    },
  });

  const extendTimeoutMutation = useMutation({
    mutationFn: ({
      tenderId,
      extensionMinutes,
    }: {
      tenderId: string;
      extensionMinutes?: number;
    }) => tenderingApi.extendTimeout(tenderId, extensionMinutes ?? 15),
    onSuccess: () => {
      invalidateFunnel();
    },
  });

  const approveMarginMutation = useMutation({
    mutationFn: (loadId: string) => tenderingApi.approveMargin(loadId),
    onSuccess: () => {
      invalidateFunnel();
    },
  });

  const startWaterfallMutation = useMutation({
    mutationFn: (loadId: string) => tenderingApi.startWaterfall(loadId),
    onSuccess: () => {
      invalidateFunnel();
    },
  });

  return {
    funnel: funnelQuery.data,
    isLoading: funnelQuery.isLoading,
    isError: funnelQuery.isError,
    error: funnelQuery.error,
    refetch: funnelQuery.refetch,
    forceTimeout: (tenderId: string) => forceTimeoutMutation.mutateAsync(tenderId),
    isForcingTimeout: forceTimeoutMutation.isPending,
    withdrawTender: (loadId: string, reason?: string) =>
      withdrawMutation.mutateAsync({ loadId, reason }),
    isWithdrawing: withdrawMutation.isPending,
    extendTimeout: (tenderId: string, extensionMinutes = 15) =>
      extendTimeoutMutation.mutateAsync({ tenderId, extensionMinutes }),
    isExtending: extendTimeoutMutation.isPending,
    approveMargin: (loadId: string) => approveMarginMutation.mutateAsync(loadId),
    isApprovingMargin: approveMarginMutation.isPending,
    startWaterfall: (loadId: string) => startWaterfallMutation.mutateAsync(loadId),
    isStartingWaterfall: startWaterfallMutation.isPending,
  };
}

export function useLoadTenders(loadId?: string | null) {
  return useQuery<LoadTenderRecord[]>({
    queryKey: ['load-tenders', loadId],
    queryFn: () => tenderingApi.getLoadTenders(loadId!),
    enabled: Boolean(loadId),
  });
}

export function useDispatchPacket(loadId?: string | null) {
  return useQuery<DispatchPacketInfo | null>({
    queryKey: ['dispatch-packet', loadId],
    queryFn: () => tenderingApi.getDispatchPacket(loadId!),
    enabled: Boolean(loadId),
  });
}
