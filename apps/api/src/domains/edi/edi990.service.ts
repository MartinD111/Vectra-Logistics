import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { ediParser } from './edi.parser';
import { ediSerializer } from './edi.serializer';
import { ediRepository } from './edi.repository';
import { Generate990Dto, Edi990ParsedDocument, EdiValidationResult } from './edi.types';
import { CollectionRecordRow } from '../records/records.types';
import { carrierRankingService } from '../tendering/carrier-ranking.service';
import { dispatchPacketService } from '../tendering/dispatch-packet.service';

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

    let newTenderStatus: 'accepted' | 'declined' = 'accepted';
    let updatedLifecycleStatus = currentLifecycleStatus;

    if (actionCode === 'A') {
      newTenderStatus = 'accepted';
      // Advance load lifecycle to assigned if currently draft
      if (currentLifecycleStatus === 'draft') {
        updatedLifecycleStatus = 'assigned';
      }
    } else {
      newTenderStatus = 'declined';
    }

    // Update load collection record
    const updatedLoad = await recordsRepository.updateRecord(load.id, companyId, {
      props: {
        ...loadProps,
        status: updatedLifecycleStatus,
        tender_status: newTenderStatus,
        tender_carrier_scac: carrierScac,
        tender_response_at: nowIso,
        tender_rejection_reason: actionCode === 'D' ? remarks : null,
      },
    });

    // Store in edi_transactions audit table
    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '990',
      direction: 'inbound',
      status: newTenderStatus === 'accepted' ? 'accepted' : 'declined',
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
      },
      ack_status: newTenderStatus === 'accepted' ? 'accepted' : 'declined',
    });

    // Invalidate tendering carrier ranking cache (Phase 79 / D-12)
    try {
      await carrierRankingService.invalidateCarrierCache(companyId, carrierScac);
    } catch (cacheErr) {
      console.warn('[Edi990Service] Failed to invalidate carrier ranking cache:', cacheErr);
    }

    // Auto-transmit dispatch packet on carrier tender acceptance (Phase 80 / DISPATCH-01)
    if (actionCode === 'A') {
      try {
        await dispatchPacketService.generateAndTransmitPacket(companyId, load.id, carrierScac);
      } catch (packetErr) {
        console.warn('[Edi990Service] Failed to auto-dispatch packet on carrier acceptance:', packetErr);
      }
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
