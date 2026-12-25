import type { StopType } from './dispatch.types';

export type DriverStopAction = 'arrived' | 'picked_up' | 'delivered' | 'failed';

export type DriverTaskEventAction = DriverStopAction | 'pod_uploaded';

export type DriverFailureReason =
  | 'recipient_absent'
  | 'address_issue'
  | 'damaged_goods'
  | 'refused'
  | 'dock_closed'
  | 'other';

export type DriverStopStage =
  | 'pending'
  | 'arrived'
  | 'picked_up'
  | 'delivered'
  | 'failed';

export interface DriverUserIdentity {
  user_id: string;
  company_id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  role: string;
}

export interface DriverProfileView {
  driver_id: string | null;
  user_id: string;
  name: string;
  email: string;
  phone: string | null;
  license_number: string | null;
  role: string;
}

export interface DriverStopView {
  id: string;
  load_id: string;
  sequence_index: number;
  stop_type: StopType;
  location_name: string;
  address: string | null;
  eta: string | null;
  stage: DriverStopStage;
  raw_status: string;
  contact_name: string | null;
  contact_phone: string | null;
  instructions: string | null;
  driver_note: string | null;
  failure_reason: DriverFailureReason | null;
  recipient_name: string | null;
  pod_url: string | null;
  pod_uploaded_at: string | null;
  signature_captured: boolean;
  updated_at: string | null;
  is_virtual: boolean;
}

export interface DriverTaskEventRow {
  id: string;
  company_id: string;
  user_id: string;
  driver_id: string | null;
  load_id: string;
  stop_id: string | null;
  idempotency_key: string;
  action: DriverTaskEventAction;
  note: string | null;
  failure_reason: string | null;
  recipient_name: string | null;
  pod_document_id: string | null;
  pod_url: string | null;
  client_recorded_at: Date | null;
  created_at: Date;
}

export interface DriverTaskEventView {
  id: string;
  load_id: string;
  stop_id: string | null;
  idempotency_key: string;
  action: DriverTaskEventAction;
  note: string | null;
  failure_reason: string | null;
  recipient_name: string | null;
  pod_url: string | null;
  client_recorded_at: string | null;
  created_at: string;
}

export interface DriverTaskView {
  load_id: string;
  load_number: string;
  status: string;
  client_name: string | null;
  tractor_plate: string | null;
  trailer_plate: string | null;
  carrier_name: string | null;
  assigned_at: string | null;
  dispatched_at: string | null;
  completed_at: string | null;
  pod_url: string | null;
  stops: DriverStopView[];
  recent_events: DriverTaskEventView[];
}

export interface DriverTasksSummary {
  total_loads: number;
  active_loads: number;
  completed_loads: number;
  total_stops: number;
  completed_stops: number;
  failed_stops: number;
  next_load_id: string | null;
  next_stop_id: string | null;
}

export interface DriverTasksResponse {
  driver: DriverProfileView;
  summary: DriverTasksSummary;
  tasks: DriverTaskView[];
  generated_at: string;
}

export interface DriverActionResult {
  ok: true;
  idempotent_replay: boolean;
  event: DriverTaskEventView;
  task: DriverTaskView;
}

export interface DriverPodUploadResult {
  ok: true;
  idempotent_replay: boolean;
  pod_url: string;
  document_id: string | null;
  event: DriverTaskEventView;
  task: DriverTaskView;
}
