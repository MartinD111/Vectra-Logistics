'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import {
  ediApi,
  EdiTransactionType,
  EdiDirection,
  EdiTransactionStatus,
  Generate204Response,
  Import204Response,
  Process990Response,
  Generate990Response,
  Validate204Response,
} from '@/lib/api/edi.api';

export const qk = {
  edi: {
    all: ['edi'] as const,
    transactions: (filters?: Record<string, unknown>) => ['edi', 'transactions', filters] as const,
    transaction: (id: string) => ['edi', 'transaction', id] as const,
  },
};

export function useEdiTransactions(filters?: {
  transaction_type?: EdiTransactionType;
  direction?: EdiDirection;
  status?: EdiTransactionStatus;
  load_id?: string;
  limit?: number;
  offset?: number;
}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.edi.transactions(filters),
    queryFn: () => ediApi.listTransactions(filters),
    enabled: !!user?.company_id,
    refetchInterval: 15_000,
  });
}

export function useEdiTransaction(id: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.edi.transaction(id || ''),
    queryFn: () => ediApi.getTransaction(id!),
    enabled: !!user?.company_id && !!id,
  });
}

export function useGenerate204() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      loadId,
      options,
    }: {
      loadId: string;
      options?: {
        carrierScac?: string;
        senderId?: string;
        receiverId?: string;
        paymentMethod?: 'CC' | 'PP' | 'TP';
        testFlag?: boolean;
      };
    }) => ediApi.generate204(loadId, options),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.edi.all });
      queryClient.invalidateQueries({ queryKey: ['records'] });
    },
  });
}

export function useValidate204() {
  return useMutation({
    mutationFn: (rawEdi: string) => ediApi.validate204(rawEdi),
  });
}

export function useImport204() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rawEdi: string) => ediApi.import204(rawEdi),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.edi.all });
      queryClient.invalidateQueries({ queryKey: ['records'] });
    },
  });
}

export function useProcess990() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rawEdi: string) => ediApi.process990(rawEdi),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.edi.all });
      queryClient.invalidateQueries({ queryKey: ['records'] });
    },
  });
}

export function useGenerate990() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      loadId,
      options,
    }: {
      loadId: string;
      options: {
        action: 'A' | 'D';
        reason?: string;
        scac?: string;
        senderId?: string;
        receiverId?: string;
        testFlag?: boolean;
      };
    }) => ediApi.generate990(loadId, options),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.edi.all });
      queryClient.invalidateQueries({ queryKey: ['records'] });
    },
  });
}
