import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { emitToRoom } from '../../core/realtime/bus';
import { recordsRepository } from '../records/records.repository';
import { CollectionRecordRow } from '../records/records.types';

export interface MarginCalculationResult {
  netMarginEur: number;
  marginPct: number;
}

export interface MarginEvaluationResult {
  loadId: string;
  revenueEur: number;
  costEur: number;
  netMarginEur: number;
  marginPct: number;
  threshold: number;
  approved: boolean;
  approvalStatus: 'approved' | 'pending_review' | 'rejected';
  load: CollectionRecordRow | null;
}

export class MarginService {
  /**
   * Calculates net margin in EUR and margin percentage.
   * Margin % = ((Revenue - Cost) / Revenue) * 100
   * Clamped to 0% if revenue is <= 0.
   */
  calculateMargin(revenueEur: number, costEur: number): MarginCalculationResult {
    if (revenueEur <= 0) {
      return { netMarginEur: 0, marginPct: 0 };
    }
    const netMarginEur = Math.round((revenueEur - costEur) * 100) / 100;
    const marginPct = Math.round(((netMarginEur / revenueEur) * 100.0) * 100) / 100;
    return { netMarginEur, marginPct };
  }

  /**
   * Evaluates a load's margin against a configurable threshold (default 15.0%).
   * Automatically sets approval_status to 'approved' if margin >= threshold.
   * Routes to 'pending_review' (manual queue) if margin < threshold.
   */
  async evaluateLoadMargin(
    companyId: string,
    loadId: string,
    customThreshold?: number
  ): Promise<MarginEvaluationResult> {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const props = (load.props as Record<string, any>) || {};

    // Extract revenue and carrier cost from load properties
    const revenueEur = Number(
      props.agreed_rate ?? props.revenue_eur ?? props.total_freight_amount ?? props.billing_rate ?? 0
    );
    const costEur = Number(
      props.target_rate ?? props.carrier_rate ?? props.carrier_cost_eur ?? props.cost_eur ?? 0
    );

    const threshold = customThreshold !== undefined && customThreshold !== null ? customThreshold : 15.0;
    const { netMarginEur, marginPct } = this.calculateMargin(revenueEur, costEur);

    const approved = marginPct >= threshold;
    const approvalStatus: 'approved' | 'pending_review' = approved ? 'approved' : 'pending_review';
    const approvalReason = approved ? 'MEETS_MARGIN_THRESHOLD' : 'LOW_MARGIN';

    // Update load collection record
    const updatedLoad = await recordsRepository.updateRecord(loadId, companyId, {
      props: {
        ...props,
        approval_status: approvalStatus,
        approval_reason: approvalReason,
        margin_pct: marginPct,
      },
    });

    // Notify review room if manual attention is required
    if (!approved) {
      emitToRoom(`company:${companyId}`, 'tendering:review_required', {
        loadId,
        revenueEur,
        costEur,
        netMarginEur,
        marginPct,
        threshold,
        reason: approvalReason,
      });
    }

    return {
      loadId,
      revenueEur,
      costEur,
      netMarginEur,
      marginPct,
      threshold,
      approved,
      approvalStatus,
      load: updatedLoad,
    };
  }

  /**
   * Allows a dispatcher to manually override and approve a low-margin load.
   */
  async approveLoadMargin(
    companyId: string,
    loadId: string,
    userId: string | null,
    note?: string
  ): Promise<CollectionRecordRow> {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const props = (load.props as Record<string, any>) || {};
    const updated = await recordsRepository.updateRecord(loadId, companyId, {
      props: {
        ...props,
        approval_status: 'approved',
        approval_reason: note || 'MANUAL_DISPATCHER_OVERRIDE',
        approved_by: userId,
        approved_at: new Date().toISOString(),
      },
    });

    if (!updated) {
      throw new AppError(500, `Failed to update load ${loadId} approval`);
    }

    return updated;
  }

  /**
   * Lists loads pending manual dispatcher review, ordered by creation date descending.
   */
  async listReviewQueue(companyId: string): Promise<CollectionRecordRow[]> {
    try {
      const collections = await recordsRepository.listCollections(companyId);
      const loadsCol = collections.find((c) => c.name.toLowerCase() === 'loads');
      if (loadsCol) {
        const records = await recordsRepository.listRecords(loadsCol.id, companyId);
        return records
          .filter((r) => {
            const p = (r.props as Record<string, any>) || {};
            return p.approval_status === 'pending_review';
          })
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      }
    } catch {
      // Fallback to database query if collection list encounters an issue
    }

    const { rows } = await db.query<CollectionRecordRow>(
      `SELECT r.* FROM collection_records r
       JOIN data_collections c ON r.collection_id = c.id
       WHERE c.company_id = $1
         AND lower(c.name) = 'loads'
         AND r.archived_at IS NULL
         AND r.props->>'approval_status' = 'pending_review'
       ORDER BY r.created_at DESC`,
      [companyId]
    );

    return rows;
  }
}

export const marginService = new MarginService();
