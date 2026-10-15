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

export interface AssignEquipmentPayload {
  carrier_name?: string;
  carrier_email?: string;
  driver_name?: string;
  driver_email?: string;
  tractor_plate?: string;
  trailer_plate?: string;
  client_id?: string;
  agreed_rate?: number;
}

export interface ReportExceptionPayload {
  exception_type: 'delay' | 'breakdown' | 'accident' | 'aetr_violation' | 'route_deviation' | 'weather' | 'custom';
  severity: 'warning' | 'critical';
  description: string;
  location?: string;
}

export interface WebhookSubscription {
  id: string;
  company_id: string;
  name: string;
  url: string;
  secret?: string;
  events: string[];
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface WebhookDeliveryLog {
  id: string;
  company_id: string;
  subscription_id: string;
  event_name: string;
  event_id?: string | null;
  status: 'delivered' | 'failed';
  status_code?: number | null;
  error_text?: string | null;
  created_at: string;
}

export interface DispatchOutboxEvent {
  id: string;
  tenant_id: string;
  event_id: string;
  event_name: string;
  object_type: string;
  object_id: string;
  payload: Record<string, unknown>;
  status: string;
  created_at: string;
  published_at?: string | null;
}

export type DispatchTodayStatus = 'open' | 'assigned' | 'transit' | 'exception';
export type DispatchTodayCreditBlockReason =
  | 'credit_limit_exceeded'
  | 'credit_overdue'
  | 'credit_data_unavailable';

export interface DispatchTodayCredit {
  blocked: boolean;
  reason: DispatchTodayCreditBlockReason | null;
}

export interface DispatchTodayLoad {
  id: string;
  load_number: string;
  status: DispatchTodayStatus;
  lifecycle_status: string;
  client: string | null;
  driver: string | null;
  vehicle_plate: string | null;
  capacity: { weight_kg: number; pallets: number; volume_m3: number };
  credit: DispatchTodayCredit;
  created_at: string;
}

export interface DispatchToday {
  summary: Record<DispatchTodayStatus, number> & { total: number };
  loads: DispatchTodayLoad[];
  generated_at: string;
}

export interface DispatchTowerFilters {
  status?: DispatchTodayStatus;
  credit_blocked?: boolean;
  exception?: boolean;
  assignment?: 'assigned' | 'unassigned';
  search?: string;
}

export interface DispatchTowerLocation {
  coordinates: { lat: number; lng: number } | null;
  freshness: 'available' | 'stale' | 'unavailable';
  observed_at: string | null;
}

export interface DispatchTowerDetail {
  stops: Array<{ id: string; label: string | null; status: string | null; sequence_index: number | null }>;
  timeline: Array<{ at: string; label: string }>;
  exception: { id: string; severity: string; title: string; created_at: string } | null;
  ltl_suggestions: Array<{
    id: string;
    route_label: string;
    detour_km: number;
    detour_min: number;
    spare_after_kg: number | null;
    spare_after_pallets: number | null;
    spare_after_volume_m3: number | null;
  }>;
}

export interface DispatchTowerLoad extends DispatchTodayLoad {
  exception: boolean;
  location: DispatchTowerLocation;
  detail: DispatchTowerDetail;
}

export interface DispatchTower {
  summary: DispatchToday['summary'];
  loads: DispatchTowerLoad[];
  generated_at: string;
}

function towerQuery(filters: DispatchTowerFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export const dispatchApi = {
  getToday(): Promise<DispatchToday> {
    return apiFetch<DispatchToday>('/api/v1/fleet/dispatch/today', 'GET');
  },
  getDispatchTower(filters: DispatchTowerFilters = {}): Promise<DispatchTower> {
    return apiFetch<DispatchTower>(`/api/v1/fleet/dispatch/tower${towerQuery(filters)}`, 'GET');
  },
  async attachShipment(loadId: string, shipmentId: string): Promise<{ load: CollectionRecord }> {
    return apiFetch(`/api/v1/fleet/loads/${loadId}/shipments/${shipmentId}`, 'POST');
  },
  async detachShipment(loadId: string, shipmentId: string): Promise<{ load: CollectionRecord }> {
    return apiFetch(`/api/v1/fleet/loads/${loadId}/shipments/${shipmentId}`, 'DELETE');
  },
  async addStop(loadId: string, payload: { location_name: string; address: string; stop_type: StopType; eta?: string }): Promise<{ stop: CollectionRecord }> {
    return apiFetch(`/api/v1/fleet/loads/${loadId}/stops`, 'POST', payload);
  },
  async deleteStop(loadId: string, stopId: string): Promise<{ success: boolean }> {
    return apiFetch(`/api/v1/fleet/loads/${loadId}/stops/${stopId}`, 'DELETE');
  },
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

  async assignEquipment(
    loadId: string,
    payload: AssignEquipmentPayload
  ): Promise<{ success: boolean; load: CollectionRecord; event_id: string }> {
    return apiFetch(`/api/v1/fleet/loads/${loadId}/assign-equipment`, 'POST', payload);
  },

  async reportException(
    loadId: string,
    payload: ReportExceptionPayload
  ): Promise<{ success: boolean; load: CollectionRecord; event_id: string }> {
    return apiFetch(`/api/v1/fleet/loads/${loadId}/exception`, 'POST', payload);
  },

  async listWebhooks(): Promise<{ subscriptions: WebhookSubscription[] }> {
    const result = await apiFetch<{ webhooks: WebhookSubscription[] }>('/api/v1/fleet/dispatch/webhooks', 'GET');
    return { subscriptions: result.webhooks };
  },

  async createWebhook(payload: {
    name: string;
    url: string;
    events?: string[];
    secret?: string;
  }): Promise<{ subscription: WebhookSubscription }> {
    const result = await apiFetch<{ webhook: WebhookSubscription }>('/api/v1/fleet/dispatch/webhooks', 'POST', payload);
    return { subscription: result.webhook };
  },

  async deleteWebhook(id: string): Promise<{ success: boolean }> {
    return apiFetch(`/api/v1/fleet/dispatch/webhooks/${id}`, 'DELETE');
  },

  async listWebhookLogs(limit: number = 25): Promise<{ logs: WebhookDeliveryLog[] }> {
    return apiFetch(`/api/v1/fleet/dispatch/webhooks/logs?limit=${limit}`, 'GET');
  },

  async listDispatchOutbox(limit: number = 25): Promise<{ events: DispatchOutboxEvent[] }> {
    return apiFetch(`/api/v1/fleet/dispatch/outbox?limit=${limit}`, 'GET');
  },
};
