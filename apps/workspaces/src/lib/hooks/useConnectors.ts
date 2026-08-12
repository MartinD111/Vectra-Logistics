'use client';

// React Query hooks wrapping connectors.api.ts's connector-registry endpoints
// (Plan 40-04's `/api/v1/connectors*` routes). Mirrors useOutlook.ts's/
// usePluginInstalls.ts's established qk/useQuery/useMutation conventions.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { connectorsApi } from '@/lib/api/connectors.api';

const qk = {
  catalog: ['connectors', 'catalog'] as const,
  logs: (id: string) => ['connectors', 'connections', id, 'logs'] as const,
};

export function useConnectorCatalog() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.catalog,
    queryFn: connectorsApi.catalog,
    enabled: !!user?.company_id,
    staleTime: 1000 * 30,
  });
}

// `enabled` param lets ConnectorCard.tsx gate the "view more" expander's
// fetch until the user actually expands it (D-08).
export function useConnectionLogs(id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: id ? qk.logs(id) : (['connectors', 'connections', 'none', 'logs'] as const),
    queryFn: () => connectorsApi.logs(id as string, 10),
    enabled: enabled && !!id,
    staleTime: 1000 * 15,
  });
}

export function useConnectConnector() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (connectorId: string) => connectorsApi.connect(connectorId),
    onSuccess: (result) => {
      if (result.mode === 'redirect') {
        window.location.href = result.authorizeUrl;
      } else {
        qc.invalidateQueries({ queryKey: qk.catalog });
      }
    },
  });
}

export function useDisconnectConnector() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => connectorsApi.disconnect(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.catalog }),
  });
}

export function useToggleConnection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; enabled: boolean }) => connectorsApi.toggle(input.id, input.enabled),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.catalog }),
  });
}

// Invalidates both the catalog (status may have changed) and that
// connection's logs (a new health_check log row was just written).
export function useTestConnection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => connectorsApi.test(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: qk.catalog });
      qc.invalidateQueries({ queryKey: qk.logs(id) });
    },
  });
}
