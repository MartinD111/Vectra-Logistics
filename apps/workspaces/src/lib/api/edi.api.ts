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

export interface TrackingMilestone {
  id: string;
  code: string;
  description: string;
  timestamp: string;
  location?: string;
  exception: boolean;
  reason?: string;
  source: string;
}

export interface Generate214Payload {
  statusCode: string;
  reasonCode?: string;
  city?: string;
  country?: string;
  remarks?: string;
  timestamp?: string;
  senderId?: string;
  receiverId?: string;
  carrierScac?: string;
  testFlag?: boolean;
}

export interface Generate214Response {
  rawEdi: string;
  transaction: EdiTransaction;
  milestone: TrackingMilestone;
}

export interface Validate214Response {
  valid: boolean;
  errors: string[];
  warnings: string[];
  segmentCount: number;
  document?: {
    b10: { referenceId: string; shipmentId: string; scac: string };
    milestones: {
      lx: number;
      at7: { statusCode: string; statusReasonCode?: string; date: string; time: string };
      ms1?: { city: string; country?: string };
      remarks?: string[];
    }[];
  };
}

export interface Import214Response {
  loadId: string;
  loadNumber: string;
  updatedStatus: string;
  milestonesCount: number;
  exceptionFlag: boolean;
  exceptionReason?: string | null;
  transaction: EdiTransaction;
}

export interface LoadMilestonesResponse {
  loadId: string;
  loadNumber: string;
  status: string;
  exceptionFlag: boolean;
  exceptionReason: string | null;
  lastStatusCode: string | null;
  lastStatusAt: string | null;
  lastLocation: string | null;
  milestones: TrackingMilestone[];
}

export interface AccessorialCharge {
  code: string;
  name: string;
  amount: number;
  note?: string;
}

export interface Generate210Payload {
  invoiceNumber?: string;
  freightRate?: number;
  fuelSurchargePercent?: number;
  accessorials?: AccessorialCharge[];
  currency?: string;
  vatTreatment?: string;
  vatRate?: number;
  carrierScac?: string;
  billToId?: string;
  senderId?: string;
  receiverId?: string;
  testFlag?: boolean;
}

export interface Generate210Response {
  success: boolean;
  invoice: Record<string, unknown>;
  transaction: EdiTransaction;
  rawEdi: string;
  document: Record<string, unknown>;
  validation: {
    valid: boolean;
    errors: string[];
    warnings: string[];
    segmentCount: number;
  };
}

export interface Validate210Response {
  valid: boolean;
  errors: string[];
  warnings: string[];
  document: Record<string, unknown> | null;
}

export interface Import210Response {
  success: boolean;
  invoiceId: string;
  loadId: string | null;
  transactionId: string;
  warnings: string[];
}

export interface LoadInvoiceResponse {
  invoice: Record<string, unknown> | null;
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

  async generate214(loadId: string, payload: Generate214Payload): Promise<Generate214Response> {
    return apiFetch(`/api/v1/edi/loads/${loadId}/status/214`, 'POST', payload);
  },

  async validate214(rawEdi: string): Promise<Validate214Response> {
    return apiFetch('/api/v1/edi/status/214/validate', 'POST', { rawEdi });
  },

  async import214(rawEdi: string): Promise<Import214Response> {
    return apiFetch('/api/v1/edi/status/214/import', 'POST', { rawEdi });
  },

  async getLoadMilestones(loadId: string): Promise<LoadMilestonesResponse> {
    return apiFetch(`/api/v1/edi/loads/${loadId}/milestones`, 'GET');
  },

  async generate210(loadId: string, payload: Generate210Payload): Promise<Generate210Response> {
    return apiFetch(`/api/v1/edi/loads/${loadId}/invoice/210`, 'POST', payload);
  },

  async getLoadInvoice(loadId: string): Promise<LoadInvoiceResponse> {
    return apiFetch(`/api/v1/edi/loads/${loadId}/invoice`, 'GET');
  },

  async validate210(rawEdi: string): Promise<Validate210Response> {
    return apiFetch('/api/v1/edi/invoice/210/validate', 'POST', { rawEdi });
  },

  async import210(rawEdi: string): Promise<Import210Response> {
    return apiFetch('/api/v1/edi/invoice/210/import', 'POST', { rawEdi });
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
