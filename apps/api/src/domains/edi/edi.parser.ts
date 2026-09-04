import {
  Edi204ParsedDocument,
  Edi990ParsedDocument,
  EdiValidationResult,
  IsaEnvelope,
  GsEnvelope,
  StEnvelope,
  B2Segment,
  B2aSegment,
  L11Segment,
  G62Segment,
  N1Segment,
  N3Segment,
  N4Segment,
  PartyEntity,
  S5Segment,
  OidSegment,
  L3Segment,
  B1Segment,
  B10Segment,
  At7Segment,
  Ms1Segment,
  Ms2Segment,
  Edi214MilestoneLoop,
  Edi214ParsedDocument,
  EdiParsedStop,
  B3Segment,
  C3Segment,
  N7Segment,
  L5Segment,
  L0Segment,
  L1Segment,
  Edi210LineItemLoop,
  Edi210ParsedDocument,
} from './edi.types';

export interface Delimiters {
  element: string;
  segment: string;
  component: string;
}

export class EdiParser {
  /**
   * Detect delimiters from raw ANSI X12 text.
   * Standard: ISA element delimiter at pos 3, component at 104, segment at 105.
   */
  detectDelimiters(rawEdi: string): Delimiters {
    const trimmed = rawEdi.trim();
    if (trimmed.startsWith('ISA') && trimmed.length >= 106) {
      return {
        element: trimmed.charAt(3),
        component: trimmed.charAt(104),
        segment: trimmed.charAt(105),
      };
    }

    // Default fallback delimiters
    return {
      element: '*',
      segment: '~',
      component: ':',
    };
  }

  /**
   * Tokenize raw EDI text into segment arrays: [[TAG, elem1, elem2, ...], ...]
   */
  tokenize(rawEdi: string): { segments: string[][]; delimiters: Delimiters } {
    const delimiters = this.detectDelimiters(rawEdi);
    const rawSegments = rawEdi.split(delimiters.segment);

    const segments: string[][] = [];
    for (const rawSeg of rawSegments) {
      const cleanSeg = rawSeg.replace(/[\r\n]+/g, '').trim();
      if (!cleanSeg) continue;
      const elements = cleanSeg.split(delimiters.element);
      segments.push(elements);
    }

    return { segments, delimiters };
  }

  /**
   * Parse an ISA envelope segment
   */
  parseIsa(elements: string[]): IsaEnvelope {
    return {
      authQualifier: elements[1] || '00',
      authInfo: elements[2] || '',
      securityQualifier: elements[3] || '00',
      securityInfo: elements[4] || '',
      senderQualifier: elements[5] || 'ZZ',
      senderId: (elements[6] || '').trim(),
      receiverQualifier: elements[7] || 'ZZ',
      receiverId: (elements[8] || '').trim(),
      date: elements[9] || '',
      time: elements[10] || '',
      repetitionSeparator: elements[11] || 'U',
      controlVersion: elements[12] || '00401',
      controlNumber: elements[13] || '000000001',
      ackRequested: elements[14] || '0',
      usageIndicator: (elements[15] as 'P' | 'T') || 'P',
      componentSeparator: elements[16] || ':',
    };
  }

  /**
   * Parse a GS envelope segment
   */
  parseGs(elements: string[]): GsEnvelope {
    return {
      functionalCode: elements[1] || '',
      senderCode: elements[2] || '',
      receiverCode: elements[3] || '',
      date: elements[4] || '',
      time: elements[5] || '',
      groupControlNumber: elements[6] || '',
      responsibleAgency: elements[7] || 'X',
      version: elements[8] || '004010',
    };
  }

  /**
   * Parse an ST transaction set header
   */
  parseSt(elements: string[]): StEnvelope {
    return {
      transactionSetId: elements[1] || '',
      controlNumber: elements[2] || '',
    };
  }

  /**
   * Parse an ANSI X12 204 Motor Carrier Load Tender document
   */
  parse204(rawEdi: string): { document: Edi204ParsedDocument; validation: EdiValidationResult } {
    const { segments } = this.tokenize(rawEdi);
    const errors: string[] = [];
    const warnings: string[] = [];

    let isa: IsaEnvelope = {
      authQualifier: '00',
      authInfo: '',
      securityQualifier: '00',
      securityInfo: '',
      senderQualifier: 'ZZ',
      senderId: 'UNKNOWN',
      receiverQualifier: 'ZZ',
      receiverId: 'UNKNOWN',
      date: '',
      time: '',
      repetitionSeparator: 'U',
      controlVersion: '00401',
      controlNumber: '000000001',
      ackRequested: '0',
      usageIndicator: 'P',
      componentSeparator: ':',
    };

    let gs: GsEnvelope = {
      functionalCode: 'SM',
      senderCode: 'UNKNOWN',
      receiverCode: 'UNKNOWN',
      date: '',
      time: '',
      groupControlNumber: '1',
      responsibleAgency: 'X',
      version: '004010',
    };

    let st: StEnvelope = {
      transactionSetId: '204',
      controlNumber: '0001',
    };

    let b2: B2Segment = {
      scac: '',
      shipmentId: '',
      paymentMethod: 'PP',
    };

    let b2a: B2aSegment | undefined;
    const references: L11Segment[] = [];
    const dates: G62Segment[] = [];
    const entities: PartyEntity[] = [];
    const stops: EdiParsedStop[] = [];
    let l3: L3Segment | undefined;

    let currentEntity: PartyEntity | null = null;
    let currentStop: EdiParsedStop | null = null;
    let currentStopEntity: PartyEntity | null = null;
    let stIndex = -1;
    let seIndex = -1;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const tag = seg[0].toUpperCase();

      switch (tag) {
        case 'ISA':
          isa = this.parseIsa(seg);
          break;

        case 'GS':
          gs = this.parseGs(seg);
          if (gs.functionalCode !== 'SM') {
            warnings.push(`Expected GS functional identifier 'SM' for EDI 204, received '${gs.functionalCode}'`);
          }
          break;

        case 'ST':
          stIndex = i;
          st = this.parseSt(seg);
          if (st.transactionSetId !== '204') {
            errors.push(`Expected ST transaction set ID '204', received '${st.transactionSetId}'`);
          }
          break;

        case 'B2':
          b2 = {
            tariffAgencyCode: seg[1] || undefined,
            scac: seg[2] || '',
            shipmentId: seg[4] || seg[3] || '',
            paymentMethod: (seg[6] as 'CC' | 'PP' | 'TP') || 'PP',
          };
          break;

        case 'B2A':
          b2a = {
            purposeCode: (seg[1] as '00' | '04' | '01') || '00',
            operationCode: seg[2] || 'LT',
          };
          break;

        case 'L11': {
          const l11: L11Segment = {
            refId: seg[1] || '',
            refQualifier: seg[2] || 'PO',
            description: seg[3] || undefined,
          };
          if (currentStop) {
            currentStop.references.push(l11);
          } else {
            references.push(l11);
          }
          break;
        }

        case 'G62': {
          const g62: G62Segment = {
            dateQualifier: seg[1] || '10',
            date: seg[2] || '',
            timeQualifier: seg[3] || undefined,
            time: seg[4] || undefined,
          };
          if (currentStop) {
            currentStop.g62 = g62;
          } else {
            dates.push(g62);
          }
          break;
        }

        case 'N1': {
          const entity: PartyEntity = {
            n1: {
              entityIdentifier: (seg[1] as any) || 'SH',
              name: seg[2] || '',
              idQualifier: seg[3] || undefined,
              id: seg[4] || undefined,
            },
          };
          if (currentStop) {
            currentStopEntity = entity;
            currentStop.facility = entity;
          } else {
            currentEntity = entity;
            entities.push(entity);
          }
          break;
        }

        case 'N3': {
          const n3: N3Segment = {
            address1: seg[1] || '',
            address2: seg[2] || undefined,
          };
          if (currentStop && currentStopEntity) {
            currentStopEntity.n3 = n3;
          } else if (currentEntity) {
            currentEntity.n3 = n3;
          }
          break;
        }

        case 'N4': {
          const n4: N4Segment = {
            city: seg[1] || '',
            state: seg[2] || undefined,
            postalCode: seg[3] || undefined,
            country: seg[4] || undefined,
          };
          if (currentStop && currentStopEntity) {
            currentStopEntity.n4 = n4;
          } else if (currentEntity) {
            currentEntity.n4 = n4;
          }
          break;
        }

        case 'S5': {
          currentStopEntity = null;
          const s5: S5Segment = {
            sequenceNumber: parseInt(seg[1], 10) || stops.length + 1,
            reasonCode: (seg[2] as 'LD' | 'UL' | 'CL' | 'CU') || 'LD',
            weight: seg[3] ? parseFloat(seg[3]) : undefined,
            weightUnit: (seg[4] as 'K' | 'L') || 'K',
            units: seg[5] ? parseInt(seg[5], 10) : undefined,
            unitQualifier: seg[6] || 'PL',
          };
          currentStop = {
            s5,
            references: [],
          };
          stops.push(currentStop);
          break;
        }

        case 'OID': {
          if (currentStop) {
            currentStop.oid = {
              orderNumber: seg[1] || '',
              unit: seg[2] || undefined,
              weight: seg[3] ? parseFloat(seg[3]) : undefined,
              weightUnit: (seg[4] as 'K' | 'L') || 'K',
              quantity: seg[5] ? parseInt(seg[5], 10) : undefined,
              packagingCode: seg[6] || 'PL',
            };
          }
          break;
        }

        case 'L3': {
          l3 = {
            grossWeight: seg[1] ? parseFloat(seg[1]) : undefined,
            weightQualifier: seg[2] || 'G',
            freightRate: seg[3] ? parseFloat(seg[3]) : undefined,
            rateQualifier: seg[4] || undefined,
            chargeAmount: seg[5] ? parseFloat(seg[5]) : undefined,
          };
          break;
        }

        case 'SE': {
          seIndex = i;
          const expectedCount = parseInt(seg[1], 10);
          const actualCount = stIndex >= 0 ? seIndex - stIndex + 1 : segments.length;
          if (expectedCount !== actualCount) {
            warnings.push(`SE segment count mismatch: declared ${expectedCount}, actual ${actualCount}`);
          }
          if (seg[2] !== st.controlNumber) {
            errors.push(`SE control number '${seg[2]}' does not match ST control number '${st.controlNumber}'`);
          }
          break;
        }
      }
    }

    // Validation checks
    if (!b2.shipmentId && !b2.scac) {
      errors.push('Missing mandatory B2 segment or shipment identification');
    }
    if (stops.length < 2) {
      warnings.push(`Load tender typically requires at least 2 stops (pickup & delivery), found ${stops.length}`);
    }

    const hasPickup = stops.some((s) => s.s5.reasonCode === 'LD' || s.s5.reasonCode === 'CL');
    const hasDelivery = stops.some((s) => s.s5.reasonCode === 'UL' || s.s5.reasonCode === 'CU');
    if (stops.length >= 2 && (!hasPickup || !hasDelivery)) {
      warnings.push('Stops should include at least one Pickup (LD) and one Delivery (UL) reason code');
    }

    const document: Edi204ParsedDocument = {
      isa,
      gs,
      st,
      b2,
      b2a,
      references,
      dates,
      entities,
      stops,
      l3,
      segmentCount: stIndex >= 0 && seIndex >= 0 ? seIndex - stIndex + 1 : segments.length,
      controlNumber: st.controlNumber,
    };

    const validation: EdiValidationResult = {
      valid: errors.length === 0,
      errors,
      warnings,
      segmentCount: document.segmentCount,
      transactionType: '204',
    };

    return { document, validation };
  }

  /**
   * Parse an ANSI X12 990 Response to a Load Tender document
   */
  parse990(rawEdi: string): { document: Edi990ParsedDocument; validation: EdiValidationResult } {
    const { segments } = this.tokenize(rawEdi);
    const errors: string[] = [];
    const warnings: string[] = [];

    let isa: IsaEnvelope = {
      authQualifier: '00',
      authInfo: '',
      securityQualifier: '00',
      securityInfo: '',
      senderQualifier: 'ZZ',
      senderId: 'UNKNOWN',
      receiverQualifier: 'ZZ',
      receiverId: 'UNKNOWN',
      date: '',
      time: '',
      repetitionSeparator: 'U',
      controlVersion: '00401',
      controlNumber: '000000001',
      ackRequested: '0',
      usageIndicator: 'P',
      componentSeparator: ':',
    };

    let gs: GsEnvelope = {
      functionalCode: 'GF',
      senderCode: 'UNKNOWN',
      receiverCode: 'UNKNOWN',
      date: '',
      time: '',
      groupControlNumber: '1',
      responsibleAgency: 'X',
      version: '004010',
    };

    let st: StEnvelope = {
      transactionSetId: '990',
      controlNumber: '0001',
    };

    let b1: B1Segment = {
      scac: '',
      shipmentId: '',
      date: '',
      actionCode: 'A',
    };

    const references: L11Segment[] = [];
    const remarks: string[] = [];
    let stIndex = -1;
    let seIndex = -1;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const tag = seg[0].toUpperCase();

      switch (tag) {
        case 'ISA':
          isa = this.parseIsa(seg);
          break;

        case 'GS':
          gs = this.parseGs(seg);
          if (gs.functionalCode !== 'GF') {
            warnings.push(`Expected GS functional identifier 'GF' for EDI 990, received '${gs.functionalCode}'`);
          }
          break;

        case 'ST':
          stIndex = i;
          st = this.parseSt(seg);
          if (st.transactionSetId !== '990') {
            errors.push(`Expected ST transaction set ID '990', received '${st.transactionSetId}'`);
          }
          break;

        case 'B1':
          b1 = {
            scac: seg[1] || '',
            shipmentId: seg[2] || '',
            date: seg[3] || '',
            actionCode: (seg[4] as 'A' | 'D' | 'C') || 'A',
          };
          break;

        case 'N9':
        case 'L11':
          references.push({
            refId: seg[2] || seg[1] || '',
            refQualifier: seg[1] || 'CN',
          });
          break;

        case 'K1':
          if (seg[1]) remarks.push(seg[1]);
          if (seg[2]) remarks.push(seg[2]);
          break;

        case 'SE': {
          seIndex = i;
          const expectedCount = parseInt(seg[1], 10);
          const actualCount = stIndex >= 0 ? seIndex - stIndex + 1 : segments.length;
          if (expectedCount !== actualCount) {
            warnings.push(`SE segment count mismatch: declared ${expectedCount}, actual ${actualCount}`);
          }
          if (seg[2] !== st.controlNumber) {
            errors.push(`SE control number '${seg[2]}' does not match ST control number '${st.controlNumber}'`);
          }
          break;
        }
      }
    }

    if (!b1.scac || !b1.shipmentId) {
      errors.push('Missing mandatory B1 segment elements (SCAC or Shipment ID)');
    }
    if (!['A', 'D', 'C'].includes(b1.actionCode)) {
      errors.push(`Invalid B104 reservation action code: '${b1.actionCode}'. Must be 'A' (Accept) or 'D' (Decline)`);
    }

    const document: Edi990ParsedDocument = {
      isa,
      gs,
      st,
      b1,
      references,
      remarks,
      segmentCount: stIndex >= 0 && seIndex >= 0 ? seIndex - stIndex + 1 : segments.length,
      controlNumber: st.controlNumber,
    };

    const validation: EdiValidationResult = {
      valid: errors.length === 0,
      errors,
      warnings,
      segmentCount: document.segmentCount,
      transactionType: '990',
    };

    return { document, validation };
  }

  /**
   * Parse a B10 beginning segment for 214 Shipment Status
   */
  parseB10(elements: string[]): B10Segment {
    return {
      referenceId: elements[1] || '',
      shipmentId: elements[2] || '',
      scac: elements[3] || '',
      inquiringPartyRef: elements[4] || undefined,
    };
  }

  /**
   * Parse an AT7 shipment status details segment
   */
  parseAt7(elements: string[]): At7Segment {
    return {
      statusCode: elements[1] || '',
      statusReasonCode: elements[2] || undefined,
      appointmentStatusCode: elements[3] || undefined,
      appointmentReasonCode: elements[4] || undefined,
      date: elements[5] || '',
      time: elements[6] || '',
      timeCode: elements[7] || 'LT',
    };
  }

  /**
   * Parse an MS1 location details segment
   */
  parseMs1(elements: string[]): Ms1Segment {
    return {
      city: elements[1] || '',
      state: elements[2] || undefined,
      country: elements[3] || undefined,
    };
  }

  /**
   * Parse an MS2 equipment details segment
   */
  parseMs2(elements: string[]): Ms2Segment {
    return {
      scac: elements[1] || '',
      equipmentNumber: elements[2] || '',
    };
  }

  /**
   * Parse an ANSI ASC X12 214 Transportation Carrier Shipment Status Message document
   */
  parse214(rawEdi: string): { document: Edi214ParsedDocument; validation: EdiValidationResult } {
    const { segments } = this.tokenize(rawEdi);
    const errors: string[] = [];
    const warnings: string[] = [];

    let isa: IsaEnvelope = {
      authQualifier: '00',
      authInfo: '',
      securityQualifier: '00',
      securityInfo: '',
      senderQualifier: 'ZZ',
      senderId: 'UNKNOWN',
      receiverQualifier: 'ZZ',
      receiverId: 'UNKNOWN',
      date: '',
      time: '',
      repetitionSeparator: 'U',
      controlVersion: '00401',
      controlNumber: '000000001',
      ackRequested: '0',
      usageIndicator: 'P',
      componentSeparator: ':',
    };

    let gs: GsEnvelope = {
      functionalCode: 'QM',
      senderCode: 'UNKNOWN',
      receiverCode: 'UNKNOWN',
      date: '',
      time: '',
      groupControlNumber: '1',
      responsibleAgency: 'X',
      version: '004010',
    };

    let st: StEnvelope = {
      transactionSetId: '214',
      controlNumber: '0001',
    };

    let b10: B10Segment = {
      referenceId: '',
      shipmentId: '',
      scac: '',
    };

    const references: L11Segment[] = [];
    const entities: PartyEntity[] = [];
    const milestones: Edi214MilestoneLoop[] = [];

    let currentEntity: PartyEntity | null = null;
    let currentMilestone: Edi214MilestoneLoop | null = null;
    let stIndex = -1;
    let seIndex = -1;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const tag = seg[0].toUpperCase();

      switch (tag) {
        case 'ISA':
          isa = this.parseIsa(seg);
          break;

        case 'GS':
          gs = this.parseGs(seg);
          if (gs.functionalCode !== 'QM') {
            warnings.push(`Expected GS functional identifier 'QM' for EDI 214, received '${gs.functionalCode}'`);
          }
          break;

        case 'ST':
          stIndex = i;
          st = this.parseSt(seg);
          if (st.transactionSetId !== '214') {
            errors.push(`Invalid transaction set ID: '${st.transactionSetId}'. Expected 214`);
          }
          break;

        case 'B10':
          b10 = this.parseB10(seg);
          break;

        case 'L11':
        case 'N9': {
          const ref: L11Segment = {
            refId: seg[2] || seg[1] || '',
            refQualifier: seg[1] || 'PO',
            description: seg[3] || undefined,
          };
          if (currentMilestone) {
            currentMilestone.references = currentMilestone.references || [];
            currentMilestone.references.push(ref);
          } else {
            references.push(ref);
          }
          break;
        }

        case 'N1':
          if (currentEntity) {
            entities.push(currentEntity);
          }
          currentEntity = {
            n1: {
              entityIdentifier: (seg[1] as any) || 'SH',
              name: seg[2] || '',
              idQualifier: seg[3] || undefined,
              id: seg[4] || undefined,
            },
          };
          break;

        case 'N3':
          if (currentEntity) {
            currentEntity.n3 = {
              address1: seg[1] || '',
              address2: seg[2] || undefined,
            };
          }
          break;

        case 'N4':
          if (currentEntity) {
            currentEntity.n4 = {
              city: seg[1] || '',
              state: seg[2] || undefined,
              postalCode: seg[3] || undefined,
              country: seg[4] || undefined,
            };
            entities.push(currentEntity);
            currentEntity = null;
          }
          break;

        case 'LX':
          if (currentMilestone) {
            milestones.push(currentMilestone);
          }
          currentMilestone = {
            lx: parseInt(seg[1], 10) || (milestones.length + 1),
            at7: {
              statusCode: '',
              date: '',
              time: '',
            },
            remarks: [],
            references: [],
          };
          break;

        case 'AT7':
          if (!currentMilestone) {
            currentMilestone = {
              lx: milestones.length + 1,
              at7: this.parseAt7(seg),
              remarks: [],
              references: [],
            };
          } else {
            currentMilestone.at7 = this.parseAt7(seg);
          }
          break;

        case 'MS1':
          if (currentMilestone) {
            currentMilestone.ms1 = this.parseMs1(seg);
          }
          break;

        case 'MS2':
          if (currentMilestone) {
            currentMilestone.ms2 = this.parseMs2(seg);
          }
          break;

        case 'K1':
        case 'CD':
          if (currentMilestone) {
            currentMilestone.remarks = currentMilestone.remarks || [];
            if (seg[1]) currentMilestone.remarks.push(seg[1]);
            if (seg[2]) currentMilestone.remarks.push(seg[2]);
          }
          break;

        case 'SE': {
          seIndex = i;
          if (currentEntity) {
            entities.push(currentEntity);
            currentEntity = null;
          }
          if (currentMilestone) {
            milestones.push(currentMilestone);
            currentMilestone = null;
          }
          const expectedCount = parseInt(seg[1], 10);
          const actualCount = stIndex >= 0 ? seIndex - stIndex + 1 : segments.length;
          if (expectedCount !== actualCount) {
            warnings.push(`SE segment count mismatch: declared ${expectedCount}, actual ${actualCount}`);
          }
          if (seg[2] !== st.controlNumber) {
            errors.push(`SE control number '${seg[2]}' does not match ST control number '${st.controlNumber}'`);
          }
          break;
        }
      }
    }

    if (currentMilestone) {
      milestones.push(currentMilestone);
    }

    if (!b10.referenceId && !b10.shipmentId) {
      errors.push('Missing mandatory B10 segment elements (Reference ID or Shipment ID)');
    }
    if (!b10.scac) {
      errors.push('Missing mandatory B1003 carrier SCAC');
    }
    if (milestones.length === 0 || !milestones.some((m) => m.at7 && m.at7.statusCode)) {
      errors.push('Missing mandatory AT7 shipment status segment');
    }

    const document: Edi214ParsedDocument = {
      isa,
      gs,
      st,
      b10,
      references,
      entities,
      milestones,
      segmentCount: stIndex >= 0 && seIndex >= 0 ? seIndex - stIndex + 1 : segments.length,
      controlNumber: st.controlNumber,
    };

    const validation: EdiValidationResult = {
      valid: errors.length === 0,
      errors,
      warnings,
      segmentCount: document.segmentCount,
      transactionType: '214',
    };

    return { document, validation };
  }

  /**
   * Parse B3 Beginning Segment for Carrier's Invoice
   */
  parseB3(elements: string[]): B3Segment {
    return {
      shipmentQualifier: elements[1] || '',
      invoiceNumber: elements[2] || '',
      shipmentId: elements[3] || '',
      paymentMethod: (elements[4] as 'PP' | 'CC' | 'TP') || 'PP',
      weightUnit: (elements[5] as 'K' | 'L') || 'K',
      invoiceDate: elements[6] || '',
      netAmountDue: elements[7] ? Number(elements[7]) : 0,
      correctionIndicator: elements[8] || '',
      deliveryDate: elements[9] || '',
      dateTimeQualifier: elements[10] || '',
      scac: elements[11] || '',
      pickupDate: elements[12] || '',
    };
  }

  /**
   * Parse C3 Currency Segment
   */
  parseC3(elements: string[]): C3Segment {
    return {
      currencyCode: elements[1] || 'EUR',
    };
  }

  /**
   * Parse N7 Equipment Details Segment
   */
  parseN7(elements: string[]): N7Segment {
    return {
      equipmentInitial: elements[1] || '',
      equipmentNumber: elements[2] || '',
      weight: elements[3] ? Number(elements[3]) : undefined,
      weightQualifier: elements[4] || '',
      equipmentDescCode: (elements[11] as 'TL' | 'TT') || 'TL',
    };
  }

  /**
   * Parse L5 Description, Marks and Numbers Segment
   */
  parseL5(elements: string[]): L5Segment {
    return {
      sequenceNumber: elements[1] ? Number(elements[1]) : 1,
      description: elements[2] || '',
      commodityCode: elements[3] || '',
      commodityCodeQualifier: elements[4] || '',
    };
  }

  /**
   * Parse L0 Line Item - Quantity and Weight Segment
   */
  parseL0(elements: string[]): L0Segment {
    return {
      sequenceNumber: elements[1] ? Number(elements[1]) : 1,
      billedWeight: elements[2] ? Number(elements[2]) : undefined,
      weightQualifier: elements[3] || '',
      grossWeight: elements[4] ? Number(elements[4]) : undefined,
      grossWeightQualifier: elements[5] || '',
      volume: elements[6] ? Number(elements[6]) : undefined,
      volumeUnit: elements[7] || '',
      ladingQuantity: elements[8] ? Number(elements[8]) : undefined,
      packagingCode: elements[9] || '',
      weightUnit: elements[11] || '',
    };
  }

  /**
   * Parse L1 Rates and Charges Segment
   */
  parseL1(elements: string[]): L1Segment {
    return {
      sequenceNumber: elements[1] ? Number(elements[1]) : 1,
      freightRate: elements[2] ? Number(elements[2]) : 0,
      rateQualifier: elements[3] || 'FR',
      chargeAmount: elements[4] ? Number(elements[4]) : 0,
      specialChargeCode: elements[8] || '',
      specialChargeDesc: elements[12] || '',
    };
  }

  /**
   * Parse L11 / N9 Reference Identification Segment
   */
  parseL11(elements: string[]): L11Segment {
    return {
      refId: elements[1] || '',
      refQualifier: elements[2] || 'PO',
      description: elements[3] || undefined,
    };
  }

  /**
   * Parse G62 Date/Time Segment
   */
  parseG62(elements: string[]): G62Segment {
    return {
      dateQualifier: elements[1] || '11',
      date: elements[2] || '',
      timeQualifier: elements[3] || undefined,
      time: elements[4] || undefined,
    };
  }

  /**
   * Parse N1 Name Segment
   */
  parseN1(elements: string[]): N1Segment {
    return {
      entityIdentifier: (elements[1] as any) || 'SH',
      name: elements[2] || '',
      idQualifier: elements[3] || undefined,
      id: elements[4] || undefined,
    };
  }

  /**
   * Parse N3 Address Information Segment
   */
  parseN3(elements: string[]): N3Segment {
    return {
      address1: elements[1] || '',
      address2: elements[2] || undefined,
    };
  }

  /**
   * Parse N4 Geographic Location Segment
   */
  parseN4(elements: string[]): N4Segment {
    return {
      city: elements[1] || '',
      state: elements[2] || undefined,
      postalCode: elements[3] || undefined,
      country: elements[4] || undefined,
    };
  }

  /**
   * Parse L3 Total Weight and Charges Summary Segment
   */
  parseL3(elements: string[]): L3Segment {
    return {
      grossWeight: elements[1] ? parseFloat(elements[1]) : undefined,
      weightQualifier: elements[2] || 'G',
      freightRate: elements[3] ? parseFloat(elements[3]) : undefined,
      rateQualifier: elements[4] || undefined,
      chargeAmount: elements[5] ? parseFloat(elements[5]) : (elements[7] ? parseFloat(elements[7]) : undefined),
    };
  }

  /**
   * Parse a complete EDI 210 Motor Carrier Freight Details and Invoice document
   */
  parse210(rawEdi: string): { document: Edi210ParsedDocument; validation: EdiValidationResult } {
    const errors: string[] = [];
    const warnings: string[] = [];
    const { segments } = this.tokenize(rawEdi);

    if (segments.length === 0) {
      return {
        document: {} as Edi210ParsedDocument,
        validation: {
          valid: false,
          errors: ['Empty EDI content'],
          warnings: [],
          segmentCount: 0,
          transactionType: '210',
        },
      };
    }

    let isa = {} as IsaEnvelope;
    let gs = {} as GsEnvelope;
    let st = {} as StEnvelope;
    let seControlNumber = '';
    let seSegmentCount = 0;
    let geControlNumber = '';
    let ieaControlNumber = '';

    let b3: B3Segment = {
      invoiceNumber: '',
      shipmentId: '',
      paymentMethod: 'PP',
      invoiceDate: '',
      netAmountDue: 0,
      scac: '',
    };
    let c3: C3Segment | undefined;
    let equipment: N7Segment | undefined;
    let l3: L3Segment = { chargeAmount: 0 };
    const references: L11Segment[] = [];
    const dates: G62Segment[] = [];
    const entities: PartyEntity[] = [];
    const lineItems: Edi210LineItemLoop[] = [];

    let currentParty: PartyEntity | null = null;
    let currentLineItem: Edi210LineItemLoop | null = null;

    let stIndex = -1;
    let seIndex = -1;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const tag = seg[0];

      switch (tag) {
        case 'ISA':
          isa = this.parseIsa(seg);
          break;
        case 'GS':
          gs = this.parseGs(seg);
          if (gs.functionalCode !== 'IM') {
            warnings.push(`Expected GS functional code 'IM' for EDI 210, got '${gs.functionalCode}'`);
          }
          break;
        case 'ST':
          st = this.parseSt(seg);
          stIndex = i;
          if (st.transactionSetId !== '210') {
            errors.push(`Expected ST01='210' for Freight Invoice, got '${st.transactionSetId}'`);
          }
          break;
        case 'B3':
          b3 = this.parseB3(seg);
          break;
        case 'C3':
          c3 = this.parseC3(seg);
          break;
        case 'L11':
          references.push(this.parseL11(seg));
          break;
        case 'G62':
          dates.push(this.parseG62(seg));
          break;
        case 'N1':
          if (currentParty) entities.push(currentParty);
          currentParty = { n1: this.parseN1(seg) };
          break;
        case 'N3':
          if (currentParty) currentParty.n3 = this.parseN3(seg);
          break;
        case 'N4':
          if (currentParty) currentParty.n4 = this.parseN4(seg);
          break;
        case 'N7':
          equipment = this.parseN7(seg);
          break;
        case 'LX': {
          if (currentLineItem) {
            lineItems.push(currentLineItem);
          }
          currentLineItem = {
            lx: Number(seg[1]) || lineItems.length + 1,
            l5: { sequenceNumber: Number(seg[1]) || 1, description: 'Freight Line Item' },
            l1: { sequenceNumber: Number(seg[1]) || 1, freightRate: 0, rateQualifier: 'FR', chargeAmount: 0 },
          };
          break;
        }
        case 'L5':
          if (currentLineItem) {
            currentLineItem.l5 = this.parseL5(seg);
          }
          break;
        case 'L0':
          if (currentLineItem) {
            currentLineItem.l0 = this.parseL0(seg);
          }
          break;
        case 'L1':
          if (currentLineItem) {
            currentLineItem.l1 = this.parseL1(seg);
          }
          break;
        case 'L3':
          l3 = this.parseL3(seg);
          break;
        case 'SE':
          seSegmentCount = Number(seg[1]) || 0;
          seControlNumber = seg[2] || '';
          seIndex = i;
          break;
        case 'GE':
          geControlNumber = seg[2] || '';
          break;
        case 'IEA':
          ieaControlNumber = seg[2] || '';
          break;
      }
    }

    if (currentParty) entities.push(currentParty);
    if (currentLineItem) lineItems.push(currentLineItem);

    // Enveloping validations
    if (st.controlNumber && seControlNumber && st.controlNumber !== seControlNumber) {
      errors.push(`ST/SE control number mismatch: '${st.controlNumber}' vs '${seControlNumber}'`);
    }
    if (gs.groupControlNumber && geControlNumber && gs.groupControlNumber !== geControlNumber) {
      errors.push(`GS/GE control number mismatch: '${gs.groupControlNumber}' vs '${geControlNumber}'`);
    }
    if (isa.controlNumber && ieaControlNumber && isa.controlNumber !== ieaControlNumber) {
      errors.push(`ISA/IEA control number mismatch: '${isa.controlNumber}' vs '${ieaControlNumber}'`);
    }

    // Segment count validation
    if (stIndex >= 0 && seIndex >= 0 && seSegmentCount > 0) {
      const actualCount = seIndex - stIndex + 1;
      if (actualCount !== seSegmentCount) {
        warnings.push(`SE01 segment count mismatch: declared ${seSegmentCount}, counted ${actualCount}`);
      }
    }

    // Mandatory business segments
    if (!b3.invoiceNumber) {
      errors.push('Missing mandatory B302 Invoice Number');
    }
    if (!b3.shipmentId) {
      errors.push('Missing mandatory B303 Shipment Identification Number / Load Number');
    }
    if (!b3.scac) {
      errors.push('Missing mandatory B311 Carrier SCAC');
    }
    if (lineItems.length === 0) {
      errors.push('Missing mandatory LX/L1 line item details');
    }

    // Arithmetic validation
    const lineItemTotal = lineItems.reduce((sum, item) => sum + (Number(item.l1?.chargeAmount) || 0), 0);
    const roundedLineItemTotal = Math.round(lineItemTotal * 100) / 100;

    if (l3.chargeAmount !== undefined && l3.chargeAmount > 0) {
      const diff = Math.abs(roundedLineItemTotal - l3.chargeAmount);
      if (diff > 0.01) {
        warnings.push(`Arithmetic discrepancy: Line items sum (${roundedLineItemTotal.toFixed(2)}) does not equal L3 total charge (${l3.chargeAmount.toFixed(2)})`);
      }
    }

    if (b3.netAmountDue !== undefined && b3.netAmountDue > 0) {
      const diff = Math.abs(roundedLineItemTotal - b3.netAmountDue);
      if (diff > 0.01) {
        warnings.push(`Arithmetic discrepancy: Line items sum (${roundedLineItemTotal.toFixed(2)}) does not equal B307 net due (${b3.netAmountDue.toFixed(2)})`);
      }
    }

    const document: Edi210ParsedDocument = {
      isa,
      gs,
      st,
      b3,
      c3,
      references,
      dates,
      entities,
      equipment,
      lineItems,
      l3: {
        ...l3,
        chargeAmount: l3.chargeAmount || roundedLineItemTotal,
      },
      segmentCount: stIndex >= 0 && seIndex >= 0 ? seIndex - stIndex + 1 : segments.length,
      controlNumber: st.controlNumber || '0001',
    };

    const validation: EdiValidationResult = {
      valid: errors.length === 0,
      errors,
      warnings,
      segmentCount: document.segmentCount,
      transactionType: '210',
    };

    return { document, validation };
  }
}

export const ediParser = new EdiParser();

