'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSocketEvent } from '@vectra/data';
import { metricsApi, ProjectMetric } from '../api/metrics.api';
import { useAuth } from '@/context/AuthContext';

export const qkMetrics = {
  projectMetrics: (projectId: string) => ['projects', projectId, 'metrics'] as const,
  projectMetricHistory: (projectId: string) => ['projects', projectId, 'metrics', 'history'] as const,
};

export function useProjectMetrics(projectId: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: qkMetrics.projectMetrics(projectId),
    queryFn: () => metricsApi.getProjectMetrics(projectId),
    enabled: !!user?.company_id && !!projectId,
  });

  // Socket.io realtime invalidation on metrics update
  useSocketEvent<{ projectId: string }>('project:metrics:updated', (data) => {
    if (data.projectId === projectId) {
      queryClient.invalidateQueries({ queryKey: qkMetrics.projectMetrics(projectId) });
    }
  });

  return query;
}

export function useRecalculateMetrics(projectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => metricsApi.recalculateMetrics(projectId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qkMetrics.projectMetrics(projectId) });
    },
  });
}
