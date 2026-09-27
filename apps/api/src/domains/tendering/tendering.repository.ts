import { db } from '../../core/db';
import { CollectionRecordRow } from '../records/records.types';
import { CandidateCarrierQuote, HistoricalCarrierEvent } from './tendering.types';

export interface CarrierFilterOptions {
  equipmentType?: string;
  adrRequired?: boolean;
  carrierIds?: string[];
}

export class TenderingRepository {
  /**
   * Fetches carriers from collection_records and applies database pre-filtering (D-15):
   * checks equipment compatibility and ADR certifications.
   */
  async findEligibleCarriers(
    companyId: string,
    filter: CarrierFilterOptions = {}
  ): Promise<CandidateCarrierQuote[]> {
    const { rows } = await db.query<CollectionRecordRow>(
      `SELECT r.* FROM collection_records r
       JOIN data_collections c ON r.collection_id = c.id
       WHERE c.company_id = $1
         AND lower(c.name) = 'carriers'
         AND r.archived_at IS NULL
       ORDER BY r.created_at ASC`,
      [companyId]
    );

    const eligibleCarriers: CandidateCarrierQuote[] = [];

    for (const row of rows) {
      const p = (row.props as Record<string, any>) || {};
      const status = String(p.status || 'active').toLowerCase();

      // Exclude inactive / suspended carriers
      if (status === 'inactive' || status === 'suspended') {
        continue;
      }

      // If specific carrierIds provided, only match those
      if (filter.carrierIds && filter.carrierIds.length > 0 && !filter.carrierIds.includes(row.id)) {
        continue;
      }

      // Resolve equipment compatibility (D-15)
      const carrierEquipment: string[] = Array.isArray(p.equipment_types)
        ? p.equipment_types.map((eq: string) => String(eq).toLowerCase())
        : p.equipment_types
        ? [String(p.equipment_types).toLowerCase()]
        : ['curtainsider', 'dry_van'];

      if (filter.equipmentType) {
        const requiredEq = filter.equipmentType.toLowerCase();
        const isMatch = carrierEquipment.some((eq) => eq === requiredEq || eq.includes(requiredEq));
        if (!isMatch) {
          continue;
        }
      }

      // Resolve ADR dangerous goods certification (D-15)
      const isAdrCertified = p.adr_certified === true || p.adr_certified === 'true';
      if (filter.adrRequired && !isAdrCertified) {
        continue;
      }

      eligibleCarriers.push({
        carrierId: row.id,
        carrierName: p.name || `Carrier ${row.id.slice(0, 8)}`,
        scac: p.scac || undefined,
        quotedRateEur: Number(p.base_rate_eur || p.rate || 1000.0),
        equipmentTypes: carrierEquipment,
        adrCertified: isAdrCertified,
        onboardedAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
        historicalMetrics: p.historical_metrics || undefined,
      });
    }

    return eligibleCarriers;
  }

  /**
   * Retrieves historical EDI 204, 990, and 214 transactions from the last 90 days (D-03).
   */
  async getCarrierHistoricalEvents(
    companyId: string,
    carrierScacList: string[] = [],
    windowDays: number = 90
  ): Promise<HistoricalCarrierEvent[]> {
    const scacParam = carrierScacList.length > 0 ? carrierScacList : [];

    const { rows } = await db.query<{
      id: string;
      transaction_type: string;
      status: string;
      carrier_scac: string | null;
      load_id: string | null;
      parsed_payload: any;
      created_at: Date;
    }>(
      `SELECT id, transaction_type, status, carrier_scac, load_id, parsed_payload, created_at
       FROM edi_transactions
       WHERE company_id = $1
         AND transaction_type IN ('204', '990', '214')
         AND created_at >= NOW() - ($2 || ' days')::INTERVAL
         AND ($3::text[] = '{}' OR carrier_scac = ANY($3))
       ORDER BY created_at ASC`,
      [companyId, windowDays, scacParam]
    );

    const events: HistoricalCarrierEvent[] = [];

    for (const r of rows) {
      const payload = r.parsed_payload || {};
      const scac = r.carrier_scac || undefined;
      const cid = payload.carrier_id || scac || r.id;

      if (r.transaction_type === '204') {
        events.push({
          carrier_id: cid,
          scac,
          event_type: 'tender_offered',
          timestamp: new Date(r.created_at).toISOString(),
          lane: payload.corridor || payload.lane || undefined,
        });
      } else if (r.transaction_type === '990') {
        const isAccepted = r.status === 'accepted' || payload.action_code === 'A';
        events.push({
          carrier_id: cid,
          scac,
          event_type: isAccepted ? 'tender_accepted' : 'tender_declined',
          accepted: isAccepted,
          timestamp: new Date(r.created_at).toISOString(),
          lane: payload.corridor || payload.lane || undefined,
        });
      } else if (r.transaction_type === '214') {
        const code = payload.status_code || payload.last_status_code;
        if (code === 'D1' || r.status === 'processed') {
          const isLate = Boolean(payload.exception_flag || payload.delayed || r.status === 'error');
          events.push({
            carrier_id: cid,
            scac,
            event_type: 'delivery',
            on_time: !isLate,
            timestamp: new Date(r.created_at).toISOString(),
            lane: payload.corridor || payload.lane || undefined,
          });
        }
      }
    }

    return events;
  }

  /**
   * Queries lifetime completed loads and most recent tender dates from Loads collection.
   */
  async getCarrierLifetimeStats(
    companyId: string
  ): Promise<Map<string, { lifetimeVolume: number; lastTenderedAt?: string }>> {
    const map = new Map<string, { lifetimeVolume: number; lastTenderedAt?: string }>();

    const { rows } = await db.query<{
      carrier_id: string;
      scac: string;
      completed_count: string;
      last_tender_at: string | null;
    }>(
      `SELECT
         COALESCE(props->>'carrier', '') as carrier_id,
         COALESCE(props->>'tender_carrier_scac', '') as scac,
         COUNT(*) FILTER (WHERE props->>'status' IN ('delivered', 'completed')) as completed_count,
         MAX(COALESCE(props->>'tender_response_at', props->>'assigned_at', created_at::text)) as last_tender_at
       FROM collection_records r
       JOIN data_collections c ON r.collection_id = c.id
       WHERE c.company_id = $1
         AND lower(c.name) = 'loads'
         AND r.archived_at IS NULL
       GROUP BY props->>'carrier', props->>'tender_carrier_scac'`,
      [companyId]
    );

    for (const r of rows) {
      const vol = parseInt(r.completed_count || '0', 10);
      const stats = {
        lifetimeVolume: vol,
        lastTenderedAt: r.last_tender_at || undefined,
      };
      if (r.carrier_id) map.set(r.carrier_id, stats);
      if (r.scac) map.set(r.scac, stats);
    }

    return map;
  }
}

export const tenderingRepository = new TenderingRepository();
