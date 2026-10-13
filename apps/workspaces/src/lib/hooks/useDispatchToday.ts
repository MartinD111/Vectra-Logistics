'use client';

import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { dispatchApi } from '@/lib/api/dispatch.api';

const qk = { today: ['dispatch-today'] as const };

/** Live, tenant-scoped dispatcher queue. The server owns its aggregation. */
export function useDispatchToday() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.today,
    queryFn: dispatchApi.getToday,
    enabled: Boolean(user?.company_id),
    refetchInterval: 30_000,
  });
}
