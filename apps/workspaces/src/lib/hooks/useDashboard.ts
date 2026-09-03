import { useQuery } from '@tanstack/react-query';
import { dashboardApi, DashboardFilter } from '../api/dashboard.api';

export function useDashboardSummary(filters?: DashboardFilter) {
  return useQuery({
    queryKey: ['dashboard', 'summary', filters],
    queryFn: () => dashboardApi.getDashboardSummary(filters),
  });
}
