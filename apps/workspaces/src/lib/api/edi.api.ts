import { apiFetch } from './client';

export type EdiTransactionType = '204' | '990' | '214' | '210';
export type EdiDirection = 'inbound' | 'outbound';
export type EdiTransactionStatus =
  | 'draft'
  | 'generated'
  | 'sent'
  | 'received'
  | 'processed'
  | 'accepted'
  | 'declined'
  | 'error';

export interface EdiTransaction {
  id: string;
  company_id: string;
  transaction_type: EdiTransactionType;
  direction: EdiDirection;
  status: EdiTransactionStatus;
  control_number: string;
  sender_id: string | null;
  receiver_id: string | null;
  carrier_scac: string | null;
  load_id: string | null;
  raw_edi: string;
  parsed_payload: Record<string, unknown>;
  ack_status: string;
  errors: unknown[];
  created_at: string;
  updated_at: string;
}

export interface Generate204Response {
  success: boolean;
  transaction_id: string;
  control_number: string;
  raw_edi: string;
  load_id: string;
  load_number: string;
  carrier_scac: string;
}

export interface Validate204Response {
  valid: boolean;
  validation: {
    valid: boolean;
    errors: string[];
    warnings: string[];
    segmentCount: number;
    transactionType?: string;
  };
  summary?: {
    shipment_id: string;
    scac: string;
    stops_count: number;
    stops: { sequence: number; type: string; location: string; date?: string }[];
    total_weight?: number;
    charge?: number;
  };
}

export interface Import204Response {
  success: boolean;
  transaction_id: string;
  load_id: string;
  load_number: string;
  carrier_scac: string;
  stop_ids: string[];
  shipment_id: string;
}

export interface Process990Response {
  success: boolean;
  transaction_id: string;
  action: 'A' | 'D' | 'C';
  tender_status: 'accepted' | 'declined';
  load_id: string;
  load_number: string;
  carrier_scac: string;
  lifecycle_status: string;
  remarks: string;
}

export interface Generate990Response {
  success: boolean;
  transaction_id: string;
  control_number: string;
  raw_edi: string;
  load_id: string;
  action: 'A' | 'D';
}

export const ediApi = {
  async generate204(
    loadId: string,
    options?: {
      carrierScac?: string;
      senderId?: string;
      receiverId?: string;
      paymentMethod?: 'CC' | 'PP' | 'TP';
      testFlag?: boolean;
    }
  ): Promise<Generate204Response> {
    return apiFetch(`/api/v1/edi/loads/${loadId}/tender/204`, 'POST', options || {});
  },

  async validate204(rawEdi: string): Promise<Validate204Response> {
    return apiFetch('/api/v1/edi/tender/204/validate', 'POST', { rawEdi });
  },

  async import204(rawEdi: string): Promise<Import204Response> {
    return apiFetch('/api/v1/edi/tender/204/import', 'POST', { rawEdi });
  },

  async process990(rawEdi: string): Promise<Process990Response> {
    return apiFetch('/api/v1/edi/tender/990/response', 'POST', { rawEdi });
  },

  async generate990(
    loadId: string,
    options: {
      action: 'A' | 'D';
      reason?: string;
      scac?: string;
      senderId?: string;
      receiverId?: string;
      testFlag?: boolean;
    }
  ): Promise<Generate990Response> {
    return apiFetch(`/api/v1/edi/loads/${loadId}/tender/990`, 'POST', options);
  },

  async listTransactions(filters?: {
    transaction_type?: EdiTransactionType;
    direction?: EdiDirection;
    status?: EdiTransactionStatus;
    load_id?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ transactions: EdiTransaction[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.transaction_type) params.set('transaction_type', filters.transaction_type);
    if (filters?.direction) params.set('direction', filters.direction);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.load_id) params.set('load_id', filters.load_id);
    if (filters?.limit) params.set('limit', String(filters.limit));
    if (filters?.offset) params.set('offset', String(filters.offset));

    const qs = params.toString();
    return apiFetch(`/api/v1/edi/transactions${qs ? `?${qs}` : ''}`, 'GET');
  },

  async getTransaction(id: string): Promise<{ transaction: EdiTransaction }> {
    return apiFetch(`/api/v1/edi/transactions/${id}`, 'GET');
  },
};
