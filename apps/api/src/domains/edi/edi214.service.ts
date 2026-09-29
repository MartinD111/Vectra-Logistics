import { randomUUID } from 'node:crypto';
import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { ediParser } from './edi.parser';
import { ediSerializer } from './edi.serializer';
import { ediRepository } from './edi.repository';
import {
  Generate214Dto,
  Edi214ParsedDocument,
  EdiValidationResult,
  PartyEntity,
  At7Segment,
  Ms1Segment,
  Ms2Segment,
  Edi214MilestoneLoop,
  TrackingMilestone,
} from './edi.types';
import { CollectionRecordRow } from '../records/records.types';
import { carrierRankingService } from '../tendering/carrier-ranking.service';

function getStatusDescription(code: string, reason?: string): string {
  switch (code) {
    case 'AF':
      return 'Departed pickup terminal / facility';
    case 'X3':
      return 'Arrived at pickup terminal / facility';
    case 'X1':
      return 'Arrived at delivery location';
    case 'D1':
      return 'Completed unloading at delivery location (Delivered)';
    case 'X6':
      return 'En route to delivery location';
    case 'AG':
      return 'Estimated Time of Arrival updated';
    case 'SD':
      return reason ? `Shipment delayed: ${reason}` : 'Shipment delayed / exception reported';
    case 'CD':
      return 'Carrier dispatched';
    case 'A9':
      return 'Driver checked in';
    default:
      return `Shipment status update (${code})`;
  }
}

export class Edi214Service {
  /**
   * Generate outbound ANSI ASC X12 214 Shipment Status Message for a load
   */
  async generateOutbound214(
    companyId: string,
    loadId: string,
    options: Generate214Dto = { statusCode: 'AF' }
  ) {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const loadProps = (load.props as Record<string, unknown>) || {};
    const loadNumber = (loadProps.load_number as string) || `LD-${load.id.slice(0, 8).toUpperCase()}`;

    // 1. Resolve Carrier SCAC
    let carrierScac = options.carrierScac;
    if (!carrierScac && loadProps.carrier) {
      const carrierRecord = await recordsRepository.findRecord(
        String(loadProps.carrier),
        companyId
      );
      if (carrierRecord && carrierRecord.props) {
        carrierScac = (carrierRecord.props.scac as string) || (carrierRecord.props.mc_number as string);
      }
    }
    if (!carrierScac) {
      carrierScac = (loadProps.tender_carrier_scac as string) || 'VECT';
    }

    // 2. Fetch linked shipments
    const shipmentIds = Array.isArray(loadProps.shipments) ? (loadProps.shipments as string[]) : [];
    let primaryShipmentRef = `SH-${loadNumber}`;
    let shipperName = 'Shipper';
    let consigneeName = 'Consignee';
    let shipperCity = 'Origin City';
    let shipperCountry = 'SVN';
    let consigneeCity = 'Destination City';
    let consigneeCountry = 'DEU';

    if (shipmentIds.length > 0) {
      const sh = await recordsRepository.findRecord(shipmentIds[0], companyId);
      if (sh && sh.props) {
        primaryShipmentRef = (sh.props.reference as string) || primaryShipmentRef;
        if (sh.props.origin) shipperCity = String(sh.props.origin).split(',')[0].trim();
        if (sh.props.destination) consigneeCity = String(sh.props.destination).split(',')[0].trim();
      }
    }

    // 3. Fetch stops
    const stopIds = Array.isArray(loadProps.stops) ? (loadProps.stops as string[]) : [];
    let stopRecords: CollectionRecordRow[] = [];

    if (stopIds.length > 0) {
      for (const stopId of stopIds) {
        const s = await recordsRepository.findRecord(stopId, companyId);
        if (s) stopRecords.push(s);
      }
    } else {
      const collections = await recordsRepository.listCollections(companyId);
      const stopsCol = collections.find((c) => c.name.toLowerCase() === 'stops');
      if (stopsCol) {
        const allStops = await recordsRepository.listRecords(stopsCol.id, companyId);
        stopRecords = allStops.filter((s) => s.props && s.props.load === loadId);
      }
    }

    stopRecords.sort((a, b) => {
      const seqA = Number(a.props?.sequence_index) || 0;
      const seqB = Number(b.props?.sequence_index) || 0;
      return seqA - seqB;
    });

    // 4. Format timestamp
    const now = options.timestamp ? new Date(options.timestamp) : new Date();
    const yyyy = String(now.getUTCFullYear());
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(now.getUTCDate()).padStart(2, '0');
    const ccyymmdd = `${yyyy}${mm}${dd}`;
    const hh = String(now.getUTCHours()).padStart(2, '0');
    const min = String(now.getUTCMinutes()).padStart(2, '0');
    const hhmm = `${hh}${min}`;
    const nowIso = now.toISOString();

    const statusCode = options.statusCode || 'AF';
    const isException = statusCode === 'SD' || Boolean(options.reasonCode && options.reasonCode !== 'NS');
    const reasonCode = options.reasonCode || (isException ? 'TC' : 'NS');

    const locationCity = options.city || shipperCity;
    const locationCountry = options.country || shipperCountry;
    const vehiclePlate = (loadProps.vehicle_plate as string) || 'VE-01-VEC';

    // 5. Build 214 transaction set segments
    const controlNum = '0001';
    const setSegments: string[] = [];

    setSegments.push(ediSerializer.formatSt({ transactionSetId: '214', controlNumber: controlNum }));
    setSegments.push(
      ediSerializer.formatB10({
        referenceId: loadNumber,
        shipmentId: primaryShipmentRef,
        scac: carrierScac,
      })
    );

    setSegments.push(ediSerializer.formatL11({ refId: primaryShipmentRef, refQualifier: 'BM' }));
    setSegments.push(ediSerializer.formatL11({ refId: loadNumber, refQualifier: 'PO' }));

    // Entity identification
    const shipperEntity: PartyEntity = {
      n1: { entityIdentifier: 'SH', name: shipperName },
      n4: { city: shipperCity, country: shipperCountry },
    };
    const consigneeEntity: PartyEntity = {
      n1: { entityIdentifier: 'CN', name: consigneeName },
      n4: { city: consigneeCity, country: consigneeCountry },
    };
    setSegments.push(...ediSerializer.formatPartyEntity(shipperEntity));
    setSegments.push(...ediSerializer.formatPartyEntity(consigneeEntity));

    // Milestone loop
    const milestoneLoop: Edi214MilestoneLoop = {
      lx: 1,
      at7: {
        statusCode,
        statusReasonCode: reasonCode,
        date: ccyymmdd,
        time: hhmm,
        timeCode: 'LT',
      },
      ms1: {
        city: locationCity,
        country: locationCountry,
      },
      ms2: {
        scac: carrierScac,
        equipmentNumber: vehiclePlate,
      },
      remarks: options.remarks ? [options.remarks] : [],
    };
    setSegments.push(...ediSerializer.format214Milestone(milestoneLoop));

    // Trailer (ST through SE)
    const segmentCount = setSegments.length + 1; // including SE
    setSegments.push(ediSerializer.formatSe(segmentCount, controlNum));

    // 6. Build interchange wrapped with QM functional group
    const rawEdi = ediSerializer.buildInterchange(
      [{ setSegments, controlNumber: controlNum, functionalCode: 'QM' }],
      {
        senderId: options.senderId || 'VECTRA',
        receiverId: options.receiverId || carrierScac || 'CARRIER',
        controlNumber: controlNum,
        testFlag: options.testFlag,
      }
    );

    // 7. Store in edi_transactions audit table
    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '214',
      direction: 'outbound',
      status: 'generated',
      control_number: controlNum,
      sender_id: options.senderId || 'VECTRA',
      receiver_id: options.receiverId || carrierScac,
      carrier_scac: carrierScac,
      load_id: load.id,
      raw_edi: rawEdi,
      parsed_payload: {
        status_code: statusCode,
        reason_code: reasonCode,
        location: `${locationCity}, ${locationCountry}`,
        timestamp: nowIso,
        remarks: options.remarks || null,
      },
    });

    // 8. Append milestone and update load props
    const description = getStatusDescription(statusCode, options.remarks || reasonCode);
    const trackingMilestone: TrackingMilestone = {
      id: randomUUID(),
      code: statusCode,
      description,
      timestamp: nowIso,
      location: `${locationCity}, ${locationCountry}`,
      exception: isException,
      reason: isException ? (options.remarks || reasonCode) : undefined,
      source: 'EDI 214 (Outbound)',
    };

    const existingMilestones = Array.isArray(loadProps.tracking_milestones)
      ? (loadProps.tracking_milestones as TrackingMilestone[])
      : [];

    await recordsRepository.updateRecord(load.id, companyId, {
      props: {
        ...loadProps,
        tracking_milestones: [...existingMilestones, trackingMilestone],
        last_status_code: statusCode,
        last_status_at: nowIso,
        last_location: `${locationCity}, ${locationCountry}`,
        ...(isException
          ? {
              exception_flag: true,
              exception_reason: options.remarks || reasonCode,
            }
          : {}),
      },
    });

    return {
      rawEdi,
      transaction,
      milestone: trackingMilestone,
    };
  }

  /**
   * Ingest and process inbound ANSI ASC X12 214 Shipment Status Message from carrier
   */
  async processInbound214(companyId: string, rawEdi: string) {
    if (!rawEdi || typeof rawEdi !== 'string') {
      throw new AppError(400, 'Raw EDI text is required');
    }

    const { document, validation } = ediParser.parse214(rawEdi);
    if (!validation.valid) {
      throw new AppError(400, `Invalid EDI 214 document: ${validation.errors.join('; ')}`);
    }

    const referenceId = document.b10.referenceId;
    const shipmentId = document.b10.shipmentId;
    const carrierScac = document.b10.scac;

    // 1. Locate matching load
    let load: CollectionRecordRow | null = null;

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (referenceId && uuidRegex.test(referenceId)) {
      load = await recordsRepository.findRecord(referenceId, companyId);
    }

    if (!load) {
      const collections = await recordsRepository.listCollections(companyId);
      const loadsCol = collections.find((c) => c.name.toLowerCase() === 'loads');
      if (loadsCol) {
        const loads = await recordsRepository.listRecords(loadsCol.id, companyId);
        load = loads.find((l) => {
          const lp = (l.props as Record<string, unknown>) || {};
          const lNum = lp.load_number as string;
          return (
            lNum === referenceId ||
            lNum === shipmentId ||
            (document.references.length > 0 && document.references.some((r) => r.refId === lNum))
          );
        }) || null;
      }
    }

    if (!load) {
      throw new AppError(
        404,
        `Load matching identifier '${referenceId || shipmentId}' not found for company`
      );
    }

    const loadProps = (load.props as Record<string, unknown>) || {};
    let currentLifecycleStatus = (loadProps.status as string) || 'draft';
    const existingMilestones = Array.isArray(loadProps.tracking_milestones)
      ? [...(loadProps.tracking_milestones as TrackingMilestone[])]
      : [];

    // 2. Fetch stops for this load
    const stopIds = Array.isArray(loadProps.stops) ? (loadProps.stops as string[]) : [];
    const stopRecords: CollectionRecordRow[] = [];

    if (stopIds.length > 0) {
      for (const sId of stopIds) {
        const s = await recordsRepository.findRecord(sId, companyId);
        if (s) stopRecords.push(s);
      }
    } else {
      const collections = await recordsRepository.listCollections(companyId);
      const stopsCol = collections.find((c) => c.name.toLowerCase() === 'stops');
      if (stopsCol) {
        const allStops = await recordsRepository.listRecords(stopsCol.id, companyId);
        for (const s of allStops) {
          if (s.props && s.props.load === load.id) {
            stopRecords.push(s);
          }
        }
      }
    }

    stopRecords.sort((a, b) => {
      const seqA = Number(a.props?.sequence_index) || 0;
      const seqB = Number(b.props?.sequence_index) || 0;
      return seqA - seqB;
    });

    let lastStatusCode = loadProps.last_status_code as string;
    let lastStatusAt = loadProps.last_status_at as string;
    let lastLocation = loadProps.last_location as string;
    let exceptionFlag = Boolean(loadProps.exception_flag);
    let exceptionReason = (loadProps.exception_reason as string) || null;

    // 3. Process each milestone loop
    for (const m of document.milestones) {
      const code = m.at7.statusCode;
      const reason = m.at7.statusReasonCode;
      const remarks = m.remarks && m.remarks.length > 0 ? m.remarks.join('; ') : '';

      // Format timestamp
      let isoTime = new Date().toISOString();
      if (m.at7.date && m.at7.date.length === 8) {
        const y = m.at7.date.substring(0, 4);
        const mth = m.at7.date.substring(4, 6);
        const d = m.at7.date.substring(6, 8);
        const hr = m.at7.time ? m.at7.time.substring(0, 2) : '00';
        const mn = m.at7.time ? m.at7.time.substring(2, 4) : '00';
        const parsedD = new Date(`${y}-${mth}-${d}T${hr}:${mn}:00Z`);
        if (!isNaN(parsedD.getTime())) {
          isoTime = parsedD.toISOString();
        }
      }

      const locationStr = m.ms1
        ? [m.ms1.city, m.ms1.state, m.ms1.country].filter(Boolean).join(', ')
        : 'In Transit';

      const isExceptionCode =
        code === 'SD' ||
        (reason && ['TC', 'MD', 'WO', 'HB', 'A1', 'A2', 'A5'].includes(reason.toUpperCase()));

      if (isExceptionCode) {
        exceptionFlag = true;
        exceptionReason = remarks || reason || 'Carrier reported transit delay';
      }

      // Stop state transitions
      if (code === 'X3') {
        // Pickup arrival
        const pickupStop = stopRecords.find(
          (s) => s.props?.stop_type === 'pickup' && s.props?.status === 'pending'
        );
        if (pickupStop) {
          await recordsRepository.updateRecord(pickupStop.id, companyId, {
            props: {
              ...pickupStop.props,
              status: 'arrived',
              arrived_at: isoTime,
            },
          });
          pickupStop.props = { ...pickupStop.props, status: 'arrived', arrived_at: isoTime };
        }
      } else if (code === 'AF') {
        // Pickup departure
        const pickupStop = stopRecords.find(
          (s) => s.props?.stop_type === 'pickup' && (s.props?.status === 'arrived' || s.props?.status === 'pending')
        );
        if (pickupStop) {
          await recordsRepository.updateRecord(pickupStop.id, companyId, {
            props: {
              ...pickupStop.props,
              status: 'departed',
              departed_at: isoTime,
            },
          });
          pickupStop.props = { ...pickupStop.props, status: 'departed', departed_at: isoTime };
        }
        if (['draft', 'assigned', 'dispatched'].includes(currentLifecycleStatus)) {
          currentLifecycleStatus = 'in_transit';
        }
      } else if (code === 'X1') {
        // Delivery arrival
        const deliveryStop = stopRecords.find(
          (s) => s.props?.stop_type === 'delivery' && s.props?.status !== 'completed'
        );
        if (deliveryStop) {
          await recordsRepository.updateRecord(deliveryStop.id, companyId, {
            props: {
              ...deliveryStop.props,
              status: 'arrived',
              arrived_at: isoTime,
            },
          });
          deliveryStop.props = { ...deliveryStop.props, status: 'arrived', arrived_at: isoTime };
        }
      } else if (code === 'D1') {
        // Delivery completed
        const deliveryStop = stopRecords.find(
          (s) => s.props?.stop_type === 'delivery' && s.props?.status !== 'completed'
        );
        if (deliveryStop) {
          await recordsRepository.updateRecord(deliveryStop.id, companyId, {
            props: {
              ...deliveryStop.props,
              status: 'completed',
              completed_at: isoTime,
            },
          });
          deliveryStop.props = { ...deliveryStop.props, status: 'completed', completed_at: isoTime };
        }
        // Check if all delivery stops are completed
        const pendingDeliveries = stopRecords.filter(
          (s) => s.props?.stop_type === 'delivery' && s.props?.status !== 'completed'
        );
        if (pendingDeliveries.length === 0) {
          currentLifecycleStatus = 'delivered';
        }
      } else if (code === 'X6') {
        // En route
        if (['draft', 'assigned', 'dispatched'].includes(currentLifecycleStatus)) {
          currentLifecycleStatus = 'in_transit';
        }
      }

      lastStatusCode = code;
      lastStatusAt = isoTime;
      lastLocation = locationStr;

      const newMilestone: TrackingMilestone = {
        id: randomUUID(),
        code,
        description: getStatusDescription(code, remarks || reason),
        timestamp: isoTime,
        location: locationStr,
        exception: Boolean(isExceptionCode),
        reason: isExceptionCode ? (remarks || reason) : undefined,
        source: `EDI 214 (${carrierScac})`,
      };
      existingMilestones.push(newMilestone);
    }

    // 4. Update load record
    await recordsRepository.updateRecord(load.id, companyId, {
      props: {
        ...loadProps,
        status: currentLifecycleStatus,
        tracking_milestones: existingMilestones,
        last_status_code: lastStatusCode,
        last_status_at: lastStatusAt,
        last_location: lastLocation,
        exception_flag: exceptionFlag,
        exception_reason: exceptionReason,
      },
    });

    // 5. Store in edi_transactions audit table
    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '214',
      direction: 'inbound',
      status: 'processed',
      control_number: document.controlNumber,
      sender_id: document.isa.senderId,
      receiver_id: document.isa.receiverId,
      carrier_scac: carrierScac,
      load_id: load.id,
      raw_edi: rawEdi,
      parsed_payload: {
        load_number: loadProps.load_number,
        milestones_count: document.milestones.length,
        last_status_code: lastStatusCode,
        updated_lifecycle: currentLifecycleStatus,
        exception_flag: exceptionFlag,
        exception_reason: exceptionReason,
      },
    });

    // Invalidate tendering carrier ranking cache on delivery (Phase 79 / D-12)
    const hasDeliveryMilestone = document.milestones.some((m) => m.at7?.statusCode === 'D1') || currentLifecycleStatus === 'delivered';
    if (hasDeliveryMilestone) {
      try {
        await carrierRankingService.invalidateCarrierCache(companyId, carrierScac);
      } catch (cacheErr) {
        console.warn('[Edi214Service] Failed to invalidate carrier ranking cache:', cacheErr);
      }
    }

    return {
      loadId: load.id,
      loadNumber: loadProps.load_number,
      updatedStatus: currentLifecycleStatus,
      milestonesCount: document.milestones.length,
      exceptionFlag,
      exceptionReason,
      transaction,
    };
  }

  /**
   * Validate raw EDI 214 syntax without saving
   */
  validate214(rawEdi: string) {
    if (!rawEdi || typeof rawEdi !== 'string') {
      return {
        valid: false,
        errors: ['Raw EDI text is required'],
        warnings: [],
        segmentCount: 0,
      };
    }
    const { document, validation } = ediParser.parse214(rawEdi);
    return {
      valid: validation.valid,
      errors: validation.errors,
      warnings: validation.warnings,
      segmentCount: validation.segmentCount,
      document: validation.valid ? document : undefined,
    };
  }

  /**
   * Get tracking milestones history for a load
   */
  async getLoadMilestones(companyId: string, loadId: string) {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const loadProps = (load.props as Record<string, unknown>) || {};
    return {
      loadId: load.id,
      loadNumber: loadProps.load_number,
      status: loadProps.status,
      exceptionFlag: Boolean(loadProps.exception_flag),
      exceptionReason: (loadProps.exception_reason as string) || null,
      lastStatusCode: (loadProps.last_status_code as string) || null,
      lastStatusAt: (loadProps.last_status_at as string) || null,
      lastLocation: (loadProps.last_location as string) || null,
      milestones: Array.isArray(loadProps.tracking_milestones) ? loadProps.tracking_milestones : [],
    };
  }
}

export const edi214Service = new Edi214Service();
