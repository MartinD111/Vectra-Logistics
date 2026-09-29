export type LoadLifecycleStatus =
  | 'draft'
  | 'assigned'
  | 'dispatched'
  | 'in_transit'
  | 'delivered'
  | 'completed'
  | 'cancelled';

export type StopStatus = 'pending' | 'arrived' | 'departed' | 'completed' | 'suggested_arrival' | 'suggested_departure';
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

export interface ReorderStopsDto {
  stop_ids: string[];
}

export interface UpdateStopStatusDto {
  status: StopStatus;
  manual_override?: boolean;
}

export interface TransitionLoadStatusDto {
  status: LoadLifecycleStatus;
  note?: string;
}

export interface StopRecordProps {
  location_name?: string;
  address?: string;
  stop_type?: StopType;
  sequence_index?: number;
  status?: StopStatus;
  eta?: string;
  manual_override?: boolean;
  load?: string;
  [key: string]: unknown;
}

export interface LoadRecordProps {
  load_number?: string;
  status?: LoadLifecycleStatus;
  carrier?: string;
  driver?: string;
  vehicle_plate?: string;
  tractor_plate?: string;
  trailer_plate?: string;
  carrier_email?: string;
  driver_email?: string;
  assigned_at?: string;
  assigned_by?: string;
  dispatched_at?: string;
  completed_at?: string;
  client?: string;
  agreed_rate?: number;
  shipments?: string[];
  stops?: string[];
  [key: string]: unknown;
}

export type DispatchExceptionSeverity = 'warning' | 'critical';

export type DispatchExceptionType =
  | 'delay'
  | 'breakdown'
  | 'accident'
  | 'aetr_violation'
  | 'route_deviation'
  | 'weather'
  | 'custom';

export interface DispatchExceptionPayload {
  load_id: string;
  load_number: string;
  exception_type: DispatchExceptionType;
  severity: DispatchExceptionSeverity;
  description: string;
  location?: string;
  timestamp: string;
  reported_by?: string;
}

export interface WebhookSubscription {
  id: string;
  company_id: string;
  name: string;
  url: string;
  secret: string;
  events: string[];
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface WebhookDeliveryLog {
  id: string;
  company_id: string;
  subscription_id: string;
  event_name: string;
  event_id?: string;
  status: 'delivered' | 'failed';
  status_code?: number;
  error_text?: string;
  created_at: Date;
}
