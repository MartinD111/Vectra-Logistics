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
  Generate214Payload,
  Generate214Response,
  Validate214Response,
  Import214Response,
  LoadMilestonesResponse,
  Generate210Payload,
  Generate210Response,
  Validate210Response,
  Import210Response,
  LoadInvoiceResponse,
} from '@/lib/api/edi.api';

export const qk = {
  edi: {
    all: ['edi'] as const,
    transactions: (filters?: Record<string, unknown>) => ['edi', 'transactions', filters] as const,
    transaction: (id: string) => ['edi', 'transaction', id] as const,
    milestones: (loadId: string) => ['edi', 'milestones', loadId] as const,
    invoice: (loadId: string) => ['edi', 'invoice', loadId] as const,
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

export function useLoadMilestones(loadId: string | null | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.edi.milestones(loadId || ''),
    queryFn: () => ediApi.getLoadMilestones(loadId!),
    enabled: !!user?.company_id && !!loadId,
    refetchInterval: 10_000,
  });
}

export function useGenerate214() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      loadId,
      payload,
    }: {
      loadId: string;
      payload: Generate214Payload;
    }) => ediApi.generate214(loadId, payload),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: qk.edi.all });
      queryClient.invalidateQueries({ queryKey: ['records'] });
      queryClient.invalidateQueries({ queryKey: qk.edi.milestones(variables.loadId) });
    },
  });
}

export function useValidate214() {
  return useMutation({
    mutationFn: (rawEdi: string) => ediApi.validate214(rawEdi),
  });
}

export function useImport214() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rawEdi: string) => ediApi.import214(rawEdi),
    onSuccess: (data: Import214Response) => {
      queryClient.invalidateQueries({ queryKey: qk.edi.all });
      queryClient.invalidateQueries({ queryKey: ['records'] });
      if (data?.loadId) {
        queryClient.invalidateQueries({ queryKey: qk.edi.milestones(data.loadId) });
      }
    },
  });
}

export function useLoadInvoice(loadId: string | null | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.edi.invoice(loadId || ''),
    queryFn: () => ediApi.getLoadInvoice(loadId!),
    enabled: !!user?.company_id && !!loadId,
  });
}

export function useGenerate210() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      loadId,
      payload,
    }: {
      loadId: string;
      payload: Generate210Payload;
    }) => ediApi.generate210(loadId, payload),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: qk.edi.all });
      queryClient.invalidateQueries({ queryKey: ['records'] });
      queryClient.invalidateQueries({ queryKey: qk.edi.invoice(variables.loadId) });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
  });
}

export function useValidate210() {
  return useMutation({
    mutationFn: (rawEdi: string) => ediApi.validate210(rawEdi),
  });
}

export function useImport210() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rawEdi: string) => ediApi.import210(rawEdi),
    onSuccess: (data: Import210Response) => {
      queryClient.invalidateQueries({ queryKey: qk.edi.all });
      queryClient.invalidateQueries({ queryKey: ['records'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      if (data?.loadId) {
        queryClient.invalidateQueries({ queryKey: qk.edi.invoice(data.loadId) });
      }
    },
  });
}

