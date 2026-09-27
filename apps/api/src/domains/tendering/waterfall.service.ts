import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { emitToRoom } from '../../core/realtime/bus';
import { recordsRepository } from '../records/records.repository';
import { carrierRankingService } from './carrier-ranking.service';
import { dispatchPacketService } from './dispatch-packet.service';
import { LoadTender } from './tendering.types';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';

export interface StartWaterfallOptions {
  timeoutMinutes?: number;
  equipmentRequired?: string;
  adrRequired?: boolean;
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

    // Rank available carriers for this load corridor and equipment
    const rankingResult = await carrierRankingService.rankCarriersForLoad(companyId, {
      loadId,
      equipmentRequired: options.equipmentRequired || props.equipment_required || props.equipment_type,
      adrRequired: options.adrRequired !== undefined ? options.adrRequired : props.adr_required,
    });

    // Find the highest ranked carrier not yet attempted and not disqualified
    const eligibleCarriers = rankingResult.ranked_carriers.filter(
      (c) =>
        !c.disqualified &&
        !attemptedCarrierIds.has(c.carrier_id) &&
        (!c.scac || !attemptedCarrierScacs.has(c.scac))
    );

    // If no eligible carriers remain, fallback to dispatcher manual review queue (D-03)
    if (eligibleCarriers.length === 0) {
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

    // Resolve timeout window: check carrier profile or fallback to options or 30 min (D-02)
    let timeoutMinutes = options.timeoutMinutes || 30;
    if (nextCandidate.carrier_id) {
      const carrierRec = await recordsRepository.findRecord(nextCandidate.carrier_id, companyId);
      const cProps = (carrierRec?.props as Record<string, any>) || {};
      if (cProps.tender_timeout_minutes) {
        timeoutMinutes = Number(cProps.tender_timeout_minutes);
      }
    }

    const expiresAt = new Date(Date.now() + timeoutMinutes * 60 * 1000);

    // Insert new tender record with status = 'offered'
    const { rows: insertedRows } = await db.query<LoadTender>(
      `INSERT INTO load_tenders (
         company_id, load_id, carrier_id, carrier_scac, rank_order,
         status, offered_at, expires_at, timeout_minutes
       ) VALUES ($1, $2, $3, $4, $5, 'offered', NOW(), $6, $7)
       RETURNING *`,
      [
        companyId,
        loadId,
        nextCandidate.carrier_id,
        nextCandidate.scac || null,
        nextRank,
        expiresAt.toISOString(),
        timeoutMinutes,
      ]
    );

    const newTender = insertedRows[0];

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
    // Atomic state transition: only expire if currently 'offered'
    const { rows } = await db.query<LoadTender>(
      `UPDATE load_tenders
       SET status = 'expired', updated_at = NOW()
       WHERE id = $1 AND status = 'offered'
       RETURNING *`,
      [tenderId]
    );

    if (rows.length === 0) {
      // Tender was already accepted, rejected, or cancelled
      return null;
    }

    const expiredTender = rows[0];
    const resolvedCompanyId = companyId || expiredTender.company_id;
    const resolvedLoadId = loadId || expiredTender.load_id;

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
    // Atomic check-and-update
    const { rows } = await db.query<LoadTender>(
      `UPDATE load_tenders
       SET status = 'accepted', responded_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND company_id = $2 AND status = 'offered'
       RETURNING *`,
      [tenderId, companyId]
    );

    if (rows.length === 0) {
      throw new AppError(
        409,
        'Tender is no longer available to accept (it may have expired or already been responded to)'
      );
    }

    const acceptedTender = rows[0];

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
    // Atomic check-and-update
    const { rows } = await db.query<LoadTender>(
      `UPDATE load_tenders
       SET status = 'rejected', responded_at = NOW(), error_message = $3, updated_at = NOW()
       WHERE id = $1 AND company_id = $2 AND status = 'offered'
       RETURNING *`,
      [tenderId, companyId, reason || null]
    );

    if (rows.length === 0) {
      throw new AppError(
        409,
        'Tender is no longer available to reject (it may have expired or already been responded to)'
      );
    }

    const rejectedTender = rows[0];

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
}

export const waterfallTenderingService = new WaterfallTenderingService();
