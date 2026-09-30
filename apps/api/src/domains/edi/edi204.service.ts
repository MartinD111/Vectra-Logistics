import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { ediParser } from './edi.parser';
import { ediSerializer } from './edi.serializer';
import { ediRepository } from './edi.repository';
import {
  Generate204Dto,
  Edi204ParsedDocument,
  EdiValidationResult,
  PartyEntity,
  S5Segment,
  G62Segment,
  OidSegment,
  L11Segment,
} from './edi.types';
import { CollectionRecordRow } from '../records/records.types';

export class Edi204Service {
  /**
   * Generate outbound ANSI ASC X12 204 Load Tender for an existing load record
   */
  async generateOutbound204(
    companyId: string,
    loadId: string,
    options: Generate204Dto = {}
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

    // 2. Fetch and order stops
    const stopIds = Array.isArray(loadProps.stops) ? (loadProps.stops as string[]) : [];
    let stopRecords: CollectionRecordRow[] = [];

    if (stopIds.length > 0) {
      for (const stopId of stopIds) {
        const s = await recordsRepository.findRecord(stopId, companyId);
        if (s) stopRecords.push(s);
      }
    } else {
      // Fallback: lookup stops collection and query stops linked to this load
      const collections = await recordsRepository.listCollections(companyId);
      const stopsCol = collections.find((c) => c.name.toLowerCase() === 'stops');
      if (stopsCol) {
        const allStops = await recordsRepository.listRecords(stopsCol.id, companyId);
        stopRecords = allStops.filter((s) => s.props && s.props.load === loadId);
      }
    }

    // Sort by sequence_index
    stopRecords.sort((a, b) => {
      const seqA = Number(a.props?.sequence_index) || 0;
      const seqB = Number(b.props?.sequence_index) || 0;
      return seqA - seqB;
    });

    // 3. Fetch linked shipments
    const shipmentIds = Array.isArray(loadProps.shipments) ? (loadProps.shipments as string[]) : [];
    const shipmentRecords: CollectionRecordRow[] = [];
    for (const shipId of shipmentIds) {
      const sh = await recordsRepository.findRecord(shipId, companyId);
      if (sh) shipmentRecords.push(sh);
    }

    let totalWeight = 0;
    for (const sh of shipmentRecords) {
      totalWeight += Number(sh.props?.weight) || 0;
    }
    if (totalWeight === 0) {
      for (const st of stopRecords) {
        totalWeight += Number(st.props?.weight) || 0;
      }
    }
    if (totalWeight === 0) totalWeight = 24000; // Default truckload weight in kg

    // 4. Fetch Client (Shipper entity)
    let clientName = 'Vectra Logistics Shipper';
    let clientAddress = 'Freight Terminal 1';
    let clientCity = 'Ljubljana';
    let clientCountry = 'SVN';

    if (loadProps.client) {
      const clientRecord = await recordsRepository.findRecord(
        String(loadProps.client),
        companyId
      );
      if (clientRecord && clientRecord.props) {
        clientName = (clientRecord.props.name as string) || clientName;
        clientAddress = (clientRecord.props.address as string) || clientAddress;
        clientCity = (clientRecord.props.city as string) || clientCity;
        clientCountry = (clientRecord.props.country as string) || clientCountry;
      }
    }

    // 5. Build ANSI X12 segments
    const controlNum = String(Date.now()).slice(-4);
    const setSegments: string[] = [];

    // ST - Transaction Set Header
    setSegments.push(ediSerializer.formatSt({ transactionSetId: '204', controlNumber: controlNum }));

    // B2 - Beginning Segment
    setSegments.push(
      ediSerializer.formatB2({
        tariffAgencyCode: '',
        scac: carrierScac,
        shipmentId: loadNumber,
        paymentMethod: options.paymentMethod || 'PP',
      })
    );

    // B2A - Set Purpose
    setSegments.push(ediSerializer.formatB2a({ purposeCode: options.purposeCode || '00', operationCode: 'LT' }));

    // L11 - References
    setSegments.push(ediSerializer.formatL11({ refId: loadNumber, refQualifier: 'SI', description: 'Load Number' }));
    if (shipmentRecords[0]?.props?.reference) {
      setSegments.push(
        ediSerializer.formatL11({
          refId: String(shipmentRecords[0].props.reference),
          refQualifier: 'PO',
          description: 'Purchase Order',
        })
      );
    }

    // G62 - Dates
    const today = new Date();
    const yyyymmdd = today.toISOString().slice(0, 10).replace(/-/g, '');
    setSegments.push(ediSerializer.formatG62({ dateQualifier: '10', date: yyyymmdd, timeQualifier: 'I', time: '0800' }));

    // N1 Loops - Shipper & Carrier
    setSegments.push(
      ...ediSerializer.formatPartyEntity({
        n1: { entityIdentifier: 'SH', name: clientName, idQualifier: '93', id: 'SH01' },
        n3: { address1: clientAddress },
        n4: { city: clientCity, country: clientCountry },
      })
    );

    setSegments.push(
      ...ediSerializer.formatPartyEntity({
        n1: { entityIdentifier: 'CA', name: carrierScac, idQualifier: '25', id: carrierScac },
      })
    );

    // S5 Stop Loops
    if (stopRecords.length === 0) {
      // Create at least pickup & delivery if none defined
      const defaultPickup: S5Segment = { sequenceNumber: 1, reasonCode: 'LD', weight: totalWeight, weightUnit: 'K', units: 33, unitQualifier: 'PL' };
      const defaultDelivery: S5Segment = { sequenceNumber: 2, reasonCode: 'UL', weight: totalWeight, weightUnit: 'K', units: 33, unitQualifier: 'PL' };

      setSegments.push(
        ...ediSerializer.formatStop(
          defaultPickup,
          { dateQualifier: '10', date: yyyymmdd, timeQualifier: 'U', time: '0900' },
          { n1: { entityIdentifier: 'SF', name: 'Pickup Origin' }, n4: { city: 'Koper', country: 'SVN' } },
          { orderNumber: 'ORD-01', weight: totalWeight, weightUnit: 'K', quantity: 33, packagingCode: 'PL' }
        )
      );

      setSegments.push(
        ...ediSerializer.formatStop(
          defaultDelivery,
          { dateQualifier: '68', date: yyyymmdd, timeQualifier: 'U', time: '1700' },
          { n1: { entityIdentifier: 'ST', name: 'Delivery Destination' }, n4: { city: 'Munich', country: 'DEU' } }
        )
      );
    } else {
      for (let i = 0; i < stopRecords.length; i++) {
        const stop = stopRecords[i];
        const sProps = stop.props || {};
        const isDelivery = sProps.stop_type === 'delivery';
        const reasonCode = isDelivery ? 'UL' : 'LD';
        const seq = Number(sProps.sequence_index) || i + 1;
        const locName = (sProps.location_name as string) || (isDelivery ? 'Delivery Facility' : 'Pickup Facility');
        const addr = (sProps.address as string) || '';

        const s5: S5Segment = {
          sequenceNumber: seq,
          reasonCode,
          weight: totalWeight,
          weightUnit: 'K',
          units: 33,
          unitQualifier: 'PL',
        };

        const stopDate = sProps.eta ? String(sProps.eta).slice(0, 10).replace(/-/g, '') : yyyymmdd;
        const g62: G62Segment = {
          dateQualifier: isDelivery ? '68' : '10',
          date: stopDate,
          timeQualifier: 'U',
          time: '1000',
        };

        const facility: PartyEntity = {
          n1: { entityIdentifier: isDelivery ? 'ST' : 'SF', name: locName },
          n3: addr ? { address1: addr } : undefined,
          n4: { city: locName.split(',')[0].trim(), country: 'SVN' },
        };

        const oid: OidSegment | undefined = i === 0 && shipmentRecords[0]
          ? {
              orderNumber: String(shipmentRecords[0].props?.reference || 'ORD-01'),
              weight: totalWeight,
              weightUnit: 'K',
              quantity: 33,
              packagingCode: 'PL',
            }
          : undefined;

        setSegments.push(...ediSerializer.formatStop(s5, g62, facility, oid));
      }
    }

    // L3 - Total Weight and Charges
    const agreedRate = Number(loadProps.agreed_rate) || 2450.0;
    setSegments.push(
      ediSerializer.formatL3({
        grossWeight: totalWeight,
        weightQualifier: 'G',
        chargeAmount: agreedRate,
      })
    );

    // SE - Trailer (includes ST and SE)
    setSegments.push(ediSerializer.formatSe(setSegments.length + 1, controlNum));

    // Wrap in ISA/GS and GE/IEA
    const rawEdi = ediSerializer.buildInterchange(
      [
        {
          setSegments,
          controlNumber: controlNum,
          functionalCode: 'SM',
        },
      ],
      {
        senderId: options.senderId || 'VECTRAPLATFORM',
        receiverId: options.receiverId || carrierScac,
        controlNumber: controlNum,
        testFlag: options.testFlag,
      }
    );

    // Update Load tender status
    const updateProps: Record<string, unknown> = {
      ...loadProps,
    };

    if (options.purposeCode === '01') {
      updateProps.edi_204_cancellation_control_number = controlNum;
    } else {
      updateProps.tender_status = 'tendered';
      updateProps.tender_carrier_scac = carrierScac;
      updateProps.tendered_at = new Date().toISOString();
      updateProps.edi_204_control_number = controlNum;
    }

    await recordsRepository.updateRecord(loadId, companyId, {
      props: updateProps,
    });

    // Record in edi_transactions audit table
    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '204',
      direction: 'outbound',
      status: 'generated',
      control_number: controlNum,
      sender_id: options.senderId || 'VECTRAPLATFORM',
      receiver_id: options.receiverId || carrierScac,
      carrier_scac: carrierScac,
      load_id: loadId,
      raw_edi: rawEdi,
      parsed_payload: {
        load_number: loadNumber,
        stops_count: stopRecords.length || 2,
        total_weight: totalWeight,
        agreed_rate: agreedRate,
        purpose_code: options.purposeCode || '00',
      },
      ack_status: 'none',
    });

    return {
      success: true,
      transaction_id: transaction.id,
      control_number: controlNum,
      raw_edi: rawEdi,
      load_id: loadId,
      load_number: loadNumber,
      carrier_scac: carrierScac,
    };
  }

  /**
   * Parse inbound ANSI ASC X12 204 Load Tender and create collection records
   */
  async parseAndImport204(companyId: string, rawEdi: string) {
    if (!rawEdi || typeof rawEdi !== 'string') {
      throw new AppError(400, 'Raw EDI text is required');
    }

    const { document, validation } = ediParser.parse204(rawEdi);
    if (!validation.valid) {
      throw new AppError(400, `Invalid EDI 204 document: ${validation.errors.join('; ')}`);
    }

    // Find company's collections
    const collections = await recordsRepository.listCollections(companyId);
    const loadsCol = collections.find((c) => c.name.toLowerCase() === 'loads');
    const stopsCol = collections.find((c) => c.name.toLowerCase() === 'stops');
    const shipmentsCol = collections.find((c) => c.name.toLowerCase() === 'shipments');

    if (!loadsCol || !stopsCol || !shipmentsCol) {
      throw new AppError(404, 'Logistics collections (Loads, Stops, Shipments) not configured for company');
    }

    const loadNumber = document.b2.shipmentId || `LD-EDI-${Date.now().toString().slice(-6)}`;
    const carrierScac = document.b2.scac || 'VECT';
    const agreedRate = document.l3?.chargeAmount || null;

    // 1. Create Load record
    const loadRecord = await recordsRepository.createRecord(companyId, {
      collectionId: loadsCol.id,
      parentRecordId: null,
      props: {
        load_number: loadNumber,
        status: 'draft',
        tender_status: 'tendered',
        tender_carrier_scac: carrierScac,
        tender_direction: 'inbound',
        tendered_at: new Date().toISOString(),
        payment_method: document.b2.paymentMethod,
        agreed_rate: agreedRate,
        stops: [],
        shipments: [],
      },
      createdBy: null,
    });

    // 2. Create Stop records
    const createdStopIds: string[] = [];
    for (let i = 0; i < document.stops.length; i++) {
      const stop = document.stops[i];
      const isPickup = stop.s5.reasonCode === 'LD' || stop.s5.reasonCode === 'CL';
      const stopType = isPickup ? 'pickup' : 'delivery';
      const seq = stop.s5.sequenceNumber || i + 1;

      const locName =
        stop.facility?.n1.name ||
        stop.facility?.n4?.city ||
        (isPickup ? `Pickup Stop ${seq}` : `Delivery Stop ${seq}`);

      const address = [
        stop.facility?.n3?.address1,
        stop.facility?.n4?.city,
        stop.facility?.n4?.country,
      ]
        .filter(Boolean)
        .join(', ');

      const eta = stop.g62?.date
        ? `${stop.g62.date.slice(0, 4)}-${stop.g62.date.slice(4, 6)}-${stop.g62.date.slice(6, 8)}`
        : null;

      const stopRecord = await recordsRepository.createRecord(companyId, {
        collectionId: stopsCol.id,
        parentRecordId: null,
        props: {
          load: loadRecord.id,
          sequence_index: seq,
          stop_type: stopType,
          location_name: locName,
          address: address || locName,
          eta,
          status: 'pending',
          weight: stop.s5.weight || 0,
          pallets: stop.s5.units || 0,
        },
        createdBy: null,
      });

      createdStopIds.push(stopRecord.id);
    }

    // 3. Create Shipment record
    const firstStop = document.stops[0];
    const lastStop = document.stops[document.stops.length - 1];
    const origin = firstStop?.facility?.n4?.city || firstStop?.facility?.n1.name || 'Origin';
    const dest = lastStop?.facility?.n4?.city || lastStop?.facility?.n1.name || 'Destination';
    const totalWeight =
      document.l3?.grossWeight ||
      document.stops.reduce((sum, s) => sum + (s.s5.weight || 0), 0) ||
      24000;

    const shipmentRecord = await recordsRepository.createRecord(companyId, {
      collectionId: shipmentsCol.id,
      parentRecordId: null,
      props: {
        reference: document.references[0]?.refId || loadNumber,
        origin,
        destination: dest,
        weight: totalWeight,
        pallets: document.stops[0]?.s5.units || 33,
        status: 'assigned',
        load: loadRecord.id,
      },
      createdBy: null,
    });

    // 4. Update Load record with links
    await recordsRepository.updateRecord(loadRecord.id, companyId, {
      props: {
        ...(loadRecord.props as Record<string, unknown>),
        stops: createdStopIds,
        shipments: [shipmentRecord.id],
      },
    });

    // 5. Store in edi_transactions audit table
    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '204',
      direction: 'inbound',
      status: 'processed',
      control_number: document.controlNumber,
      sender_id: document.isa.senderId,
      receiver_id: document.isa.receiverId,
      carrier_scac: carrierScac,
      load_id: loadRecord.id,
      raw_edi: rawEdi,
      parsed_payload: {
        load_number: loadNumber,
        stops_count: createdStopIds.length,
        shipment_id: shipmentRecord.id,
        total_weight: totalWeight,
      },
      ack_status: 'accepted',
    });

    return {
      success: true,
      transaction_id: transaction.id,
      load_id: loadRecord.id,
      load_number: loadNumber,
      carrier_scac: carrierScac,
      stop_ids: createdStopIds,
      shipment_id: shipmentRecord.id,
    };
  }

  /**
   * Validate EDI 204 without committing to database (dry-run)
   */
  validate204(rawEdi: string): {
    valid: boolean;
    validation: EdiValidationResult;
    summary?: {
      shipment_id: string;
      scac: string;
      stops_count: number;
      stops: { sequence: number; type: string; location: string; date?: string }[];
      total_weight?: number;
      charge?: number;
    };
  } {
    const { document, validation } = ediParser.parse204(rawEdi);
    if (!validation.valid) {
      return { valid: false, validation };
    }

    const summary = {
      shipment_id: document.b2.shipmentId,
      scac: document.b2.scac,
      stops_count: document.stops.length,
      stops: document.stops.map((s) => ({
        sequence: s.s5.sequenceNumber,
        type: s.s5.reasonCode === 'LD' || s.s5.reasonCode === 'CL' ? 'pickup' : 'delivery',
        location: s.facility?.n1.name || s.facility?.n4?.city || `Stop ${s.s5.sequenceNumber}`,
        date: s.g62?.date,
      })),
      total_weight: document.l3?.grossWeight,
      charge: document.l3?.chargeAmount,
    };

    return { valid: true, validation, summary };
  }
}

export const edi204Service = new Edi204Service();
