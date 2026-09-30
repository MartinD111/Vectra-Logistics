import { db } from '../../core/db';
import { withTransaction } from '../../core/db/transaction';
import { AppError } from '../../core/errors/AppError';
import { emitToRoom } from '../../core/realtime/bus';
import { recordsRepository } from '../records/records.repository';
import { carrierRankingService } from './carrier-ranking.service';
import { dispatchPacketService } from './dispatch-packet.service';
import { edi204Service } from '../edi/edi204.service';
import { resolveAndNormalizeWeights } from './tendering.constants';
import { LoadTender, RankingPreset, RankingWeights } from './tendering.types';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import { spotPublishingService } from '../spot-market/spot-publishing.service';

export interface StartWaterfallOptions {
  timeoutMinutes?: number;
  equipmentRequired?: string;
  adrRequired?: boolean;
  rankingPreset?: string;
  rankingWeights?: Partial<RankingWeights> | { weightOnTime?: number; weightAcceptance?: number; weightCost?: number };
}

export class WaterfallTenderingService {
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
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const props = (load.props as Record<string, any>) || {};

    // Check if margin is pending review (unless explicit override)
    if (props.approval_status === 'pending_review') {
      throw new AppError(
        400,
        `Cannot start waterfall tendering for load ${loadId}: load margin is pending review`
      );
    }
    if (props.approval_status === 'rejected') {
      throw new AppError(
        400,
        `Cannot start waterfall tendering for load ${loadId}: load is rejected`
      );
    }

    // Query existing tenders for this load
    const { rows: existingTenders } = await db.query<LoadTender>(
      `SELECT * FROM load_tenders
       WHERE company_id = $1 AND load_id = $2
       ORDER BY rank_order ASC`,
      [companyId, loadId]
    );

    // If there is already an active tender in 'offered' state, return it (prevent duplicate offers)
    const activeTender = existingTenders.find((t) => t.status === 'offered');
    if (activeTender) {
      return {
        status: 'offered',
        tender: activeTender,
        message: 'An offer is already active for this load',
      };
    }

    // Determine attempted carriers to exclude from re-offering
    const attemptedCarrierIds = new Set(
      existingTenders
        .map((t) => t.carrier_id)
        .filter((cid): cid is string => Boolean(cid))
    );
    const attemptedCarrierScacs = new Set(
      existingTenders
        .map((t) => t.carrier_scac)
        .filter((scac): scac is string => Boolean(scac))
    );

    // Resolve ranking preset and weights (D-01, D-02, D-03)
    let rankingProfile: { preset: RankingPreset; weights: RankingWeights };
    if (options.rankingPreset || options.rankingWeights) {
      rankingProfile = resolveAndNormalizeWeights(options.rankingPreset, options.rankingWeights);
      props.ranking_profile = rankingProfile;
      await recordsRepository.updateRecord(loadId, companyId, {
        props: {
          ...props,
          ranking_profile: rankingProfile,
        },
      });
    } else if (props.ranking_profile?.preset) {
      rankingProfile = resolveAndNormalizeWeights(
        props.ranking_profile.preset,
        props.ranking_profile.weights
      );
    } else {
      rankingProfile = resolveAndNormalizeWeights('balanced');
    }

    // Rank available carriers for this load corridor and equipment
    const rankingResult = await carrierRankingService.rankCarriersForLoad(companyId, {
      loadId,
      equipmentRequired: options.equipmentRequired || props.equipment_required || props.equipment_type,
      adrRequired: options.adrRequired !== undefined ? options.adrRequired : props.adr_required,
      rankingPreset: rankingProfile.preset,
      weightOnTime: rankingProfile.weights.weight_on_time,
      weightAcceptance: rankingProfile.weights.weight_acceptance,
      weightCost: rankingProfile.weights.weight_cost,
    });

    // Find the highest ranked carrier not yet attempted and not disqualified
    const eligibleCarriers = rankingResult.ranked_carriers.filter(
      (c) =>
        !c.disqualified &&
        !attemptedCarrierIds.has(c.carrier_id) &&
        (!c.scac || !attemptedCarrierScacs.has(c.scac))
    );

    // If no eligible carriers remain, check if spot market auto-publishing is eligible and enabled (D-01)
    if (eligibleCarriers.length === 0) {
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
          } as any;
        }
      } catch (spotErr) {
        console.warn(`[WaterfallService] Spot publishing evaluation failed for load ${loadId}:`, spotErr);
      }

      // Fallback to dispatcher manual review queue if unconfigured, disabled, or opted out (D-01 / Phase 81 D-03)
      await recordsRepository.updateRecord(loadId, companyId, {
        props: {
          ...props,
          approval_status: 'pending_review',
          approval_reason: 'WATERFALL_EXHAUSTED',
          tender_status: 'manual_review',
        },
      });

      emitToRoom(`company:${companyId}`, 'tendering:exhausted', {
        loadId,
        reason: 'WATERFALL_EXHAUSTED',
      });

      return {
        status: 'exhausted',
        message: 'All eligible candidate carriers have been exhausted. Load routed to manual review queue.',
      };
    }

    const nextCandidate = eligibleCarriers[0];
    const nextRank = existingTenders.length + 1;

    // Resolve timeout window and channel preference (D-02, D-05, D-08)
    let timeoutMinutes = options.timeoutMinutes || 30;
    let preferredChannel = 'edi';
    let carrierEdiEnabled = true;

    if (nextCandidate.carrier_id) {
      const carrierRec = await recordsRepository.findRecord(nextCandidate.carrier_id, companyId);
      const cProps = (carrierRec?.props as Record<string, any>) || {};
      if (cProps.tender_timeout_minutes) {
        timeoutMinutes = Number(cProps.tender_timeout_minutes);
      }
      if (cProps.preferred_channel) {
        preferredChannel = String(cProps.preferred_channel).toLowerCase();
      }
      if (cProps.edi_enabled !== undefined) {
        carrierEdiEnabled = Boolean(cProps.edi_enabled);
      }
    }

    const isEdiCapable = Boolean(nextCandidate.scac) && carrierEdiEnabled && preferredChannel !== 'email';
    const dispatchChannel = isEdiCapable ? 'edi' : 'email';

    const expiresAt = new Date(Date.now() + timeoutMinutes * 60 * 1000);

    // Insert new tender record with status = 'offered' and ranking audit columns (D-07)
    const { rows: insertedRows } = await db.query<LoadTender>(
      `INSERT INTO load_tenders (
         company_id, load_id, carrier_id, carrier_scac, rank_order,
         status, offered_at, expires_at, timeout_minutes,
         ranking_score, ranking_sub_scores, ranking_preset, dispatch_channel
       ) VALUES ($1, $2, $3, $4, $5, 'offered', NOW(), $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        companyId,
        loadId,
        nextCandidate.carrier_id,
        nextCandidate.scac || null,
        nextRank,
        expiresAt.toISOString(),
        timeoutMinutes,
        nextCandidate.composite_score ?? null,
        nextCandidate.sub_scores ? JSON.stringify(nextCandidate.sub_scores) : null,
        rankingProfile.preset,
        dispatchChannel,
      ]
    );

    const newTender = insertedRows[0];

    // Synchronous Outbound EDI 204 or Email Dispatch (D-04, D-05, D-06)
    if (dispatchChannel === 'edi' && nextCandidate.scac) {
      try {
        const ediResult = await edi204Service.generateOutbound204(companyId, loadId, {
          carrierScac: nextCandidate.scac,
        });
        if (ediResult?.transaction_id) {
          await db.query(
            `UPDATE load_tenders SET edi_204_transaction_id = $1, updated_at = NOW() WHERE id = $2`,
            [ediResult.transaction_id, newTender.id]
          );
          newTender.edi_204_transaction_id = ediResult.transaction_id;
        }
      } catch (ediErr) {
        console.warn(`[WaterfallService] Failed to generate Outbound EDI 204 for tender ${newTender.id}:`, ediErr);
        const errMsg = (ediErr as Error).message || 'EDI_204_GENERATION_FAILED';
        await db.query(
          `UPDATE load_tenders SET error_message = $1, updated_at = NOW() WHERE id = $2`,
          [errMsg, newTender.id]
        );
        newTender.error_message = errMsg;
      }
    } else if (dispatchChannel === 'email') {
      try {
        await dispatchPacketService.generateAndTransmitPacket(
          companyId,
          loadId,
          nextCandidate.scac || undefined
        );
      } catch (packetErr) {
        console.warn(`[WaterfallService] Failed to transmit email dispatch packet for tender ${newTender.id}:`, packetErr);
      }
    }

    // Enqueue delayed BullMQ timeout job
    try {
      const job = await tenderingWorker.scheduleTenderTimeout(
        companyId,
        loadId,
        newTender.id,
        timeoutMinutes * 60 * 1000
      );
      if (job?.id) {
        await db.query(`UPDATE load_tenders SET bullmq_job_id = $1 WHERE id = $2`, [
          job.id,
          newTender.id,
        ]);
        newTender.bullmq_job_id = job.id;
      }
    } catch (err) {
      console.warn(`[WaterfallService] Failed to schedule BullMQ timeout for tender ${newTender.id}:`, err);
    }

    // Update Load collection record with current active tender
    await recordsRepository.updateRecord(loadId, companyId, {
      props: {
        ...props,
        tender_status: 'tendered',
        active_tender_id: newTender.id,
        current_tender_rank: nextRank,
        current_carrier_id: nextCandidate.carrier_id,
        current_carrier_name: nextCandidate.carrier_name,
        current_carrier_scac: nextCandidate.scac,
        current_dispatch_channel: dispatchChannel,
        edi_204_transaction_id: newTender.edi_204_transaction_id || null,
      },
    });

    emitToRoom(`company:${companyId}`, 'tendering:offered', {
      loadId,
      tender: newTender,
      carrier: nextCandidate,
    });

    return {
      status: 'offered',
      tender: newTender,
      carrier: nextCandidate,
    };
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
    const expiredTender = await withTransaction(async (client) => {
      const { rows } = await client.query<LoadTender>(
        `SELECT * FROM load_tenders WHERE id = $1 FOR UPDATE`,
        [tenderId]
      );
      if (rows.length === 0 || rows[0].status !== 'offered') {
        return null;
      }
      const { rows: updated } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET status = 'expired', updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [tenderId]
      );
      return updated[0];
    });

    if (!expiredTender) {
      // Tender was already accepted, rejected, or cancelled
      return null;
    }
    const resolvedCompanyId = companyId || expiredTender.company_id;
    const resolvedLoadId = loadId || expiredTender.load_id;

    if (expiredTender.dispatch_channel === 'edi' && expiredTender.carrier_scac) {
      try {
        await edi204Service.generateOutbound204(resolvedCompanyId, resolvedLoadId, {
          carrierScac: expiredTender.carrier_scac,
          purposeCode: '01',
        });
      } catch (cancelErr) {
        console.warn(`[WaterfallService] Failed to transmit EDI 204 Cancel for tender ${expiredTender.id}:`, cancelErr);
        await db.query(
          `UPDATE load_tenders SET error_message = $1 WHERE id = $2`,
          [`EDI_204_CANCEL_FAILED: ${(cancelErr as Error).message}`, expiredTender.id]
        );
      }
    }

    emitToRoom(`company:${resolvedCompanyId}`, 'tendering:expired', {
      tenderId,
      loadId: resolvedLoadId,
      carrierId: expiredTender.carrier_id,
      carrierScac: expiredTender.carrier_scac,
    });

    // Advance waterfall tendering to next carrier
    try {
      await this.startWaterfall(resolvedCompanyId, resolvedLoadId);
    } catch (err) {
      console.error(
        `[WaterfallService] Failed to advance waterfall for load ${resolvedLoadId} after timeout:`,
        err
      );
    }

    return expiredTender;
  }

  /**
   * Accepts a tender offer. Atomically updates status to 'accepted' (D-04).
   * Prevents race conditions / duplicate bookings by checking status = 'offered'.
   * Cancels timeout job and triggers automated Rate Con & BOL compilation (DISPATCH-01).
   */
  async acceptTender(companyId: string, tenderId: string): Promise<LoadTender> {
    const acceptedTender = await withTransaction(async (client) => {
      const { rows } = await client.query<LoadTender>(
        `SELECT * FROM load_tenders WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [tenderId, companyId]
      );
      if (rows.length === 0 || rows[0].status !== 'offered') {
        throw new AppError(
          409,
          'Tender is no longer available to accept (it may have expired or already been responded to)'
        );
      }
      const { rows: updated } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET status = 'accepted', responded_at = NOW(), updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [tenderId]
      );
      return updated[0];
    });

    // Cancel delayed BullMQ timeout job if scheduled
    await tenderingWorker.cancelTenderTimeout(tenderId);

    // Update Load collection record
    const load = await recordsRepository.findRecord(acceptedTender.load_id, companyId);
    if (load) {
      const props = (load.props as Record<string, any>) || {};
      await recordsRepository.updateRecord(acceptedTender.load_id, companyId, {
        props: {
          ...props,
          tender_status: 'accepted',
          carrier: acceptedTender.carrier_id,
          carrier_id: acceptedTender.carrier_id,
          tender_carrier_scac: acceptedTender.carrier_scac,
          active_tender_id: null,
          tender_accepted_at: new Date().toISOString(),
        },
      });

      // Automated withdrawal of active spot market postings upon tender acceptance (D-07)
      try {
        await spotPublishingService.withdrawLoadFromSpot(
          companyId,
          acceptedTender.load_id,
          'LOAD_ACCEPTED'
        );
      } catch (withdrawErr) {
        console.warn(
          `[WaterfallService] Failed to auto-withdraw spot postings for load ${acceptedTender.load_id}:`,
          withdrawErr
        );
      }
    }

    // Auto-transmit dispatch packet (Rate Con + BOL) via Microsoft Graph API / EDI (Phase 80 / DISPATCH-01)
    try {
      await dispatchPacketService.generateAndTransmitPacket(
        companyId,
        acceptedTender.load_id,
        acceptedTender.carrier_scac || undefined
      );
    } catch (packetErr) {
      console.warn(
        `[WaterfallService] Failed to auto-dispatch packet on tender acceptance for load ${acceptedTender.load_id}:`,
        packetErr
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

  /**
   * Rejects a tender offer. Atomically updates status to 'rejected' (D-04)
   * and immediately advances to the next carrier in the waterfall.
   */
  async rejectTender(
    companyId: string,
    tenderId: string,
    reason?: string
  ): Promise<LoadTender> {
    const rejectedTender = await withTransaction(async (client) => {
      const { rows } = await client.query<LoadTender>(
        `SELECT * FROM load_tenders WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [tenderId, companyId]
      );
      if (rows.length === 0 || rows[0].status !== 'offered') {
        throw new AppError(
          409,
          'Tender is no longer available to reject (it may have expired or already been responded to)'
        );
      }
      const { rows: updated } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET status = 'rejected', responded_at = NOW(), error_message = $2, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [tenderId, reason || null]
      );
      return updated[0];
    });

    // Cancel delayed BullMQ timeout job
    await tenderingWorker.cancelTenderTimeout(tenderId);

    emitToRoom(`company:${companyId}`, 'tendering:rejected', {
      tenderId,
      loadId: rejectedTender.load_id,
      carrierId: rejectedTender.carrier_id,
      reason,
    });

    // Immediately advance waterfall to next carrier
    try {
      await this.startWaterfall(companyId, rejectedTender.load_id);
    } catch (err) {
      console.error(
        `[WaterfallService] Failed to advance waterfall for load ${rejectedTender.load_id} after rejection:`,
        err
      );
    }

    return rejectedTender;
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
    const expiredTender = await withTransaction(async (client) => {
      const { rows } = await client.query<LoadTender>(
        `SELECT * FROM load_tenders WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [tenderId, companyId]
      );
      if (rows.length === 0 || rows[0].status !== 'offered') {
        throw new AppError(
          409,
          'Tender is no longer offered or active (it may have expired or already been responded to)'
        );
      }
      const { rows: updated } = await client.query<LoadTender>(
        `UPDATE load_tenders
         SET status = 'expired', responded_at = NOW(), error_message = 'FORCE_TIMEOUT_DISPATCHER_OVERRIDE', updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [tenderId]
      );
      return updated[0];
    });

    // Cancel delayed BullMQ job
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
          `UPDATE load_tenders SET error_message = $1 WHERE id = $2`,
          [`EDI_204_CANCEL_FAILED: ${(cancelErr as Error).message}`, expiredTender.id]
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

    // Cascade to next carrier via waterfall
    try {
      await this.startWaterfall(companyId, expiredTender.load_id);
    } catch (err) {
      console.error(
        `[WaterfallService] Failed to advance waterfall for load ${expiredTender.load_id} after force timeout:`,
        err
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
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    // Cancel any active offer in load_tenders
    const { rows } = await db.query<LoadTender>(
      `UPDATE load_tenders
       SET status = 'cancelled', responded_at = NOW(), error_message = $3, updated_at = NOW()
       WHERE load_id = $1 AND company_id = $2 AND status = 'offered'
       RETURNING *`,
      [loadId, companyId, options.reason || 'MANUAL_DISPATCHER_WITHDRAWAL']
    );

    if (rows.length > 0) {
      const activeTender = rows[0];
      await tenderingWorker.cancelTenderTimeout(activeTender.id);

      if (activeTender.dispatch_channel === 'edi' && activeTender.carrier_scac) {
        try {
          await edi204Service.generateOutbound204(companyId, loadId, {
            carrierScac: activeTender.carrier_scac,
            purposeCode: '01',
          });
        } catch (cancelErr) {
          console.warn(`[WaterfallService] Failed to transmit EDI 204 Cancel for tender ${activeTender.id}:`, cancelErr);
          await db.query(
            `UPDATE load_tenders SET error_message = $1 WHERE id = $2`,
            [`EDI_204_CANCEL_FAILED: ${(cancelErr as Error).message}`, activeTender.id]
          );
        }
      }
    }

    // Automated withdrawal of active spot market postings upon tender withdrawal (D-07)
    try {
      await spotPublishingService.withdrawLoadFromSpot(
        companyId,
        loadId,
        options.reason || 'MANUAL_DISPATCHER_WITHDRAWAL'
      );
    } catch (withdrawErr) {
      console.warn(
        `[WaterfallService] Failed to withdraw spot postings for load ${loadId}:`,
        withdrawErr
      );
    }

    const props = (load.props as Record<string, any>) || {};
    props.tender_status = 'withdrawn';
    props.approval_status = 'manual_review';
    props.approval_reason = options.reason || 'MANUAL_DISPATCHER_WITHDRAWAL';
    props.withdrawn_at = new Date().toISOString();

    await recordsRepository.updateRecord(loadId, companyId, { props });

    emitToRoom(`company:${companyId}`, 'tendering:withdrawn', {
      loadId,
      reason: options.reason,
    });

    return {
      success: true,
      load_id: loadId,
      tender_status: 'withdrawn',
    };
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

    const { rows: existingRows } = await db.query<LoadTender>(
      `SELECT * FROM load_tenders WHERE id = $1 AND company_id = $2 AND status = 'offered'`,
      [tenderId, companyId]
    );

    if (existingRows.length === 0) {
      throw new AppError(
        409,
        'Tender is not active or has already transitioned'
      );
    }

    const currentTender = existingRows[0];
    const newExpiresAt = new Date(
      new Date(currentTender.expires_at).getTime() + minutes * 60 * 1000
    );
    const newTimeoutMinutes = currentTender.timeout_minutes + minutes;

    const { rows: updatedRows } = await db.query<LoadTender>(
      `UPDATE load_tenders
       SET expires_at = $1, timeout_minutes = $2, updated_at = NOW()
       WHERE id = $3 AND company_id = $4 AND status = 'offered'
       RETURNING *`,
      [newExpiresAt.toISOString(), newTimeoutMinutes, tenderId, companyId]
    );

    if (updatedRows.length === 0) {
      throw new AppError(409, 'Failed to extend tender timeout');
    }

    const extendedTender = updatedRows[0];

    // Reschedule delayed BullMQ timeout job
    await tenderingWorker.cancelTenderTimeout(tenderId);
    const remainingMs = Math.max(0, newExpiresAt.getTime() - Date.now());
    await tenderingWorker.scheduleTenderTimeout(
      companyId,
      extendedTender.load_id,
      tenderId,
      remainingMs
    );

    emitToRoom(`company:${companyId}`, 'tendering:extended', {
      tenderId,
      loadId: extendedTender.load_id,
      newExpiresAt: newExpiresAt.toISOString(),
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
           AND r.archived_at IS NULL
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
