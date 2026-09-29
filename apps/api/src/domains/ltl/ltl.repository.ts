import { PoolClient } from 'pg';
import { db } from '../../core/db';

export interface PartialLoad {
  id: string;
  company_id: string;
  label: string;
  origin: string;
  destination: string;
  origin_lat: number;
  origin_lng: number;
  dest_lat: number;
  dest_lng: number;
  weight_kg: number;
  offered_rate_eur: number;
  status: string; // open | matched | dismissed
  created_at: Date;
}

export interface LtlSuggestion {
  id: string;
  company_id: string;
  partial_load_id: string | null;
  shipment_id: string | null;
  load_id: string | null;
  route_id: string;
  route_label: string;
  partial_label: string;
  detour_km: number;
  detour_min: number;
  added_revenue_eur: number;
  margin_eur: number;
  score: number;
  pickup_stop_idx?: number | null;
  dropoff_stop_idx?: number | null;
  detour_cost_eur?: number | null;
  spare_after_kg?: number | null;
  spare_after_pallets?: number | null;
  spare_after_volume_m3?: number | null;
  status: string; // suggested | accepted | dismissed | stale
  created_at: Date;
}

function numPartial(r: PartialLoad): PartialLoad {
  return {
    ...r,
    origin_lat: Number(r.origin_lat), origin_lng: Number(r.origin_lng),
    dest_lat: Number(r.dest_lat), dest_lng: Number(r.dest_lng),
    weight_kg: Number(r.weight_kg), offered_rate_eur: Number(r.offered_rate_eur),
  };
}
function numSuggestion(r: LtlSuggestion): LtlSuggestion {
  return {
    ...r,
    detour_km: Number(r.detour_km),
    detour_min: Number(r.detour_min),
    added_revenue_eur: Number(r.added_revenue_eur),
    margin_eur: Number(r.margin_eur),
    score: Number(r.score),
    pickup_stop_idx: r.pickup_stop_idx !== undefined && r.pickup_stop_idx !== null ? Number(r.pickup_stop_idx) : null,
    dropoff_stop_idx: r.dropoff_stop_idx !== undefined && r.dropoff_stop_idx !== null ? Number(r.dropoff_stop_idx) : null,
    detour_cost_eur: r.detour_cost_eur !== undefined && r.detour_cost_eur !== null ? Number(r.detour_cost_eur) : null,
    spare_after_kg: r.spare_after_kg !== undefined && r.spare_after_kg !== null ? Number(r.spare_after_kg) : null,
    spare_after_pallets: r.spare_after_pallets !== undefined && r.spare_after_pallets !== null ? Number(r.spare_after_pallets) : null,
    spare_after_volume_m3: r.spare_after_volume_m3 !== undefined && r.spare_after_volume_m3 !== null ? Number(r.spare_after_volume_m3) : null,
  };
}

class LtlRepository {
  // ── Partial loads ──
  async listOpenPartials(companyId: string): Promise<PartialLoad[]> {
    const { rows } = await db.query<PartialLoad>(
      `SELECT * FROM partial_loads WHERE company_id = $1 AND status = 'open' ORDER BY created_at ASC`, [companyId]);
    return rows.map(numPartial);
  }
  async listPartials(companyId: string): Promise<PartialLoad[]> {
    const { rows } = await db.query<PartialLoad>(
      `SELECT * FROM partial_loads WHERE company_id = $1 ORDER BY created_at DESC LIMIT 200`, [companyId]);
    return rows.map(numPartial);
  }
  async countPartials(companyId: string): Promise<number> {
    const { rows } = await db.query<{ n: string }>(`SELECT COUNT(*) AS n FROM partial_loads WHERE company_id = $1`, [companyId]);
    return Number(rows[0].n);
  }
  async createPartial(companyId: string, d: {
    label: string; origin: string; destination: string;
    origin_lat: number; origin_lng: number; dest_lat: number; dest_lng: number;
    weight_kg: number; offered_rate_eur: number;
  }): Promise<PartialLoad> {
    const { rows } = await db.query<PartialLoad>(
      `INSERT INTO partial_loads (company_id, label, origin, destination, origin_lat, origin_lng, dest_lat, dest_lng, weight_kg, offered_rate_eur)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [companyId, d.label, d.origin, d.destination, d.origin_lat, d.origin_lng, d.dest_lat, d.dest_lng, d.weight_kg, d.offered_rate_eur]);
    return numPartial(rows[0]);
  }
  async setPartialStatus(id: string, companyId: string, status: string): Promise<void> {
    await db.query(`UPDATE partial_loads SET status = $3 WHERE id = $1 AND company_id = $2`, [id, companyId, status]);
  }

  // ── Suggestions ──
  async listSuggestions(companyId: string): Promise<LtlSuggestion[]> {
    const { rows } = await db.query<LtlSuggestion>(
      `SELECT * FROM ltl_suggestions WHERE company_id = $1 AND status = 'suggested' ORDER BY margin_eur DESC, created_at DESC LIMIT 100`, [companyId]);
    return rows.map(numSuggestion);
  }
  async findSuggestion(id: string, companyId: string): Promise<LtlSuggestion | null> {
    const { rows } = await db.query<LtlSuggestion>(`SELECT * FROM ltl_suggestions WHERE id = $1 AND company_id = $2`, [id, companyId]);
    return rows[0] ? numSuggestion(rows[0]) : null;
  }
  /** Replace the live suggestion for a partial or shipment (only one 'suggested' per shipment/partial). */
  async upsertSuggestion(companyId: string, s: {
    partial_load_id?: string | null;
    shipment_id?: string | null;
    load_id?: string | null;
    route_id: string;
    route_label: string;
    partial_label: string;
    detour_km: number;
    detour_min: number;
    added_revenue_eur: number;
    margin_eur: number;
    score: number;
    pickup_stop_idx?: number | null;
    dropoff_stop_idx?: number | null;
    detour_cost_eur?: number | null;
    spare_after_kg?: number | null;
    spare_after_pallets?: number | null;
    spare_after_volume_m3?: number | null;
  }): Promise<LtlSuggestion> {
    if (s.shipment_id) {
      await db.query(
        `DELETE FROM ltl_suggestions WHERE shipment_id = $1 AND status = 'suggested'`,
        [s.shipment_id]
      );
    } else if (s.partial_load_id) {
      await db.query(
        `DELETE FROM ltl_suggestions WHERE partial_load_id = $1 AND status = 'suggested'`,
        [s.partial_load_id]
      );
    }
    const { rows } = await db.query<LtlSuggestion>(
      `INSERT INTO ltl_suggestions (
         company_id, partial_load_id, shipment_id, load_id, route_id, route_label, partial_label,
         detour_km, detour_min, added_revenue_eur, margin_eur, score,
         pickup_stop_idx, dropoff_stop_idx, detour_cost_eur, spare_after_kg, spare_after_pallets, spare_after_volume_m3
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING *`,
      [
        companyId,
        s.partial_load_id ?? null,
        s.shipment_id ?? null,
        s.load_id ?? null,
        s.route_id,
        s.route_label,
        s.partial_label,
        s.detour_km,
        s.detour_min,
        s.added_revenue_eur,
        s.margin_eur,
        s.score,
        s.pickup_stop_idx ?? null,
        s.dropoff_stop_idx ?? null,
        s.detour_cost_eur ?? null,
        s.spare_after_kg ?? null,
        s.spare_after_pallets ?? null,
        s.spare_after_volume_m3 ?? null,
      ]
    );
    return numSuggestion(rows[0]);
  }
  async setSuggestionStatus(id: string, companyId: string, status: string, client?: PoolClient): Promise<LtlSuggestion | null> {
    const executor = client ?? db;
    const { rows } = await executor.query<LtlSuggestion>(
      `UPDATE ltl_suggestions SET status = $3 WHERE id = $1 AND company_id = $2 RETURNING *`, [id, companyId, status]);
    return rows[0] ? numSuggestion(rows[0]) : null;
  }
  async setSuggestionsStatusByShipment(companyId: string, shipmentId: string, status: string): Promise<LtlSuggestion[]> {
    const { rows } = await db.query<LtlSuggestion>(
      `UPDATE ltl_suggestions SET status = $3 WHERE company_id = $1 AND shipment_id = $2 AND status = 'suggested' RETURNING *`,
      [companyId, shipmentId, status]
    );
    return rows.map(numSuggestion);
  }
  async setSuggestionsStatusByLoad(companyId: string, loadId: string, status: string): Promise<LtlSuggestion[]> {
    const { rows } = await db.query<LtlSuggestion>(
      `UPDATE ltl_suggestions SET status = $3 WHERE company_id = $1 AND load_id = $2 AND status = 'suggested' RETURNING *`,
      [companyId, loadId, status]
    );
    return rows.map(numSuggestion);
  }
}

export const ltlRepository = new LtlRepository();
