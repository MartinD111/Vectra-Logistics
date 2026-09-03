import { apiFetch } from './client';
import type { CollectionRecord } from './records.api';

export type LoadLifecycleStatus =
  | 'draft'
  | 'assigned'
  | 'dispatched'
  | 'in_transit'
  | 'delivered'
  | 'completed'
  | 'cancelled';

export type StopStatus = 'pending' | 'arrived' | 'departed' | 'completed';
export type StopType = 'pickup' | 'delivery' | 'relay';

export const VALID_LOAD_TRANSITIONS: Record<LoadLifecycleStatus, LoadLifecycleStatus[]> = {
  draft: ['assigned', 'cancelled'],
  assigned: ['dispatched', 'draft', 'cancelled'],
  dispatched: ['in_transit', 'assigned', 'cancelled'],
  in_transit: ['delivered', 'dispatched', 'cancelled'],
  delivered: ['completed', 'cancelled'],
  completed: [],
  cancelled: ['draft'],
};

export const dispatchApi = {
  async reorderStops(loadId: string, stopIds: string[]): Promise<{
    success: boolean;
    load_id: string;
    reordered_count: number;
    stop_ids: string[];
  }> {
    return apiFetch(`/api/v1/fleet/loads/${loadId}/stops/reorder`, 'POST', {
      stop_ids: stopIds,
    });
  },

  async updateStopStatus(
    stopId: string,
    status: StopStatus,
    manualOverride: boolean = true
  ): Promise<{ stop: CollectionRecord }> {
    return apiFetch(`/api/v1/fleet/stops/${stopId}/status`, 'PATCH', {
      status,
      manual_override: manualOverride,
    });
  },

  async transitionLoadStatus(
    loadId: string,
    status: LoadLifecycleStatus,
    note?: string
  ): Promise<{ load: CollectionRecord }> {
    return apiFetch(`/api/v1/fleet/loads/${loadId}/status`, 'PATCH', {
      status,
      note,
    });
  },
};
