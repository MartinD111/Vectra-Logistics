import { apiFetch } from './client';

export type DriverStopAction = 'arrived' | 'picked_up' | 'delivered' | 'failed';
export type DriverTaskEventAction = DriverStopAction | 'pod_uploaded';
export type DriverStopType = 'pickup' | 'delivery' | 'relay';
export type DriverStopStage = 'pending' | 'arrived' | 'picked_up' | 'delivered' | 'failed';
export type DriverFailureReason =
  | 'recipient_absent'
  | 'address_issue'
  | 'damaged_goods'
  | 'refused'
  | 'dock_closed'
  | 'other';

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
  stop_type: DriverStopType;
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
  /** UI-only flag set when local offline operations are queued for this stop. */
  pending_sync?: boolean;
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

export interface DriverStopActionPayload {
  action: DriverStopAction;
  idempotency_key: string;
  note?: string | null;
  failure_reason?: DriverFailureReason | null;
  client_recorded_at?: string | null;
}

export interface DriverActionResult {
  ok: true;
  idempotent_replay: boolean;
  event: DriverTaskEventView;
  task: DriverTaskView;
}

export interface DriverPodUploadPayload {
  file: Blob;
  fileName: string;
  stopId?: string | null;
  idempotencyKey: string;
  recipientName?: string | null;
  note?: string | null;
  signatureDataUrl?: string | null;
  clientRecordedAt?: string | null;
}

export interface DriverPodUploadResult {
  ok: true;
  idempotent_replay: boolean;
  pod_url: string;
  document_id: string | null;
  event: DriverTaskEventView;
  task: DriverTaskView;
}

const BASE = '/api/v1/driver';

export const driverApi = {
  listTasks: (signal?: AbortSignal) =>
    apiFetch<DriverTasksResponse>(`${BASE}/tasks`, 'GET', undefined, { signal }),

  recordStopAction: (loadId: string, stopId: string, payload: DriverStopActionPayload) =>
    apiFetch<DriverActionResult>(
      `${BASE}/tasks/${encodeURIComponent(loadId)}/stops/${encodeURIComponent(stopId)}/action`,
      'POST',
      payload,
    ),

  uploadPod: (loadId: string, payload: DriverPodUploadPayload) => {
    const fd = new FormData();
    fd.append('file', payload.file, payload.fileName || 'pod.jpg');
    fd.append('idempotency_key', payload.idempotencyKey);
    if (payload.stopId) fd.append('stop_id', payload.stopId);
    if (payload.recipientName) fd.append('recipient_name', payload.recipientName);
    if (payload.note) fd.append('note', payload.note);
    if (payload.signatureDataUrl) fd.append('signature_data_url', payload.signatureDataUrl);
    if (payload.clientRecordedAt) fd.append('client_recorded_at', payload.clientRecordedAt);
    return apiFetch<DriverPodUploadResult>(
      `${BASE}/tasks/${encodeURIComponent(loadId)}/pod`,
      'POST',
      fd,
    );
  },
};
