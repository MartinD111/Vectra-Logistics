'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { dispatchApi, type DispatchTowerFilters } from '@/lib/api/dispatch.api';

export const dispatchTowerQueryKey = (companyId: string | null | undefined, filters: DispatchTowerFilters) =>
  ['dispatch-tower', companyId ?? null, filters.status ?? null, filters.credit_blocked ?? null,
    filters.exception ?? null, filters.assignment ?? null, filters.search ?? null] as const;

/** Authoritative Tower read model. The browser supplies only display filters, never tenant scope. */
export function useDispatchTower(filters: DispatchTowerFilters, pageFocused: boolean) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = dispatchTowerQueryKey(user?.company_id, filters);
  const query = useQuery({
    queryKey,
    queryFn: () => dispatchApi.getDispatchTower(filters),
    enabled: Boolean(user?.company_id),
    refetchInterval: pageFocused ? 30_000 : false,
    refetchIntervalInBackground: false,
  });

  return {
    ...query,
    refresh: query.refetch,
    invalidate: () => queryClient.invalidateQueries({ queryKey: ['dispatch-tower'] }),
  };
}
