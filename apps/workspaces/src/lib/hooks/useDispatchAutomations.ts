'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSocketEvent } from '@vectra/data';
import { useAuth } from '@/context/AuthContext';
import {
  dispatchApi,
  type AssignEquipmentPayload,
  type ReportExceptionPayload,
  type WebhookSubscription,
  type WebhookDeliveryLog,
  type DispatchOutboxEvent,
} from '@/lib/api/dispatch.api';

export const dispatchAutomationsQk = {
  webhooks: ['dispatch-webhooks'] as const,
  webhookLogs: (limit?: number) => ['dispatch-webhook-logs', limit ?? 25] as const,
  outbox: (limit?: number) => ['dispatch-outbox', limit ?? 25] as const,
};

export function useAssignEquipment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ loadId, payload }: { loadId: string; payload: AssignEquipmentPayload }) =>
      dispatchApi.assignEquipment(loadId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['records'] });
      queryClient.invalidateQueries({ queryKey: ['dispatch'] });
      queryClient.invalidateQueries({ queryKey: dispatchAutomationsQk.outbox() });
    },
  });
}

export function useReportException() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ loadId, payload }: { loadId: string; payload: ReportExceptionPayload }) =>
      dispatchApi.reportException(loadId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['records'] });
      queryClient.invalidateQueries({ queryKey: ['dispatch'] });
      queryClient.invalidateQueries({ queryKey: dispatchAutomationsQk.outbox() });
    },
  });
}

export function useWebhookSubscriptions() {
  const { user } = useAuth();
  return useQuery({
    queryKey: dispatchAutomationsQk.webhooks,
    queryFn: async () => {
      const res = await dispatchApi.listWebhooks();
      return res.subscriptions;
    },
    enabled: !!user?.company_id,
    staleTime: 30_000,
  });
}

export function useCreateWebhookSubscription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { name: string; url: string; events?: string[]; secret?: string }) =>
      dispatchApi.createWebhook(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dispatchAutomationsQk.webhooks });
    },
  });
}

export function useDeleteWebhookSubscription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => dispatchApi.deleteWebhook(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dispatchAutomationsQk.webhooks });
    },
  });
}

export function useWebhookDeliveryLogs(limit: number = 25) {
  const { user } = useAuth();
  return useQuery({
    queryKey: dispatchAutomationsQk.webhookLogs(limit),
    queryFn: async () => {
      const res = await dispatchApi.listWebhookLogs(limit);
      return res.logs;
    },
    enabled: !!user?.company_id,
    refetchInterval: 15_000,
  });
}

export function useDispatchOutbox(limit: number = 25) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Invalidate outbox query on live dispatch socket events
  useSocketEvent('dispatch.load.assigned', () => {
    queryClient.invalidateQueries({ queryKey: dispatchAutomationsQk.outbox(limit) });
  });
  useSocketEvent('dispatch.load.dispatched', () => {
    queryClient.invalidateQueries({ queryKey: dispatchAutomationsQk.outbox(limit) });
  });
  useSocketEvent('dispatch.load.completed', () => {
    queryClient.invalidateQueries({ queryKey: dispatchAutomationsQk.outbox(limit) });
  });
  useSocketEvent('dispatch.exception.alert', () => {
    queryClient.invalidateQueries({ queryKey: dispatchAutomationsQk.outbox(limit) });
  });

  return useQuery({
    queryKey: dispatchAutomationsQk.outbox(limit),
    queryFn: async () => {
      const res = await dispatchApi.listDispatchOutbox(limit);
      return res.events;
    },
    enabled: !!user?.company_id,
    refetchInterval: 10_000,
  });
}
