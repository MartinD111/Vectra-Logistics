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
  shipments?: string[];
  stops?: string[];
  [key: string]: unknown;
}
