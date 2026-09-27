export interface CandidateCarrierQuote {
  carrierId: string;
  carrierName?: string;
  scac?: string;
  quotedRateEur: number;
  lifetimeVolume?: number;
  onboardedAt?: string;
  lastTenderedAt?: string;
  equipmentTypes?: string[];
  adrCertified?: boolean;
  historicalMetrics?: Record<string, unknown>;
}

export interface HistoricalCarrierEvent {
  carrier_id: string;
  scac?: string;
  event_type: 'tender_offered' | 'tender_accepted' | 'tender_declined' | 'delivery';
  timestamp: string;
  lane?: string;
  on_time?: boolean;
  cost_eur?: number;
  accepted?: boolean;
}

export interface SubScores {
  on_time_score: number;
  acceptance_score: number;
  cost_score: number;
}

export interface MetricsSummary {
  total_tenders: number;
  accepted_tenders: number;
  acceptance_rate: number;
  completed_loads: number;
  on_time_deliveries: number;
  on_time_rate: number;
  lane_experience_count: number;
}

export interface RankedCarrier {
  carrier_id: string;
  carrier_name?: string;
  scac?: string;
  rank: number;
  composite_score: number;
  sub_scores: SubScores;
  is_exploration: boolean;
  disqualified: boolean;
  disqualification_reason: string | null;
  metrics_summary: MetricsSummary;
}

export interface RankCarriersResponse {
  load_id: string;
  corridor?: string;
  exploration_triggered: boolean;
  ranked_carriers: RankedCarrier[];
}

export type TenderStatus = 'offered' | 'accepted' | 'rejected' | 'expired' | 'withdrawn' | 'cancelled';

export interface LoadTender {
  id: string;
  company_id: string;
  load_id: string;
  carrier_id?: string;
  carrier_scac?: string;
  rank_order: number;
  status: TenderStatus;
  offered_at: string;
  expires_at: string;
  responded_at?: string | null;
  timeout_minutes: number;
  bullmq_job_id?: string | null;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

