import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { ediParser } from './edi.parser';
import { ediSerializer } from './edi.serializer';
import { ediRepository } from './edi.repository';
import { Generate990Dto, Edi990ParsedDocument, EdiValidationResult } from './edi.types';
import { CollectionRecordRow } from '../records/records.types';
import { carrierRankingService } from '../tendering/carrier-ranking.service';
import { dispatchPacketService } from '../tendering/dispatch-packet.service';
import { db } from '../../core/db';
import { LoadTender } from '../tendering/tendering.types';
import { waterfallTenderingService } from '../tendering/waterfall.service';
import { cancelTenderTimeout } from '../../workers/tenderingTimeout.worker';
import { emitToRoom } from '../../core/realtime/bus';


export class Edi990Service {
  /**
   * Process inbound ANSI ASC X12 990 Response to a Load Tender from a carrier
   */
  async processInbound990(companyId: string, rawEdi: string) {
    if (!rawEdi || typeof rawEdi !== 'string') {
      throw new AppError(400, 'Raw EDI text is required');
    }

    const { document, validation } = ediParser.parse990(rawEdi);
    if (!validation.valid) {
      throw new AppError(400, `Invalid EDI 990 document: ${validation.errors.join('; ')}`);
    }

    const carrierScac = document.b1.scac;
    const shipmentId = document.b1.shipmentId;
    const actionCode = document.b1.actionCode; // 'A' | 'D' | 'C'
    const remarks = document.remarks.join(' ') || (actionCode === 'A' ? 'Tender accepted' : 'Tender declined');

    // 1. Locate matching Load
    let load: CollectionRecordRow | null = null;

    // Check if shipmentId matches a direct UUID record
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(shipmentId)) {
      load = await recordsRepository.findRecord(shipmentId, companyId);
    }

    // Otherwise, query Loads collection by load_number
    if (!load) {
      const collections = await recordsRepository.listCollections(companyId);
      const loadsCol = collections.find((c) => c.name.toLowerCase() === 'loads');
      if (loadsCol) {
        const loads = await recordsRepository.listRecords(loadsCol.id, companyId);
        load = loads.find((l) => {
          const lp = l.props || {};
          return (
            lp.load_number === shipmentId ||
            (lp.tender_carrier_scac === carrierScac && lp.tender_status === 'tendered')
          );
        }) || null;
      }
    }

    if (!load) {
      throw new AppError(404, `Load matching shipment identifier '${shipmentId}' not found for company`);
    }

    const loadProps = (load.props as Record<string, unknown>) || {};
    const currentLifecycleStatus = (loadProps.status as string) || 'draft';
    const nowIso = new Date().toISOString();

    const { rows: activeTenders } = await db.query<LoadTender>(
      `SELECT * FROM load_tenders
       WHERE company_id = $1 AND load_id = $2 AND (carrier_scac = $3 OR carrier_id = $4) AND status = 'offered'
       ORDER BY rank_order DESC LIMIT 1`,
      [companyId, load.id, carrierScac, loadProps.carrier || null]
    );
    let targetTender = activeTenders[0] || null;
    let isLateResponse = false;

    if (!targetTender) {
      const { rows: historyTenders } = await db.query<LoadTender>(
        `SELECT * FROM load_tenders
         WHERE company_id = $1 AND load_id = $2 AND (carrier_scac = $3 OR carrier_id = $4)
         ORDER BY rank_order DESC, created_at DESC LIMIT 1`,
        [companyId, load.id, carrierScac, loadProps.carrier || null]
      );
      targetTender = historyTenders[0] || null;
      isLateResponse = Boolean(targetTender);
    }

    let newTenderStatus: 'accepted' | 'declined' | 'counter_offered' = 'accepted';
    let updatedLifecycleStatus = currentLifecycleStatus;

    if (actionCode === 'A') {
      newTenderStatus = 'accepted';
    } else if (actionCode === 'D') {
      newTenderStatus = 'declined';
    } else if (actionCode === 'C') {
      newTenderStatus = 'counter_offered';
    }

    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '990',
      direction: 'inbound',
      status: actionCode === 'A' ? 'accepted' : (actionCode === 'D' ? 'declined' : 'accepted'),
      control_number: document.controlNumber,
      sender_id: document.isa.senderId,
      receiver_id: document.isa.receiverId,
      carrier_scac: carrierScac,
      load_id: load.id,
      raw_edi: rawEdi,
      parsed_payload: {
        action_code: actionCode,
        tender_status: newTenderStatus,
        load_number: (loadProps.load_number as string) || shipmentId,
        remarks,
        tender_id: targetTender?.id,
        is_late: isLateResponse,
      },
      ack_status: actionCode === 'A' ? 'accepted' : (actionCode === 'D' ? 'declined' : 'accepted'),
    });

    if (targetTender) {
      await db.query(`UPDATE load_tenders SET edi_990_transaction_id = $1 WHERE id = $2`, [transaction.id, targetTender.id]);
    }

    if (actionCode === 'A') {
      if (isLateResponse || !targetTender || targetTender.status !== 'offered') {
        throw new AppError(409, 'Tender has expired or is no longer available to accept');
      }
      await waterfallTenderingService.acceptTender(companyId, targetTender.id);
      if (currentLifecycleStatus === 'draft') {
        updatedLifecycleStatus = 'assigned';
      }
    } else if (actionCode === 'D') {
      if (!isLateResponse && targetTender && targetTender.status === 'offered') {
        await waterfallTenderingService.rejectTender(companyId, targetTender.id, remarks);
      } else {
        console.warn(`[Edi990Service] Late or missing active tender for 990 Decline on load ${load.id}`);
      }
    } else if (actionCode === 'C') {
      if (targetTender && targetTender.status === 'offered') {
        await cancelTenderTimeout(targetTender.id);
        await db.query(`UPDATE load_tenders SET status = 'counter_offered', error_message = $1, updated_at = NOW() WHERE id = $2`, [remarks, targetTender.id]);
        
        await recordsRepository.updateRecord(load.id, companyId, {
          props: {
            ...loadProps,
            tender_status: 'counter_offered',
            approval_status: 'pending_review',
            approval_reason: 'CARRIER_COUNTER_OFFER',
            tender_counter_remarks: remarks,
          }
        });
        
        emitToRoom(`company:${companyId}`, 'tendering:counter_offered', { loadId: load.id, tenderId: targetTender.id, carrierScac, remarks });
      }
    }

    try {
      await carrierRankingService.invalidateCarrierCache(companyId, carrierScac);
    } catch (cacheErr) {
      console.warn('[Edi990Service] Failed to invalidate carrier ranking cache:', cacheErr);
    }

    return {
      success: true,
      transaction_id: transaction.id,
      action: actionCode,
      tender_status: newTenderStatus,
      load_id: load.id,
      load_number: (loadProps.load_number as string) || shipmentId,
      carrier_scac: carrierScac,
      lifecycle_status: updatedLifecycleStatus,
      remarks,
    };
  }

  /**
   * Generate outbound ANSI ASC X12 990 Response document
   */
  async generateOutbound990(companyId: string, options: Generate990Dto) {
    const load = await recordsRepository.findRecord(options.loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${options.loadId} not found`);
    }

    const loadProps = (load.props as Record<string, unknown>) || {};
    const loadNumber = (loadProps.load_number as string) || `LD-${load.id.slice(0, 8).toUpperCase()}`;
    const carrierScac = options.scac || (loadProps.tender_carrier_scac as string) || 'VECT';
    const controlNum = String(Date.now()).slice(-4);

    const now = new Date();
    const yyyymmdd = now.toISOString().slice(0, 10).replace(/-/g, '');

    const setSegments: string[] = [];
    setSegments.push(ediSerializer.formatSt({ transactionSetId: '990', controlNumber: controlNum }));

    setSegments.push(
      ediSerializer.formatB1({
        scac: carrierScac,
        shipmentId: loadNumber,
        date: yyyymmdd,
        actionCode: options.action,
      })
    );

    setSegments.push(
      ediSerializer.formatSegment('N9', ['CN', loadNumber])
    );

    if (options.reason) {
      setSegments.push(ediSerializer.formatSegment('K1', [options.reason]));
    }

    setSegments.push(ediSerializer.formatSe(setSegments.length + 1, controlNum));

    const rawEdi = ediSerializer.buildInterchange(
      [
        {
          setSegments,
          controlNumber: controlNum,
          functionalCode: 'GF',
        },
      ],
      {
        senderId: options.senderId || carrierScac,
        receiverId: options.receiverId || 'VECTRAPLATFORM',
        controlNumber: controlNum,
        testFlag: options.testFlag,
      }
    );

    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '990',
      direction: 'outbound',
      status: options.action === 'A' ? 'accepted' : 'declined',
      control_number: controlNum,
      sender_id: options.senderId || carrierScac,
      receiver_id: options.receiverId || 'VECTRAPLATFORM',
      carrier_scac: carrierScac,
      load_id: options.loadId,
      raw_edi: rawEdi,
      parsed_payload: {
        action: options.action,
        load_number: loadNumber,
        reason: options.reason,
      },
      ack_status: options.action === 'A' ? 'accepted' : 'declined',
    });

    return {
      success: true,
      transaction_id: transaction.id,
      control_number: controlNum,
      raw_edi: rawEdi,
      load_id: options.loadId,
      action: options.action,
    };
  }
}

export const edi990Service = new Edi990Service();
