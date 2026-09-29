import { apiFetch } from './client';

export interface ActiveTenderInfo {
  id: string;
  carrier_id?: string;
  carrier_name?: string;
  carrier_scac?: string;
  rank_order: number;
  timeout_minutes: number;
  expires_at: string;
  remaining_seconds: number;
}

export interface TenderStageLoad {
  id: string;
  load_number: string;
  origin: string;
  destination: string;
  cargo_weight: number;
  target_rate: number;
  agreed_rate: number;
  margin_percent: number;
  approval_status: string;
  approval_reason?: string | null;
  tender_status: string;
  active_tender?: ActiveTenderInfo;
  tender_history_count?: number;
  created_at: string;
}

export interface ControlTowerMetrics {
  active_tenders_count: number;
  pending_margin_review_count: number;
  auto_tender_win_rate: number;
  avg_acceptance_minutes: number;
  active_spot_postings_count?: number;
}

export interface ControlTowerFunnelData {
  stages: {
    pending_review: TenderStageLoad[];
    queued: TenderStageLoad[];
    active: TenderStageLoad[];
    spot_market: TenderStageLoad[];
    booked: TenderStageLoad[];
    exhausted: TenderStageLoad[];
  };
  metrics: ControlTowerMetrics;
}

export interface LoadTenderRecord {
  id: string;
  company_id: string;
  load_id: string;
  carrier_id?: string;
  carrier_scac?: string;
  carrier_name?: string;
  rank_order: number;
  status: 'offered' | 'accepted' | 'rejected' | 'expired' | 'withdrawn' | 'cancelled';
  offered_at: string;
  expires_at: string;
  responded_at?: string | null;
  timeout_minutes: number;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DispatchPacketInfo {
  id: string;
  load_id: string;
  rate_con_number: string;
  carrier_email?: string;
  carrier_scac?: string;
  status: 'simulated' | 'transmitted' | 'failed';
  transmitted_at?: string;
  outlook_message_id?: string;
  pdf_size_bytes?: number;
}

export const tenderingApi = {
  async getControlTowerFunnel(): Promise<ControlTowerFunnelData> {
    const res = await apiFetch<{ success: boolean } & ControlTowerFunnelData>(
      '/api/v1/tendering/control-tower/funnel',
      'GET'
    );
    return {
      stages: res.stages,
      metrics: res.metrics,
    };
  },

  async forceTimeout(tenderId: string): Promise<{ success: boolean; message: string }> {
    return apiFetch<{ success: boolean; message: string }>(
      `/api/v1/tendering/tenders/${tenderId}/force-timeout`,
      'POST'
    );
  },

  async withdrawTender(
    loadId: string,
    reason?: string
  ): Promise<{ success: boolean; load_id: string; tender_status: string }> {
    return apiFetch(
      `/api/v1/tendering/loads/${loadId}/withdraw`,
      'POST',
      { reason }
    );
  },

  async extendTimeout(
    tenderId: string,
    extensionMinutes = 15
  ): Promise<{ success: boolean; tender: LoadTenderRecord }> {
    return apiFetch(
      `/api/v1/tendering/tenders/${tenderId}/extend-timeout`,
      'POST',
      { extensionMinutes }
    );
  },

  async approveMargin(loadId: string): Promise<{ success: boolean }> {
    return apiFetch(`/api/v1/tendering/loads/${loadId}/margin-approve`, 'POST');
  },

  async startWaterfall(loadId: string): Promise<{ success: boolean }> {
    return apiFetch(`/api/v1/tendering/loads/${loadId}/waterfall-start`, 'POST');
  },

  async getLoadTenders(loadId: string): Promise<LoadTenderRecord[]> {
    const res = await apiFetch<{ success: boolean; tenders: LoadTenderRecord[] }>(
      `/api/v1/tendering/loads/${loadId}/tenders`,
      'GET'
    );
    return res.tenders || [];
  },

  async getDispatchPacket(loadId: string): Promise<DispatchPacketInfo | null> {
    try {
      const res = await apiFetch<{ success: boolean; packet: DispatchPacketInfo }>(
        `/api/v1/tendering/loads/${loadId}/dispatch-packet`,
        'GET'
      );
      return res.packet || null;
    } catch {
      return null;
    }
  },
};
