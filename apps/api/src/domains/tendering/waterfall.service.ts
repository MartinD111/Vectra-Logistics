import { db } from '../../core/db';
import { withTransaction } from '../../core/db/transaction';
import { AppError } from '../../core/errors/AppError';
import { emitToRoom } from '../../core/realtime/bus';
import { createDurableEventEnvelope, insertDurableEvent } from '../../core/events/outbox';
import type { PoolClient } from 'pg';
import { recordsRepository } from '../records/records.repository';
import type { CollectionRecordRow } from '../records/records.types';
import { carrierRankingService } from './carrier-ranking.service';
import { dispatchPacketService } from './dispatch-packet.service';
import { edi204Service } from '../edi/edi204.service';
import { resolveAndNormalizeWeights } from './tendering.constants';
import { LoadTender, RankingPreset, RankingWeights } from './tendering.types';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import { spotPublishingService } from '../spot-market/spot-publishing.service';
import { assertLoadCredit } from '../fleet/dispatch-credit.service';

export interface StartWaterfallOptions {
  timeoutMinutes?: number;
  equipmentRequired?: string;
  adrRequired?: boolean;
  rankingPreset?: string;
  rankingWeights?: Partial<RankingWeights> | { weightOnTime?: number; weightAcceptance?: number; weightCost?: number };
}

export class WaterfallTenderingService {
  private async lockLoadTenders(client: PoolClient, companyId: string, loadId: string): Promise<{
    load: CollectionRecordRow;
    tenders: LoadTender[];
  }> {
    const load = await recordsRepository.lockRecord(client, loadId, companyId, 'loads');
    if (!load) throw new AppError(404, `Load ${loadId} not found`);

    const { rows: tenders } = await client.query<LoadTender>(
      `SELECT * FROM load_tenders
       WHERE company_id = $1 AND load_id = $2
       ORDER BY rank_order ASC, created_at ASC, id ASC
       FOR UPDATE`,
      [companyId, loadId],
    );
    return { load, tenders };
  }

  private async resolveTenderReference(companyId: string, tenderId: string): Promise<{
    company_id: string;
    load_id: string;
  } | null> {
    const { rows } = await db.query<{ company_id: string; load_id: string }>(
      `SELECT company_id, load_id FROM load_tenders WHERE id = $1 AND company_id = $2`,
      [tenderId, companyId],
    );
    return rows[0] ?? null;
  }

  private async insertTransitionEvent(
    client: PoolClient,
    companyId: string,
    loadId: string,
    eventName: string,
    tenderId: string | null,
    payload: Record<string, unknown> = {},
  ): Promise<void> {
    await insertDurableEvent(client, createDurableEventEnvelope({
      eventName,
      tenantId: companyId,
      objectType: 'load',
      objectId: loadId,
      payloadVersion: 1,
      payload: { load_id: loadId, tender_id: tenderId, ...payload },
    }));
  }

  private async updateLockedLoad(
    client: PoolClient,
    companyId: string,
    load: CollectionRecordRow,
    props: Record<string, unknown>,
  ): Promise<void> {
    const updated = await recordsRepository.updateRecord(load.id, companyId, { props }, client);
    if (!updated) throw new AppError(404, `Load ${load.id} not found`);
  }

  /**
   * Starts or advances the waterfall tendering sequence for a given load.
   * Offers the load sequentially to the highest-ranked eligible carrier that
   * has not yet received an offer.
   * If all carriers are exhausted, routes the load to manual review queue (D-03).
   */
  async startWaterfall(
    companyId: string,
    loadId: string,
    options: StartWaterfallOptions = {}
  ): Promise<{ status: string; tender?: LoadTender; carrier?: any; message?: string }> {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) throw new AppError(404, `Load ${loadId} not found`);

    const props = (load.props as Record<string, any>) || {};
    if (props.approval_status === 'pending_review') {
      throw new AppError(400, `Cannot start waterfall tendering for load ${loadId}: load margin is pending review`);
    }
    if (props.approval_status === 'rejected') {
      throw new AppError(400, `Cannot start waterfall tendering for load ${loadId}: load is rejected`);
    }

    const rankingProfile = options.rankingPreset || options.rankingWeights
      ? resolveAndNormalizeWeights(options.rankingPreset, options.rankingWeights)
      : props.ranking_profile?.preset
        ? resolveAndNormalizeWeights(props.ranking_profile.preset, props.ranking_profile.weights)
        : resolveAndNormalizeWeights('balanced');

    const rankingResult = await carrierRankingService.rankCarriersForLoad(companyId, {
      loadId,
      equipmentRequired: options.equipmentRequired || props.equipment_required || props.equipment_type,
      adrRequired: options.adrRequired !== undefined ? options.adrRequired : props.adr_required,
      rankingPreset: rankingProfile.preset,
      weightOnTime: rankingProfile.weights.weight_on_time,
      weightAcceptance: rankingProfile.weights.weight_acceptance,
      weightCost: rankingProfile.weights.weight_cost,
    });

    const transition = await withTransaction(async (client) => {
      const { load: lockedLoad, tenders } = await this.lockLoadTenders(client, companyId, loadId);
      const currentProps = { ...((lockedLoad.props as Record<string, unknown>) || {}) };
      if (currentProps.approval_status === 'pending_review') {
        throw new AppError(400, `Cannot start waterfall tendering for load ${loadId}: load margin is pending review`);
      }
      if (currentProps.approval_status === 'rejected') {
        throw new AppError(400, `Cannot start waterfall tendering for load ${loadId}: load is rejected`);
      }

      const acceptedTender = tenders.find((tender) => tender.status === 'accepted');
      if (acceptedTender) return { kind: 'accepted' as const, tender: acceptedTender };
      const activeTender = tenders.find((tender) => tender.status === 'offered');
      if (activeTender) return { kind: 'active' as const, tender: activeTender };

      const attemptedCarrierIds = new Set(tenders.map((tender) => tender.carrier_id).filter(Boolean));
      const attemptedCarrierScacs = new Set(tenders.map((tender) => tender.carrier_scac).filter(Boolean));
      const nextCandidate = rankingResult.ranked_carriers.find((candidate) =>
        !candidate.disqualified
        && !attemptedCarrierIds.has(candidate.carrier_id)
        && (!candidate.scac || !attemptedCarrierScacs.has(candidate.scac))
      );

      if (!nextCandidate) {
        await this.updateLockedLoad(client, companyId, lockedLoad, {
          ...currentProps,
          approval_status: 'pending_review',
          approval_reason: 'WATERFALL_EXHAUSTED',
          tender_status: 'manual_review',
          active_tender_id: null,
        });
        await this.insertTransitionEvent(client, companyId, loadId, 'tendering.exhausted', null, {
          reason: 'WATERFALL_EXHAUSTED',
        });
        return { kind: 'exhausted' as const };
      }

      const carrierRec = nextCandidate.carrier_id
        ? await recordsRepository.findRecord(nextCandidate.carrier_id, companyId)
        : null;
      const carrierProps = (carrierRec?.props as Record<string, unknown>) || {};
      const configuredTimeout = Number(carrierProps.tender_timeout_minutes || options.timeoutMinutes || 30);
      const timeoutMinutes = Number.isFinite(configuredTimeout) ? Math.max(1, configuredTimeout) : 30;
      const preferredChannel = String(carrierProps.preferred_channel || 'edi').toLowerCase();
      const carrierEdiEnabled = carrierProps.edi_enabled === undefined || Boolean(carrierProps.edi_enabled);
      const dispatchChannel = Boolean(nextCandidate.scac) && carrierEdiEnabled && preferredChannel !== 'email'
        ? 'edi'
        : 'email';
      const expiresAt = new Date(Date.now() + timeoutMinutes * 60 * 1000);
      const { rows: insertedRows } = await client.query<LoadTender>(
        `INSERT INTO load_tenders (
           company_id, load_id, carrier_id, carrier_scac, rank_order,
           status, offered_at, expires_at, timeout_minutes,
           ranking_score, ranking_sub_scores, ranking_preset, dispatch_channel
         ) VALUES ($1, $2, $3, $4, $5, 'offered', NOW(), $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [companyId, loadId, nextCandidate.carrier_id, nextCandidate.scac || null, tenders.length + 1,
          expiresAt.toISOString(), timeoutMinutes, nextCandidate.composite_score ?? null,
          nextCandidate.sub_scores ? JSON.stringify(nextCandidate.sub_scores) : null,
          rankingProfile.preset, dispatchChannel],
      );
      const newTender = insertedRows[0];
      const nextProps = {
        ...currentProps,
        ...(options.rankingPreset || options.rankingWeights ? { ranking_profile: rankingProfile } : {}),
        tender_status: 'tendered',
        active_tender_id: newTender.id,
        current_tender_rank: newTender.rank_order,
        current_carrier_id: nextCandidate.carrier_id,
        current_carrier_name: nextCandidate.carrier_name,
        current_carrier_scac: nextCandidate.scac,
        current_dispatch_channel: dispatchChannel,
        edi_204_transaction_id: null,
      };
      await this.updateLockedLoad(client, companyId, lockedLoad, nextProps);
      await this.insertTransitionEvent(client, companyId, loadId, 'tendering.offer.created', newTender.id, {
        carrier_id: newTender.carrier_id ?? null,
        carrier_scac: newTender.carrier_scac ?? null,
        rank_order: newTender.rank_order,
        expires_at: newTender.expires_at,
      });
      return {
        kind: 'offered' as const,
        tender: newTender,
        carrier: nextCandidate,
        timeoutMinutes,
        dispatchChannel,
      };
    });

    if (transition.kind === 'active') {
      return { status: 'offered', tender: transition.tender, message: 'An offer is already active for this load' };
    }
    if (transition.kind === 'accepted') {
      return { status: 'accepted', tender: transition.tender, message: 'This load already has an accepted carrier' };
    }
    if (transition.kind === 'exhausted') {
      try {
        const spotResult = await spotPublishingService.handleWaterfallExhaustion(companyId, loadId);
        if (spotResult.eligible && spotResult.status === 'published') {
          return {
            status: 'spot_market',
            message: 'Waterfall exhausted; load published to spot market exchanges.',
            postings: spotResult.postings as any,
          } as any;
        }
        if (spotResult.status === 'blocked_margin') {
          return {
            status: 'margin_violation',
            message: 'Waterfall exhausted but spot auto-publishing was blocked due to unfavorable margin.',
          };
        }
      } catch (spotErr) {
        console.warn(`[WaterfallService] Spot publishing evaluation failed for load ${loadId}:`, spotErr);
      }
      emitToRoom(`company:${companyId}`, 'tendering:exhausted', { loadId, reason: 'WATERFALL_EXHAUSTED' });
      return {
        status: 'exhausted',
        message: 'All eligible candidate carriers have been exhausted. Load routed to manual review queue.',
      };
    }

    const { tender: newTender, carrier: nextCandidate, timeoutMinutes, dispatchChannel } = transition;
    if (dispatchChannel === 'edi' && nextCandidate.scac) {
      try {
        const ediResult = await edi204Service.generateOutbound204(companyId, loadId, {
          carrierScac: nextCandidate.scac,
        });
        if (ediResult?.transaction_id) {
          await db.query(
            `UPDATE load_tenders SET edi_204_transaction_id = $1, updated_at = NOW()
             WHERE id = $2 AND company_id = $3 AND status = 'offered'`,
            [ediResult.transaction_id, newTender.id, companyId],
          );
          newTender.edi_204_transaction_id = ediResult.transaction_id;
        }
      } catch (ediErr) {
        console.warn(`[WaterfallService] Failed to generate Outbound EDI 204 for tender ${newTender.id}:`, ediErr);
        const errMsg = (ediErr as Error).message || 'EDI_204_GENERATION_FAILED';
        await db.query(
          `UPDATE load_tenders SET error_message = $1, updated_at = NOW() WHERE id = $2 AND company_id = $3`,
          [errMsg, newTender.id, companyId],
        );
        newTender.error_message = errMsg;
      }
    } else {
      try {
        await dispatchPacketService.generateAndTransmitPacket(companyId, loadId, nextCandidate.scac || undefined);
      } catch (packetErr) {
        console.warn(`[WaterfallService] Failed to transmit email dispatch packet for tender ${newTender.id}:`, packetErr);
      }
    }

    try {
      const job = await tenderingWorker.scheduleTenderTimeout(
        companyId,
        loadId,
        newTender.id,
        timeoutMinutes * 60 * 1000,
      );
      if (job?.id) {
        await db.query(
          `UPDATE load_tenders SET bullmq_job_id = $1, updated_at = NOW()
           WHERE id = $2 AND company_id = $3 AND status = 'offered'`,
          [job.id, newTender.id, companyId],
        );
        newTender.bullmq_job_id = job.id;
      }
    } catch (err) {
      console.warn(`[WaterfallService] Failed to schedule BullMQ timeout for tender ${newTender.id}:`, err);
    }

    emitToRoom(`company:${companyId}`, 'tendering:offered', {
      loadId,
      tender: newTender,
      carrier: nextCandidate,
    });
    return { status: 'offered', tender: newTender, carrier: nextCandidate };
  }
  /**
   * Handles tender timeout triggered by BullMQ delayed job.
   * Atomically marks the offer as 'expired' and advances to the next carrier (D-04).
   */
  async handleTimeout(
    tenderId: string,
    companyId?: string,
    loadId?: string
  ): Promise<LoadTender | null> {
    const { rows: referenceRows } = await db.query<{ company_id: string; load_id: string }>(
      `SELECT company_id, load_id FROM load_tenders
       WHERE id = $1 AND ($2::uuid IS NULL OR company_id = $2)
         AND ($3::uuid IS NULL OR load_id = $3)`,
      [tenderId, companyId ?? null, loadId ?? null],
    );
    const reference = referenceRows[0];
    if (!reference) return null;

    const expiredTender = await withTransaction(async (client) => {
      const { load, tenders } = await this.lockLoadTenders(client, reference.company_id, reference.load_id);
      const currentTender = tenders.find((tender) => tender.id === tenderId);
      if (!currentTender || currentTender.status !== 'offered' || tenders.some((tender) => tender.status === 'accepted')) return null;

      const { rows } = await client.query<LoadTender>(
        `UPDATE load_tenders SET status = 'expired', responded_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *`,
        [tenderId, reference.company_id],
      );
      if (!rows[0]) return null;
      const props = { ...((load.props as Record<string, unknown>) || {}) };
      await this.updateLockedLoad(client, reference.company_id, load, {
        ...props,
        tender_status: 'expired',
        active_tender_id: null,
      });
      await this.insertTransitionEvent(client, reference.company_id, reference.load_id, 'tendering.offer.expired', tenderId, {
        carrier_id: currentTender.carrier_id ?? null,
        carrier_scac: currentTender.carrier_scac ?? null,
        reason: 'TIMEOUT',
      });
      return rows[0];
    });

    if (!expiredTender) return null;

    if (expiredTender.dispatch_channel === 'edi' && expiredTender.carrier_scac) {
      try {
        await edi204Service.generateOutbound204(reference.company_id, reference.load_id, {
          carrierScac: expiredTender.carrier_scac,
          purposeCode: '01',
        });
      } catch (cancelErr) {
        console.warn(`[WaterfallService] Failed to transmit EDI 204 Cancel for tender ${expiredTender.id}:`, cancelErr);
        await db.query(
          `UPDATE load_tenders SET error_message = $1, updated_at = NOW()
           WHERE id = $2 AND company_id = $3 AND status = 'expired'`,
          [`EDI_204_CANCEL_FAILED: ${(cancelErr as Error).message}`, expiredTender.id, reference.company_id],
        );
      }
    }

    emitToRoom(`company:${reference.company_id}`, 'tendering:expired', {
      tenderId,
      loadId: reference.load_id,
      carrierId: expiredTender.carrier_id,
      carrierScac: expiredTender.carrier_scac,
    });

    try {
      await this.startWaterfall(reference.company_id, reference.load_id);
    } catch (err) {
      console.error(
        `[WaterfallService] Failed to advance waterfall for load ${reference.load_id} after timeout:`,
        err,
      );
    }
    return expiredTender;
  }
  /**
   * Accepts a tender offer. Atomically updates status to 'accepted' (D-04).
   * Prevents race conditions / duplicate bookings by checking status = 'offered'.
   * Cancels timeout job and triggers automated Rate Con & BOL compilation (DISPATCH-01).
   */
  async acceptTender(
    companyId: string,
    tenderId: string,
    options: { ediTransactionId?: string } = {},
  ): Promise<LoadTender> {
    const reference = await this.resolveTenderReference(companyId, tenderId);
    if (!reference) {
      throw new AppError(409, 'Tender is no longer available to accept (it may have expired or already been responded to)');
    }

    const acceptedTender = await withTransaction(async (client) => {
      const { load, tenders } = await this.lockLoadTenders(client, companyId, reference.load_id);
      const currentTender = tenders.find((tender) => tender.id === tenderId);
      const expiresAtMs = currentTender?.expires_at ? new Date(currentTender.expires_at).getTime() : NaN;
      if (
        !currentTender
        || currentTender.status !== 'offered'
        || tenders.some((tender) => tender.status === 'accepted')
        || (Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now())
      ) {
        throw new AppError(
          409,
          'Tender is no longer available to accept (it may have expired or already been responded to)',
        );
      }

      await assertLoadCredit(companyId, load.props as Record<string, unknown>, {
        requireClient: true,
        client,
      });

      const { rows } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET status = 'accepted', responded_at = NOW(),
             edi_990_transaction_id = COALESCE($3, edi_990_transaction_id), updated_at = NOW()
         WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *`,
        [tenderId, companyId, options.ediTransactionId ?? null],
      );
      if (!rows[0]) {
        throw new AppError(409, 'Tender is no longer available to accept (it may have expired or already been responded to)');
      }

      const props = { ...((load.props as Record<string, unknown>) || {}) };
      await this.updateLockedLoad(client, companyId, load, {
        ...props,
        tender_status: 'accepted',
        carrier: currentTender.carrier_id ?? null,
        carrier_id: currentTender.carrier_id ?? null,
        tender_carrier_scac: currentTender.carrier_scac ?? null,
        active_tender_id: null,
        tender_accepted_at: new Date().toISOString(),
      });
      await this.insertTransitionEvent(client, companyId, reference.load_id, 'tendering.offer.accepted', tenderId, {
        carrier_id: currentTender.carrier_id ?? null,
        carrier_scac: currentTender.carrier_scac ?? null,
        edi_transaction_id: options.ediTransactionId ?? null,
      });
      return rows[0];
    });

    await tenderingWorker.cancelTenderTimeout(tenderId);

    try {
      await spotPublishingService.withdrawLoadFromSpot(companyId, acceptedTender.load_id, 'LOAD_ACCEPTED');
    } catch (withdrawErr) {
      console.warn(
        `[WaterfallService] Failed to auto-withdraw spot postings for load ${acceptedTender.load_id}:`,
        withdrawErr,
      );
    }

    try {
      await dispatchPacketService.generateAndTransmitPacket(
        companyId,
        acceptedTender.load_id,
        acceptedTender.carrier_scac || undefined,
      );
    } catch (packetErr) {
      console.warn(
        `[WaterfallService] Failed to auto-dispatch packet on tender acceptance for load ${acceptedTender.load_id}:`,
        packetErr,
      );
    }

    emitToRoom(`company:${companyId}`, 'tendering:accepted', {
      tenderId,
      loadId: acceptedTender.load_id,
      carrierId: acceptedTender.carrier_id,
      carrierScac: acceptedTender.carrier_scac,
    });
    return acceptedTender;
  }

  async rejectTender(
    companyId: string,
    tenderId: string,
    reason?: string,
    options: { ediTransactionId?: string } = {},
  ): Promise<LoadTender> {
    const reference = await this.resolveTenderReference(companyId, tenderId);
    if (!reference) {
      throw new AppError(409, 'Tender is no longer available to reject (it may have expired or already been responded to)');
    }

    const rejectedTender = await withTransaction(async (client) => {
      const { load, tenders } = await this.lockLoadTenders(client, companyId, reference.load_id);
      const currentTender = tenders.find((tender) => tender.id === tenderId);
      if (!currentTender || currentTender.status !== 'offered' || tenders.some((tender) => tender.status === 'accepted')) {
        throw new AppError(
          409,
          'Tender is no longer available to reject (it may have expired or already been responded to)',
        );
      }

      const { rows } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET status = 'rejected', responded_at = NOW(), error_message = $3,
             edi_990_transaction_id = COALESCE($4, edi_990_transaction_id), updated_at = NOW()
         WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *`,
        [tenderId, companyId, reason || null, options.ediTransactionId ?? null],
      );
      if (!rows[0]) {
        throw new AppError(409, 'Tender is no longer available to reject (it may have expired or already been responded to)');
      }

      const props = { ...((load.props as Record<string, unknown>) || {}) };
      await this.updateLockedLoad(client, companyId, load, {
        ...props,
        tender_status: 'declined',
        active_tender_id: null,
      });
      await this.insertTransitionEvent(client, companyId, reference.load_id, 'tendering.offer.rejected', tenderId, {
        carrier_id: currentTender.carrier_id ?? null,
        carrier_scac: currentTender.carrier_scac ?? null,
        reason: reason ?? null,
        edi_transaction_id: options.ediTransactionId ?? null,
      });
      return rows[0];
    });

    await tenderingWorker.cancelTenderTimeout(tenderId);
    emitToRoom(`company:${companyId}`, 'tendering:rejected', {
      tenderId,
      loadId: rejectedTender.load_id,
      carrierId: rejectedTender.carrier_id,
      reason,
    });
    try {
      await this.startWaterfall(companyId, rejectedTender.load_id);
    } catch (err) {
      console.error(
        `[WaterfallService] Failed to advance waterfall for load ${rejectedTender.load_id} after rejection:`,
        err,
      );
    }
    return rejectedTender;
  }

  async counterOfferTender(
    companyId: string,
    tenderId: string,
    remarks: string,
    ediTransactionId?: string,
  ): Promise<LoadTender> {
    const reference = await this.resolveTenderReference(companyId, tenderId);
    if (!reference) throw new AppError(409, 'Tender is no longer available for a counter-offer');

    const counterTender = await withTransaction(async (client) => {
      const { load, tenders } = await this.lockLoadTenders(client, companyId, reference.load_id);
      const currentTender = tenders.find((tender) => tender.id === tenderId);
      if (!currentTender || currentTender.status !== 'offered' || tenders.some((tender) => tender.status === 'accepted')) {
        throw new AppError(409, 'Tender is no longer available for a counter-offer');
      }

      const { rows } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET status = 'counter_offered', error_message = $3,
             edi_990_transaction_id = COALESCE($4, edi_990_transaction_id), updated_at = NOW()
         WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *`,
        [tenderId, companyId, remarks, ediTransactionId ?? null],
      );
      if (!rows[0]) throw new AppError(409, 'Tender is no longer available for a counter-offer');

      const props = { ...((load.props as Record<string, unknown>) || {}) };
      await this.updateLockedLoad(client, companyId, load, {
        ...props,
        tender_status: 'counter_offered',
        approval_status: 'pending_review',
        approval_reason: 'CARRIER_COUNTER_OFFER',
        tender_counter_remarks: remarks,
        active_tender_id: null,
      });
      await this.insertTransitionEvent(client, companyId, reference.load_id, 'tendering.offer.countered', tenderId, {
        carrier_scac: currentTender.carrier_scac ?? null,
        remarks,
        edi_transaction_id: ediTransactionId ?? null,
      });
      return rows[0];
    });

    await tenderingWorker.cancelTenderTimeout(tenderId);
    emitToRoom(`company:${companyId}`, 'tendering:counter_offered', {
      loadId: reference.load_id,
      tenderId,
      carrierScac: counterTender.carrier_scac,
      remarks,
    });
    return counterTender;
  }

  async recordLateEdiDecline(
    companyId: string,
    tenderId: string,
    ediTransactionId: string,
    remarks: string,
  ): Promise<void> {
    const reference = await this.resolveTenderReference(companyId, tenderId);
    if (!reference) return;

    await withTransaction(async (client) => {
      const { load, tenders } = await this.lockLoadTenders(client, companyId, reference.load_id);
      const currentTender = tenders.find((tender) => tender.id === tenderId);
      if (!currentTender) return;
      const { rows } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET edi_990_transaction_id = $3, error_message = $4, updated_at = NOW()
         WHERE id = $1 AND company_id = $2 RETURNING *`,
        [tenderId, companyId, ediTransactionId, `Late EDI 990 decline: ${remarks}`],
      );
      if (!rows[0]) return;
      await this.insertTransitionEvent(client, companyId, reference.load_id, 'tendering.edi990.late_decline_recorded', tenderId, {
        carrier_scac: currentTender.carrier_scac ?? null,
        remarks,
        edi_transaction_id: ediTransactionId,
      });
      void load;
    });
  }
  /**
   * Returns all tender records for a given load, ordered chronologically.
   */
  async listLoadTenders(companyId: string, loadId: string): Promise<LoadTender[]> {
    const { rows } = await db.query<LoadTender>(
      `SELECT * FROM load_tenders
       WHERE company_id = $1 AND load_id = $2
       ORDER BY rank_order ASC, created_at ASC`,
      [companyId, loadId]
    );
    return rows;
  }

  /**
   * Manually force-expires an active tender and cascades to the next ranked carrier (D-03).
   */
  async forceTimeout(
    companyId: string,
    tenderId: string
  ): Promise<{ success: boolean; message: string; expired_tender_id: string }> {
    const reference = await this.resolveTenderReference(companyId, tenderId);
    if (!reference) {
      throw new AppError(409, 'Tender is no longer offered or active (it may have expired or already been responded to)');
    }

    const expiredTender = await withTransaction(async (client) => {
      const { load, tenders } = await this.lockLoadTenders(client, companyId, reference.load_id);
      const currentTender = tenders.find((tender) => tender.id === tenderId);
      if (!currentTender || currentTender.status !== 'offered' || tenders.some((tender) => tender.status === 'accepted')) {
        throw new AppError(
          409,
          'Tender is no longer offered or active (it may have expired or already been responded to)',
        );
      }

      const { rows } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET status = 'expired', responded_at = NOW(),
             error_message = 'FORCE_TIMEOUT_DISPATCHER_OVERRIDE', updated_at = NOW()
         WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *`,
        [tenderId, companyId],
      );
      if (!rows[0]) {
        throw new AppError(409, 'Tender is no longer offered or active (it may have expired or already been responded to)');
      }

      const props = { ...((load.props as Record<string, unknown>) || {}) };
      await this.updateLockedLoad(client, companyId, load, {
        ...props,
        tender_status: 'expired',
        active_tender_id: null,
      });
      await this.insertTransitionEvent(client, companyId, reference.load_id, 'tendering.offer.expired', tenderId, {
        carrier_id: currentTender.carrier_id ?? null,
        carrier_scac: currentTender.carrier_scac ?? null,
        reason: 'FORCE_TIMEOUT_DISPATCHER_OVERRIDE',
      });
      return rows[0];
    });

    await tenderingWorker.cancelTenderTimeout(tenderId);
    if (expiredTender.dispatch_channel === 'edi' && expiredTender.carrier_scac) {
      try {
        await edi204Service.generateOutbound204(companyId, expiredTender.load_id, {
          carrierScac: expiredTender.carrier_scac,
          purposeCode: '01',
        });
      } catch (cancelErr) {
        console.warn(`[WaterfallService] Failed to transmit EDI 204 Cancel for tender ${expiredTender.id}:`, cancelErr);
        await db.query(
          `UPDATE load_tenders SET error_message = $1, updated_at = NOW()
           WHERE id = $2 AND company_id = $3 AND status = 'expired'`,
          [`EDI_204_CANCEL_FAILED: ${(cancelErr as Error).message}`, expiredTender.id, companyId],
        );
      }
    }

    emitToRoom(`company:${companyId}`, 'tendering:expired', {
      tenderId,
      loadId: expiredTender.load_id,
      carrierId: expiredTender.carrier_id,
      carrierScac: expiredTender.carrier_scac,
      forced: true,
    });

    try {
      await this.startWaterfall(companyId, expiredTender.load_id);
    } catch (err) {
      console.error(
        `[WaterfallService] Failed to advance waterfall for load ${expiredTender.load_id} after force timeout:`,
        err,
      );
    }

    return {
      success: true,
      message: 'Tender force-expired and cascaded to next carrier',
      expired_tender_id: expiredTender.id,
    };
  }
  /**
   * Manually withdraws an active tender and routes the load to manual review (D-03).
   */
  async withdrawTender(
    companyId: string,
    loadId: string,
    options: { reason?: string } = {}
  ): Promise<{ success: boolean; load_id: string; tender_status: string }> {
    const reason = options.reason || 'MANUAL_DISPATCHER_WITHDRAWAL';
    const transition = await withTransaction(async (client) => {
      const { load, tenders } = await this.lockLoadTenders(client, companyId, loadId);
      const activeTenders = tenders.filter((tender) => tender.status === 'offered');
      const cancelledTenders: LoadTender[] = [];
      for (const activeTender of activeTenders) {
        const { rows } = await client.query<LoadTender>(
          `UPDATE load_tenders
           SET status = 'cancelled', responded_at = NOW(), error_message = $3, updated_at = NOW()
           WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *`,
          [activeTender.id, companyId, reason],
        );
        if (rows[0]) cancelledTenders.push(rows[0]);
      }

      const props = { ...((load.props as Record<string, unknown>) || {}) };
      await this.updateLockedLoad(client, companyId, load, {
        ...props,
        tender_status: 'withdrawn',
        approval_status: 'manual_review',
        approval_reason: reason,
        withdrawn_at: new Date().toISOString(),
        active_tender_id: null,
      });
      await this.insertTransitionEvent(client, companyId, loadId, 'tendering.withdrawn', null, {
        reason,
        cancelled_tender_ids: cancelledTenders.map((tender) => tender.id),
      });
      return cancelledTenders;
    });

    for (const tender of transition) {
      await tenderingWorker.cancelTenderTimeout(tender.id);
      if (tender.dispatch_channel === 'edi' && tender.carrier_scac) {
        try {
          await edi204Service.generateOutbound204(companyId, loadId, {
            carrierScac: tender.carrier_scac,
            purposeCode: '01',
          });
        } catch (cancelErr) {
          console.warn(`[WaterfallService] Failed to transmit EDI 204 Cancel for tender ${tender.id}:`, cancelErr);
          await db.query(
            `UPDATE load_tenders SET error_message = $1, updated_at = NOW()
             WHERE id = $2 AND company_id = $3 AND status = 'cancelled'`,
            [`EDI_204_CANCEL_FAILED: ${(cancelErr as Error).message}`, tender.id, companyId],
          );
        }
      }
    }

    try {
      await spotPublishingService.withdrawLoadFromSpot(companyId, loadId, reason);
    } catch (withdrawErr) {
      console.warn(`[WaterfallService] Failed to withdraw spot postings for load ${loadId}:`, withdrawErr);
    }

    emitToRoom(`company:${companyId}`, 'tendering:withdrawn', { loadId, reason });
    return { success: true, load_id: loadId, tender_status: 'withdrawn' };
  }
  /**
   * Extends the timeout window for an active tender offer by N minutes (D-03).
   */
  async extendTimeout(
    companyId: string,
    tenderId: string,
    options: { extensionMinutes: number }
  ): Promise<LoadTender> {
    const minutes = Math.max(1, Math.min(240, Number(options.extensionMinutes) || 15));
    const reference = await this.resolveTenderReference(companyId, tenderId);
    if (!reference) throw new AppError(409, 'Tender is not active or has already transitioned');

    const extendedTender = await withTransaction(async (client) => {
      const { tenders } = await this.lockLoadTenders(client, companyId, reference.load_id);
      const currentTender = tenders.find((tender) => tender.id === tenderId);
      if (!currentTender || currentTender.status !== 'offered') {
        throw new AppError(409, 'Tender is not active or has already transitioned');
      }

      const newExpiresAt = new Date(new Date(currentTender.expires_at).getTime() + minutes * 60 * 1000);
      const newTimeoutMinutes = currentTender.timeout_minutes + minutes;
      const { rows } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET expires_at = $1, timeout_minutes = $2, updated_at = NOW()
         WHERE id = $3 AND company_id = $4 AND status = 'offered' RETURNING *`,
        [newExpiresAt.toISOString(), newTimeoutMinutes, tenderId, companyId],
      );
      if (!rows[0]) throw new AppError(409, 'Failed to extend tender timeout');

      await this.insertTransitionEvent(client, companyId, reference.load_id, 'tendering.offer.extended', tenderId, {
        expires_at: newExpiresAt.toISOString(),
        extension_minutes: minutes,
      });
      return rows[0];
    });

    await tenderingWorker.cancelTenderTimeout(tenderId);
    const remainingMs = Math.max(0, new Date(extendedTender.expires_at).getTime() - Date.now());
    await tenderingWorker.scheduleTenderTimeout(companyId, extendedTender.load_id, tenderId, remainingMs);
    emitToRoom(`company:${companyId}`, 'tendering:extended', {
      tenderId,
      loadId: extendedTender.load_id,
      newExpiresAt: extendedTender.expires_at,
      extensionMinutes: minutes,
    });
    return extendedTender;
  }
  /**
   * Retrieves aggregated Control Tower Funnel stages and summary KPIs (MONITOR-01, D-02).
   */
  async getControlTowerFunnel(companyId: string): Promise<{
    stages: {
      pending_review: any[];
      queued: any[];
      active: any[];
      booked: any[];
      exhausted: any[];
    };
    metrics: {
      active_tenders_count: number;
      pending_margin_review_count: number;
      auto_tender_win_rate: number;
      avg_acceptance_minutes: number;
    };
  }> {
    // 1. Fetch loads for company
    let loads: any[] = [];
    try {
      const collections = await recordsRepository.listCollections(companyId);
      const loadsCol = collections.find((c) => c.name.toLowerCase() === 'loads');
      if (loadsCol) {
        loads = await recordsRepository.listRecords(loadsCol.id, companyId);
      }
    } catch {
      // Fallback direct DB query if collection list encounters issues
    }

    if (loads.length === 0) {
      const { rows } = await db.query(
        `SELECT r.* FROM collection_records r
         JOIN data_collections c ON r.collection_id = c.id
         WHERE c.company_id = $1
           AND lower(c.name) = 'loads'
           AND r.company_id = $1 AND c.archived_at IS NULL
         ORDER BY r.created_at DESC`,
        [companyId]
      );
      loads = rows;
    }

    // 2. Fetch all tenders for company
    const { rows: tenders } = await db.query<LoadTender>(
      `SELECT * FROM load_tenders
       WHERE company_id = $1
       ORDER BY rank_order ASC, created_at DESC`,
      [companyId]
    );

    // 3. Fetch active spot market postings for company
    const { rows: spotPostings } = await db.query(
      `SELECT load_id FROM spot_market_postings
       WHERE company_id = $1 AND status = 'published'`,
      [companyId]
    );
    const activeSpotLoads = new Set(spotPostings.map((p) => p.load_id));

    const tendersByLoadId = new Map<string, LoadTender[]>();
    for (const tender of tenders) {
      const list = tendersByLoadId.get(tender.load_id) || [];
      list.push(tender);
      tendersByLoadId.set(tender.load_id, list);
    }

    const stages = {
      pending_review: [] as any[],
      queued: [] as any[],
      active: [] as any[],
      spot_market: [] as any[],
      booked: [] as any[],
      exhausted: [] as any[],
    };

    for (const load of loads) {
      const p = (load.props as Record<string, any>) || {};
      const loadTenders = tendersByLoadId.get(load.id) || [];
      const activeTender = loadTenders.find((t) => t.status === 'offered');

      const formatItem = (tender?: LoadTender) => {
        let remainingSeconds = 0;
        if (tender?.expires_at) {
          remainingSeconds = Math.max(
            0,
            Math.floor((new Date(tender.expires_at).getTime() - Date.now()) / 1000)
          );
        }
        return {
          id: load.id,
          load_number: p.load_number || load.id.slice(0, 8).toUpperCase(),
          origin: p.origin || p.pickup_city || 'Origin',
          destination: p.destination || p.delivery_city || 'Destination',
          cargo_weight: p.cargo_weight || p.weight || 0,
          target_rate: p.target_rate || p.target_rate_eur || 0,
          agreed_rate: p.agreed_rate || p.agreed_rate_eur || 0,
          margin_percent: p.margin_percent ?? p.margin_pct ?? 0,
          approval_status: p.approval_status || 'approved',
          approval_reason: p.approval_reason || null,
          tender_status: p.tender_status || 'unoffered',
          active_tender: tender
            ? {
                id: tender.id,
                carrier_id: tender.carrier_id,
                carrier_name: p.carrier_name || tender.carrier_scac || 'Carrier',
                carrier_scac: tender.carrier_scac,
                rank_order: tender.rank_order,
                timeout_minutes: tender.timeout_minutes,
                expires_at: tender.expires_at,
                remaining_seconds: remainingSeconds,
              }
            : undefined,
          tender_history_count: loadTenders.length,
          created_at: load.created_at,
        };
      };

      if (p.approval_status === 'pending_review') {
        stages.pending_review.push(formatItem());
      } else if (p.tender_status === 'accepted') {
        stages.booked.push(formatItem(loadTenders.find((t) => t.status === 'accepted')));
      } else if (p.tender_status === 'spot_market' || activeSpotLoads.has(load.id)) {
        stages.spot_market.push(formatItem());
      } else if (
        p.tender_status === 'manual_review' ||
        p.tender_status === 'withdrawn' ||
        p.approval_reason === 'WATERFALL_EXHAUSTED'
      ) {
        stages.exhausted.push(formatItem());
      } else if (activeTender) {
        stages.active.push(formatItem(activeTender));
      } else if (
        p.approval_status === 'approved' &&
        (!p.tender_status || p.tender_status === 'unoffered' || p.tender_status === 'queued')
      ) {
        stages.queued.push(formatItem());
      }
    }

    // Sort stages: active by expiration ascending (soonest first); others by creation descending
    stages.active.sort(
      (a, b) =>
        (a.active_tender?.remaining_seconds ?? 0) - (b.active_tender?.remaining_seconds ?? 0)
    );
    stages.pending_review.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    stages.queued.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    stages.spot_market.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    stages.booked.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    stages.exhausted.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    // Compute Metrics
    const acceptedTenders = tenders.filter((t) => t.status === 'accepted' && t.responded_at);
    let totalAcceptanceMinutes = 0;
    for (const t of acceptedTenders) {
      const offered = new Date(t.offered_at).getTime();
      const responded = new Date(t.responded_at!).getTime();
      totalAcceptanceMinutes += Math.max(0, (responded - offered) / 60000);
    }
    const avgAcceptanceMinutes =
      acceptedTenders.length > 0
        ? Math.round((totalAcceptanceMinutes / acceptedTenders.length) * 10) / 10
        : 0;

    const totalDecided = stages.booked.length + stages.exhausted.length;
    const winRate =
      totalDecided > 0 ? Math.round((stages.booked.length / totalDecided) * 100) : 0;

    return {
      stages,
      metrics: {
        active_tenders_count: stages.active.length,
        pending_margin_review_count: stages.pending_review.length,
        auto_tender_win_rate: winRate,
        avg_acceptance_minutes: avgAcceptanceMinutes,
      },
    };
  }
}

export const waterfallTenderingService = new WaterfallTenderingService();
